import { OPENROUTER_API_URL, OPENROUTER_EMBEDDINGS_URL } from './constants.js';

export interface OpenRouterToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export interface OpenRouterMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: OpenRouterToolCall[];
  tool_call_id?: string;
}

export interface OpenRouterTool {
  type: 'function';
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

export interface OpenRouterResponse {
  choices: Array<{
    message: OpenRouterMessage;
    finish_reason: string;
  }>;
}

export class OpenRouterError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: string,
  ) {
    super(`OpenRouter request failed (${status}): ${body}`);
  }
}

/** 'auto' lets the model pick a tool or reply with text; passing a tool name
 *  forces that exact function call (used by role-agent sub-agents to get
 *  reliable structured output without free-text parsing). */
export type OpenRouterToolChoice = 'auto' | { type: 'function'; function: { name: string } };

/** Thin wrapper around OpenRouter's OpenAI-compatible Chat Completions endpoint.
 *  No SDK dependency — global fetch (Node 18+), matching claude-hook.ts's
 *  dependency-free style. */
export async function chatCompletion(
  messages: OpenRouterMessage[],
  tools: OpenRouterTool[],
  model: string,
  apiKey: string,
  toolChoice: OpenRouterToolChoice = 'auto',
): Promise<OpenRouterResponse> {
  const res = await fetch(OPENROUTER_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ model, messages, tools, tool_choice: toolChoice }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new OpenRouterError(res.status, body);
  }

  return (await res.json()) as OpenRouterResponse;
}

/** Thin wrapper around OpenRouter's OpenAI-compatible Embeddings endpoint
 *  (confirmed live: https://openrouter.ai/docs/api/reference/embeddings).
 *  Returns vectors in the same order as `input`. */
export async function createEmbeddings(
  input: string[],
  model: string,
  apiKey: string,
): Promise<number[][]> {
  if (input.length === 0) return [];
  const res = await fetch(OPENROUTER_EMBEDDINGS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ model, input }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new OpenRouterError(res.status, body);
  }

  const json = (await res.json()) as { data: Array<{ embedding: number[]; index: number }> };
  return [...json.data].sort((a, b) => a.index - b.index).map((d) => d.embedding);
}
