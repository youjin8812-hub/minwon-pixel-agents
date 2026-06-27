import { describe, expect, it } from 'vitest';

import { BrowserAgentEngine } from '../src/complaints/agentEngine.js';
import type {
  BrowserAgentDefinition,
  ComplaintInput,
  WorkflowDefinition,
} from '../src/complaints/types.js';
import { BrowserWorkflowEngine, WorkflowEventBus } from '../src/complaints/workflowEngine.js';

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

const complaint: ComplaintInput = { sourceIndex: 0, id: 'C-1', title: '제목', content: '내용' };

function makeEngine(): BrowserAgentEngine {
  return new BrowserAgentEngine(() => ({ runMode: 'mock', apiKey: '' }));
}

describe('BrowserWorkflowEngine.validateWorkflow', () => {
  it('detects a real cycle', () => {
    const engine = makeEngine();
    engine.registerAgent(localAgent('a', async () => ({})));
    engine.registerAgent(localAgent('b', async () => ({})));
    const bus = new WorkflowEventBus();
    const workflowEngine = new BrowserWorkflowEngine(engine, bus);

    const workflow: WorkflowDefinition = {
      id: 'cyclic',
      name: 'cyclic',
      nodes: [
        { id: 'a', agentId: 'a', dependsOn: ['b'], buildInput: () => ({}) },
        { id: 'b', agentId: 'b', dependsOn: ['a'], buildInput: () => ({}) },
      ],
    };

    const result = workflowEngine.validateWorkflow(workflow);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes('순환'))).toBe(true);
  });

  it('detects a reference to an unregistered agent', () => {
    const engine = makeEngine();
    const bus = new WorkflowEventBus();
    const workflowEngine = new BrowserWorkflowEngine(engine, bus);

    const workflow: WorkflowDefinition = {
      id: 'dangling',
      name: 'dangling',
      nodes: [{ id: 'a', agentId: 'nonexistent', dependsOn: [], buildInput: () => ({}) }],
    };

    const result = workflowEngine.validateWorkflow(workflow);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes('존재하지 않는 에이전트'))).toBe(true);
  });
});

describe('BrowserWorkflowEngine.runWorkflow', () => {
  it('runs two independent nodes truly concurrently', async () => {
    const engine = makeEngine();
    const active = { count: 0, max: 0 };
    engine.registerAgent(
      localAgent('lawRetriever', async () => {
        active.count += 1;
        active.max = Math.max(active.max, active.count);
        await sleep(30);
        active.count -= 1;
        return { 관련법령: [] };
      }),
    );
    engine.registerAgent(
      localAgent('historyRetriever', async () => {
        active.count += 1;
        active.max = Math.max(active.max, active.count);
        await sleep(30);
        active.count -= 1;
        return { 과거답변: [] };
      }),
    );

    const bus = new WorkflowEventBus();
    const workflowEngine = new BrowserWorkflowEngine(engine, bus);
    const workflow: WorkflowDefinition = {
      id: 'parallel-test',
      name: 'parallel-test',
      nodes: [
        { id: 'lawRetriever', agentId: 'lawRetriever', dependsOn: [], buildInput: () => ({}) },
        {
          id: 'historyRetriever',
          agentId: 'historyRetriever',
          dependsOn: [],
          buildInput: () => ({}),
        },
      ],
    };

    const result = await workflowEngine.runWorkflow(workflow, complaint, 4);
    expect(result.status).toBe('completed');
    expect(active.max).toBe(2);
  });

  it('skips downstream nodes when a required upstream node fails, but independent branches still complete', async () => {
    const engine = makeEngine();
    engine.registerAgent(
      localAgent('willFail', async () => {
        throw new Error('upstream broke');
      }),
    );
    engine.registerAgent(localAgent('dependent', async () => ({ ok: true })));
    engine.registerAgent(localAgent('independent', async () => ({ ok: true })));

    const bus = new WorkflowEventBus();
    const workflowEngine = new BrowserWorkflowEngine(engine, bus);
    const workflow: WorkflowDefinition = {
      id: 'failure-test',
      name: 'failure-test',
      nodes: [
        { id: 'willFail', agentId: 'willFail', dependsOn: [], buildInput: () => ({}) },
        { id: 'dependent', agentId: 'dependent', dependsOn: ['willFail'], buildInput: () => ({}) },
        { id: 'independent', agentId: 'independent', dependsOn: [], buildInput: () => ({}) },
      ],
    };

    const result = await workflowEngine.runWorkflow(workflow, complaint, 4);
    expect(result.status).toBe('failed');
    expect(result.outputs.dependent).toBeUndefined();
    expect(result.outputs.independent).toEqual({ ok: true });
    expect(result.results.some((r) => r.agentId === 'dependent')).toBe(false);
  });

  it('applies the revision edge exactly once even when shouldRevise keeps returning true', async () => {
    const engine = makeEngine();
    let drafterCalls = 0;
    let reviewerCalls = 0;
    engine.registerAgent(localAgent('classifier', async () => ({ done: true })));
    engine.registerAgent(
      localAgent('drafter', async () => {
        drafterCalls += 1;
        return { draft: `v${drafterCalls}` };
      }),
    );
    engine.registerAgent(
      localAgent('reviewer', async () => {
        reviewerCalls += 1;
        return { needsRevision: true };
      }),
    );

    const bus = new WorkflowEventBus();
    const workflowEngine = new BrowserWorkflowEngine(engine, bus);
    const workflow: WorkflowDefinition = {
      id: 'revision-test',
      name: 'revision-test',
      nodes: [
        { id: 'classifier', agentId: 'classifier', dependsOn: [], buildInput: () => ({}) },
        { id: 'drafter', agentId: 'drafter', dependsOn: ['classifier'], buildInput: () => ({}) },
        { id: 'reviewer', agentId: 'reviewer', dependsOn: ['drafter'], buildInput: () => ({}) },
      ],
      revisionEdge: {
        from: 'reviewer',
        to: 'drafter',
        maxRevisions: 1,
        shouldRevise: (output) => (output as { needsRevision: boolean }).needsRevision === true,
        buildRevisionInput: () => ({}),
        rereviewAfterRevision: true,
      },
    };

    const result = await workflowEngine.runWorkflow(workflow, complaint, 4);
    expect(result.status).toBe('completed');
    expect(result.revisionCount).toBe(1);
    expect(drafterCalls).toBe(2);
    expect(reviewerCalls).toBe(2);
  });
});
