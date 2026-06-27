import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KOREAN_ERRORS } from '../src/complaints/constants.js';
import { OpenRouterBrowserClient, parseAgentJson } from '../src/complaints/openRouterClient.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function chatResponseBody(content: unknown, usage?: Record<string, number>) {
  return { choices: [{ message: { content } }], usage };
}

describe('parseAgentJson', () => {
  it('parses a plain JSON object', () => {
    expect(parseAgentJson('{"a":1}')).toEqual({ a: 1 });
  });

  it('strips ```json code fences', () => {
    expect(parseAgentJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });

  it('extracts the outermost {...} block from surrounding prose', () => {
    expect(parseAgentJson('Sure, here it is:\n{"a":1}\nHope that helps!')).toEqual({ a: 1 });
  });

  it('throws a Korean-prefixed error on unparseable input', () => {
    expect(() => parseAgentJson('not json at all')).toThrow(KOREAN_ERRORS.invalidJson);
  });
});

describe('OpenRouterBrowserClient.chat', () => {
  let client: OpenRouterBrowserClient;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    client = new OpenRouterBrowserClient();
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const baseRequest = {
    model: 'test/model',
    systemPrompt: 'system',
    userContent: 'user',
    temperature: 0.1,
    maxTokens: 100,
  };

  it('returns parsed JSON for a string content response', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(chatResponseBody('{"ok":true}')));
    const result = await client.chat('key', baseRequest);
    expect(result.parsed).toEqual({ ok: true });
    expect(result.rawText).toBe('{"ok":true}');
  });

  it('joins array-of-blocks content', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        chatResponseBody([
          { type: 'text', text: '{"ok"' },
          { type: 'text', text: ':true}' },
        ]),
      ),
    );
    const result = await client.chat('key', baseRequest);
    expect(result.parsed).toEqual({ ok: true });
  });

  it('extracts usage from the response', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        chatResponseBody('{"ok":true}', {
          prompt_tokens: 10,
          completion_tokens: 5,
          total_tokens: 15,
        }),
      ),
    );
    const result = await client.chat('key', baseRequest);
    expect(result.usage).toEqual({ promptTokens: 10, completionTokens: 5, totalTokens: 15 });
  });

  it('throws on an empty response', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(chatResponseBody('')));
    await expect(client.chat('key', baseRequest)).rejects.toThrow(KOREAN_ERRORS.emptyResponse);
  });

  it('classifies HTTP error statuses', async () => {
    fetchMock.mockResolvedValueOnce(new Response('unauthorized', { status: 401 }));
    await expect(client.chat('key', baseRequest)).rejects.toThrow(KOREAN_ERRORS.invalidApiKey);
  });

  it('classifies 429 as quota exceeded', async () => {
    fetchMock.mockResolvedValueOnce(new Response('rate limited', { status: 429 }));
    await expect(client.chat('key', baseRequest)).rejects.toThrow(KOREAN_ERRORS.quotaExceeded);
  });

  it('retries exactly once on JSON parse failure, then succeeds', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(chatResponseBody('not json')))
      .mockResolvedValueOnce(jsonResponse(chatResponseBody('{"ok":true}')));

    const result = await client.chat('key', baseRequest);
    expect(result.parsed).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('gives up after exhausting the parse-failure retry budget', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(chatResponseBody('not json')))
      .mockResolvedValueOnce(jsonResponse(chatResponseBody('still not json')));

    await expect(client.chat('key', baseRequest)).rejects.toThrow(KOREAN_ERRORS.invalidJson);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('rejects immediately when the API key is missing', async () => {
    await expect(client.chat('', baseRequest)).rejects.toThrow(KOREAN_ERRORS.missingApiKey);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects immediately when the model is missing', async () => {
    await expect(client.chat('key', { ...baseRequest, model: '' })).rejects.toThrow(
      KOREAN_ERRORS.modelUnavailable,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects with a cancelled message when the external signal aborts', async () => {
    const controller = new AbortController();
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }),
    );

    const promise = client.chat('key', baseRequest, controller.signal);
    controller.abort();
    await expect(promise).rejects.toThrow(KOREAN_ERRORS.cancelled);
  });

  it('rejects with a timeout message once the internal timeout elapses', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }),
    );

    const promise = client.chat('key', baseRequest);
    const expectation = expect(promise).rejects.toThrow(KOREAN_ERRORS.timeout);
    await vi.advanceTimersByTimeAsync(60_000);
    await expectation;
  });
});

describe('OpenRouterBrowserClient.testConnection', () => {
  it('reports missing API key without calling fetch', async () => {
    const client = new OpenRouterBrowserClient();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const result = await client.testConnection('');
    expect(result.ok).toBe(false);
    expect(result.message).toBe(KOREAN_ERRORS.missingApiKey);
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('reports success and returns the model list', async () => {
    const client = new OpenRouterBrowserClient();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ data: [{ id: 'a/model', name: 'A Model', context_length: 1000 }] }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const result = await client.testConnection('key');
    expect(result.ok).toBe(true);
    expect(result.models).toEqual([{ id: 'a/model', name: 'A Model', contextLength: 1000 }]);
    vi.unstubAllGlobals();
  });
});
