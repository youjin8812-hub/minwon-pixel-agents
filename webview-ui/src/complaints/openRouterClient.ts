// Browser-only OpenRouter client. Calls https://openrouter.ai directly via
// fetch — bypasses MessageTransport entirely (this is a third-party API call,
// not part of the pixel-agents wire protocol). The API key is only ever read
// from the caller-supplied argument; this module never persists it anywhere.

import {
  KOREAN_ERRORS,
  MAX_RETRIES_ON_PARSE_FAILURE,
  OPENROUTER_CHAT_URL,
  OPENROUTER_MODELS_URL,
  OPENROUTER_REQUEST_TITLE,
  OPENROUTER_TIMEOUT_MS,
} from './constants.js';
import type { ConnectionTestResult, OpenRouterModel, OpenRouterUsage } from './types.js';

export class OpenRouterRequestError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, { cause });
    this.name = 'OpenRouterRequestError';
  }
}

export interface AgentChatRequest {
  model: string;
  systemPrompt: string;
  userContent: string;
  temperature: number;
  maxTokens: number;
}

export interface AgentChatResponse {
  rawText: string;
  parsed: unknown;
  usage?: OpenRouterUsage;
  durationMs: number;
}

function truncateForError(text: string, length = 200): string {
  return text.length > length ? `${text.slice(0, length)}…` : text;
}

function classifyHttpError(status: number, bodyText: string): string {
  if (status === 401 || status === 403) return `${KOREAN_ERRORS.invalidApiKey} (HTTP ${status})`;
  if (status === 404) return `${KOREAN_ERRORS.modelUnavailable} (HTTP ${status})`;
  if (status === 402 || status === 429) return `${KOREAN_ERRORS.quotaExceeded} (HTTP ${status})`;
  const detail = bodyText ? truncateForError(bodyText) : '';
  return `${KOREAN_ERRORS.connectionFailed} (HTTP ${status})${detail ? `: ${detail}` : ''}`;
}

/** Strip code fences and extract the outermost {...} block, then JSON.parse. */
export function parseAgentJson(text: string): unknown {
  let cleaned = text
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }
  try {
    return JSON.parse(cleaned);
  } catch (error) {
    throw new OpenRouterRequestError(
      `${KOREAN_ERRORS.invalidJson}: ${truncateForError(cleaned, 180)}`,
      error,
    );
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<Response> {
  if (externalSignal?.aborted) {
    throw new OpenRouterRequestError(KOREAN_ERRORS.cancelled);
  }

  const controller = new AbortController();
  let timedOut = false;
  let externallyAborted = false;

  const onExternalAbort = () => {
    externallyAborted = true;
    controller.abort();
  };
  externalSignal?.addEventListener('abort', onExternalAbort);

  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) {
      if (externallyAborted) throw new OpenRouterRequestError(KOREAN_ERRORS.cancelled, error);
      if (timedOut) throw new OpenRouterRequestError(KOREAN_ERRORS.timeout, error);
    }
    throw new OpenRouterRequestError(KOREAN_ERRORS.connectionFailed, error);
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

interface ChatCompletionMessageContentBlock {
  type?: string;
  text?: string;
}

interface OpenRouterModelsResponseBody {
  data?: { id: string; name?: string; context_length?: number }[];
}

interface OpenRouterChatResponseBody {
  choices?: { message?: { content?: unknown } }[];
  error?: { message?: string };
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
}

function extractMessageText(content: unknown): string {
  if (Array.isArray(content)) {
    return (content as ChatCompletionMessageContentBlock[])
      .filter((block) => block?.type === 'text' || typeof block?.text === 'string')
      .map((block) => block.text || '')
      .join('')
      .trim();
  }
  return String(content ?? '').trim();
}

export class OpenRouterBrowserClient {
  async testConnection(apiKey: string, model?: string): Promise<ConnectionTestResult> {
    if (!apiKey.trim()) {
      return { ok: false, message: KOREAN_ERRORS.missingApiKey };
    }
    try {
      const models = await this.getModels(apiKey);
      if (model && !models.some((m) => m.id === model)) {
        return {
          ok: true,
          message: `연결 성공 · 사용 가능한 모델 ${models.length.toLocaleString()}개 (입력한 모델 "${model}"은 목록에 없지만 직접 입력은 가능합니다)`,
          models,
        };
      }
      return {
        ok: true,
        message: `연결 성공 · 사용 가능한 모델 ${models.length.toLocaleString()}개`,
        models,
      };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : KOREAN_ERRORS.connectionFailed,
      };
    }
  }

  async getModels(apiKey?: string): Promise<OpenRouterModel[]> {
    const headers: Record<string, string> = {};
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const response = await fetchWithTimeout(
      OPENROUTER_MODELS_URL,
      { method: 'GET', headers },
      OPENROUTER_TIMEOUT_MS,
    );

    if (!response.ok) {
      const bodyText = await response.text().catch(() => '');
      throw new OpenRouterRequestError(classifyHttpError(response.status, bodyText));
    }

    const data = (await response.json()) as OpenRouterModelsResponseBody;
    const list = data.data ?? [];
    return list.map(
      (m): OpenRouterModel => ({
        id: String(m.id),
        name: typeof m.name === 'string' ? m.name : undefined,
        contextLength: typeof m.context_length === 'number' ? m.context_length : undefined,
      }),
    );
  }

  async chat(
    apiKey: string,
    request: AgentChatRequest,
    signal?: AbortSignal,
  ): Promise<AgentChatResponse> {
    if (!apiKey.trim()) throw new OpenRouterRequestError(KOREAN_ERRORS.missingApiKey);
    if (!request.model.trim()) throw new OpenRouterRequestError(KOREAN_ERRORS.modelUnavailable);

    const startedAt = Date.now();
    let lastError: unknown;

    for (let attempt = 0; attempt <= MAX_RETRIES_ON_PARSE_FAILURE; attempt += 1) {
      try {
        const response = await fetchWithTimeout(
          OPENROUTER_CHAT_URL,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
              'X-Title': OPENROUTER_REQUEST_TITLE,
            },
            body: JSON.stringify({
              model: request.model,
              temperature: request.temperature,
              max_tokens: request.maxTokens,
              messages: [
                { role: 'system', content: request.systemPrompt },
                { role: 'user', content: request.userContent },
              ],
            }),
          },
          OPENROUTER_TIMEOUT_MS,
          signal,
        );

        if (!response.ok) {
          const bodyText = await response.text().catch(() => '');
          throw new OpenRouterRequestError(classifyHttpError(response.status, bodyText));
        }

        const data = (await response.json()) as OpenRouterChatResponseBody;
        const text = extractMessageText(data.choices?.[0]?.message?.content);

        if (!text) {
          throw new OpenRouterRequestError(data.error?.message || KOREAN_ERRORS.emptyResponse);
        }

        const parsed = parseAgentJson(text);
        const usage = data.usage
          ? {
              promptTokens: data.usage.prompt_tokens,
              completionTokens: data.usage.completion_tokens,
              totalTokens: data.usage.total_tokens,
            }
          : undefined;

        return { rawText: text, parsed, usage, durationMs: Date.now() - startedAt };
      } catch (error) {
        lastError = error;
        const isParseFailure =
          error instanceof OpenRouterRequestError &&
          error.message.startsWith(KOREAN_ERRORS.invalidJson);
        if (!isParseFailure || attempt >= MAX_RETRIES_ON_PARSE_FAILURE) break;
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new OpenRouterRequestError(KOREAN_ERRORS.connectionFailed, lastError);
  }
}
