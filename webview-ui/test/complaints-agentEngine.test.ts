import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BrowserAgentEngine } from '../src/complaints/agentEngine.js';
import type { BrowserAgentDefinition } from '../src/complaints/types.js';

function localAgent(
  id: string,
  localRunner: (input: unknown) => Promise<unknown>,
): BrowserAgentDefinition {
  return {
    id,
    name: id,
    role: id,
    description: '',
    model: '',
    systemPrompt: '',
    characterId: id,
    animationWhenRunning: 'type',
    temperature: 0,
    maxTokens: 0,
    outputMode: 'json',
    enabled: true,
    isLocal: true,
    localRunner,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('BrowserAgentEngine.runAgent', () => {
  it('resolves a completed result for a registered local agent', async () => {
    const engine = new BrowserAgentEngine(() => ({ runMode: 'mock', apiKey: '' }));
    engine.registerAgent(localAgent('echo', async (input) => ({ echoed: input })));

    const result = await engine.runAgent('echo', { hello: 'world' });

    expect(result.status).toBe('completed');
    expect(result.output).toEqual({ echoed: { hello: 'world' } });
    expect(result.agentId).toBe('echo');
  });

  it('throws synchronously for an unregistered agent id', async () => {
    const engine = new BrowserAgentEngine(() => ({ runMode: 'mock', apiKey: '' }));
    await expect(engine.runAgent('missing', {})).rejects.toThrow(/존재하지 않는 에이전트/);
  });

  it('returns a failed result (does not throw) when the local runner throws', async () => {
    const engine = new BrowserAgentEngine(() => ({ runMode: 'mock', apiKey: '' }));
    engine.registerAgent(
      localAgent('boom', async () => {
        throw new Error('kaboom');
      }),
    );

    const result = await engine.runAgent('boom', {});
    expect(result.status).toBe('failed');
    expect(result.error).toBe('kaboom');
  });
});

describe('BrowserAgentEngine.runAgentsParallel', () => {
  it('runs jobs concurrently up to the configured cap', async () => {
    const engine = new BrowserAgentEngine(() => ({ runMode: 'mock', apiKey: '' }));
    let active = 0;
    let maxActive = 0;

    for (let i = 0; i < 6; i += 1) {
      engine.registerAgent(
        localAgent(`agent-${i}`, async () => {
          active += 1;
          maxActive = Math.max(maxActive, active);
          await sleep(20);
          active -= 1;
          return { i };
        }),
      );
    }

    const jobs = Array.from({ length: 6 }, (_, i) => ({
      jobId: `job-${i}`,
      agentId: `agent-${i}`,
      input: {},
    }));

    const results = await engine.runAgentsParallel(jobs, 2);
    expect(results).toHaveLength(6);
    expect(results.every((r) => r.status === 'completed')).toBe(true);
    expect(maxActive).toBeLessThanOrEqual(2);
  });

  it('keeps sibling results intact when one job fails', async () => {
    const engine = new BrowserAgentEngine(() => ({ runMode: 'mock', apiKey: '' }));
    engine.registerAgent(localAgent('good-1', async () => 'ok-1'));
    engine.registerAgent(
      localAgent('bad', async () => {
        throw new Error('nope');
      }),
    );
    engine.registerAgent(localAgent('good-2', async () => 'ok-2'));

    const results = await engine.runAgentsParallel(
      [
        { jobId: '1', agentId: 'good-1', input: {} },
        { jobId: '2', agentId: 'bad', input: {} },
        { jobId: '3', agentId: 'good-2', input: {} },
      ],
      3,
    );

    expect(results.map((r) => r.status)).toEqual(['completed', 'failed', 'completed']);
    expect(results[0].output).toBe('ok-1');
    expect(results[2].output).toBe('ok-2');
  });
});

describe('BrowserAgentEngine cancellation', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn().mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('cancelAgent aborts an in-flight OpenRouter call for that agent', async () => {
    const engine = new BrowserAgentEngine(() => ({ runMode: 'openrouter', apiKey: 'k' }));
    engine.registerAgent({
      id: 'remote',
      name: 'remote',
      role: 'remote',
      description: '',
      model: 'test/model',
      systemPrompt: 'sys',
      characterId: 'remote',
      animationWhenRunning: 'type',
      temperature: 0.1,
      maxTokens: 100,
      outputMode: 'json',
      enabled: true,
    });

    const resultPromise = engine.runAgent('remote', {});
    engine.cancelAgent('remote');
    const result = await resultPromise;
    expect(result.status).toBe('cancelled');
  });

  it('cancelAll aborts every in-flight call', async () => {
    const engine = new BrowserAgentEngine(() => ({ runMode: 'openrouter', apiKey: 'k' }));
    for (const id of ['a', 'b']) {
      engine.registerAgent({
        id,
        name: id,
        role: id,
        description: '',
        model: 'test/model',
        systemPrompt: 'sys',
        characterId: id,
        animationWhenRunning: 'type',
        temperature: 0.1,
        maxTokens: 100,
        outputMode: 'json',
        enabled: true,
      });
    }

    const results = Promise.all([engine.runAgent('a', {}), engine.runAgent('b', {})]);
    engine.cancelAll();
    const [a, b] = await results;
    expect(a.status).toBe('cancelled');
    expect(b.status).toBe('cancelled');
  });
});
