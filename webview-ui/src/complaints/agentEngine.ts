// Generic, complaint-agnostic browser agent engine: registry + single/parallel
// execution with bounded concurrency + per-agent/global cancellation. The
// complaint domain (presets.ts) supplies the BrowserAgentDefinitions; this
// module knows nothing about classifiers/drafters/etc.

import { runMockAgent } from './mockAgents.js';
import { OpenRouterBrowserClient } from './openRouterClient.js';
import type { AgentJob, AgentRunResult, BrowserAgentDefinition, RunMode } from './types.js';

export interface AgentEngineConfig {
  runMode: RunMode;
  apiKey: string;
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export class BrowserAgentEngine {
  private readonly agents = new Map<string, BrowserAgentDefinition>();
  private readonly controllersByAgent = new Map<string, Set<AbortController>>();
  private readonly client = new OpenRouterBrowserClient();
  private readonly getConfig: () => AgentEngineConfig;

  constructor(getConfig: () => AgentEngineConfig) {
    this.getConfig = getConfig;
  }

  registerAgent(agent: BrowserAgentDefinition): void {
    this.agents.set(agent.id, agent);
  }

  updateAgent(agentId: string, patch: Partial<BrowserAgentDefinition>): void {
    const existing = this.agents.get(agentId);
    if (!existing) return;
    this.agents.set(agentId, { ...existing, ...patch });
  }

  removeAgent(agentId: string): void {
    this.agents.delete(agentId);
  }

  getAgent(agentId: string): BrowserAgentDefinition | undefined {
    return this.agents.get(agentId);
  }

  listAgents(): BrowserAgentDefinition[] {
    return [...this.agents.values()];
  }

  async runAgent(agentId: string, input: unknown): Promise<AgentRunResult> {
    const agent = this.agents.get(agentId);
    if (!agent) {
      throw new Error(`존재하지 않는 에이전트입니다: ${agentId}`);
    }

    const jobId = generateId('job');
    const startedAt = Date.now();
    const controller = new AbortController();
    let bucket = this.controllersByAgent.get(agentId);
    if (!bucket) {
      bucket = new Set();
      this.controllersByAgent.set(agentId, bucket);
    }
    bucket.add(controller);

    try {
      let output: unknown = null;
      let rawText = '';
      let usage: AgentRunResult['usage'];

      if (agent.isLocal) {
        if (!agent.localRunner) {
          throw new Error(`로컬 에이전트에 localRunner가 정의되지 않았습니다: ${agentId}`);
        }
        output = await agent.localRunner(input);
      } else {
        const { runMode, apiKey } = this.getConfig();
        if (runMode === 'mock') {
          output = await runMockAgent(agentId, input);
        } else {
          const userContent = `다음 입력을 처리하라.\n${JSON.stringify(input, null, 2)}`;
          const response = await this.client.chat(
            apiKey,
            {
              model: agent.model,
              systemPrompt: agent.systemPrompt,
              userContent,
              temperature: agent.temperature,
              maxTokens: agent.maxTokens,
            },
            controller.signal,
          );
          output = response.parsed;
          rawText = response.rawText;
          usage = response.usage;
        }
      }

      const completedAt = Date.now();
      return {
        jobId,
        agentId,
        model: agent.model,
        input,
        output,
        rawText,
        status: 'completed',
        startedAt,
        completedAt,
        durationMs: completedAt - startedAt,
        usage,
      };
    } catch (error) {
      const completedAt = Date.now();
      const cancelled = controller.signal.aborted;
      return {
        jobId,
        agentId,
        model: agent.model,
        input,
        output: null,
        rawText: '',
        status: cancelled ? 'cancelled' : 'failed',
        startedAt,
        completedAt,
        durationMs: completedAt - startedAt,
        error: error instanceof Error ? error.message : String(error),
      };
    } finally {
      bucket.delete(controller);
    }
  }

  /** Runs jobs with up to `maxConcurrency` in flight at once. A failed job
   * never aborts its siblings — each job settles independently. */
  async runAgentsParallel(jobs: AgentJob[], maxConcurrency: number): Promise<AgentRunResult[]> {
    const results: AgentRunResult[] = new Array(jobs.length);
    let nextIndex = 0;

    const runNext = async (): Promise<void> => {
      const idx = nextIndex;
      nextIndex += 1;
      if (idx >= jobs.length) return;
      const job = jobs[idx];

      const outcome = await Promise.allSettled([this.runAgent(job.agentId, job.input)]);
      const settled = outcome[0];
      results[idx] =
        settled.status === 'fulfilled'
          ? settled.value
          : {
              jobId: job.jobId,
              agentId: job.agentId,
              model: this.agents.get(job.agentId)?.model ?? '',
              input: job.input,
              output: null,
              rawText: '',
              status: 'failed',
              startedAt: Date.now(),
              completedAt: Date.now(),
              durationMs: 0,
              error:
                settled.reason instanceof Error ? settled.reason.message : String(settled.reason),
            };

      return runNext();
    };

    const workerCount = Math.max(1, Math.min(maxConcurrency, jobs.length));
    await Promise.all(Array.from({ length: workerCount }, () => runNext()));
    return results;
  }

  cancelAgent(agentId: string): void {
    const bucket = this.controllersByAgent.get(agentId);
    if (!bucket) return;
    for (const controller of bucket) controller.abort();
  }

  cancelAll(): void {
    for (const bucket of this.controllersByAgent.values()) {
      for (const controller of bucket) controller.abort();
    }
  }
}
