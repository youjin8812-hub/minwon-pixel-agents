// Graph-based workflow scheduler. Resolves a DAG of WorkflowNodes in
// dependency "waves" (everything whose deps are satisfied runs together,
// bounded by maxConcurrency), with one special-cased revision re-run edge
// (reviewer -> drafter, capped) instead of general cycle support.

import type { BrowserAgentEngine } from './agentEngine.js';
import { generateId } from './agentEngine.js';
import { KOREAN_ERRORS } from './constants.js';
import type {
  AgentRunResult,
  ComplaintInput,
  WorkflowContext,
  WorkflowDefinition,
  WorkflowEvent,
  WorkflowNode,
  WorkflowRunResult,
  WorkflowValidationResult,
} from './types.js';

export class WorkflowEventBus {
  private readonly listeners = new Set<(event: WorkflowEvent) => void>();

  emit(event: WorkflowEvent): void {
    for (const listener of this.listeners) listener(event);
  }

  subscribe(handler: (event: WorkflowEvent) => void): () => void {
    this.listeners.add(handler);
    return () => this.listeners.delete(handler);
  }
}

function detectCycle(nodes: WorkflowNode[]): boolean {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const visiting = new Set<string>();
  const visited = new Set<string>();

  function dfs(id: string): boolean {
    if (visited.has(id)) return false;
    if (visiting.has(id)) return true;
    visiting.add(id);
    const node = nodeMap.get(id);
    for (const dep of node?.dependsOn ?? []) {
      if (dfs(dep)) return true;
    }
    visiting.delete(id);
    visited.add(id);
    return false;
  }

  return nodes.some((n) => dfs(n.id));
}

export class BrowserWorkflowEngine {
  private readonly runControllers = new Map<string, AbortController>();
  private readonly engine: BrowserAgentEngine;
  private readonly bus: WorkflowEventBus;

  constructor(engine: BrowserAgentEngine, bus: WorkflowEventBus) {
    this.engine = engine;
    this.bus = bus;
  }

  validateWorkflow(workflow: WorkflowDefinition): WorkflowValidationResult {
    const errors: string[] = [];
    const ids = new Set<string>();

    for (const node of workflow.nodes) {
      if (ids.has(node.id)) errors.push(`${KOREAN_ERRORS.duplicateNode}: ${node.id}`);
      ids.add(node.id);
    }

    const knownAgentIds = new Set(this.engine.listAgents().map((a) => a.id));
    for (const node of workflow.nodes) {
      if (!knownAgentIds.has(node.agentId)) {
        errors.push(`${KOREAN_ERRORS.unknownAgent}: ${node.agentId}`);
      }
      for (const dep of node.dependsOn) {
        if (!ids.has(dep)) {
          errors.push(`존재하지 않는 노드를 참조합니다: ${node.id} -> ${dep}`);
        }
      }
    }

    if (workflow.revisionEdge) {
      const { from, to } = workflow.revisionEdge;
      if (!ids.has(from) || !ids.has(to)) {
        errors.push('재작성 엣지가 존재하지 않는 노드를 참조합니다.');
      }
    }

    if (detectCycle(workflow.nodes)) {
      errors.push(KOREAN_ERRORS.cyclicWorkflow);
    }

    return { valid: errors.length === 0, errors };
  }

  async runWorkflow(
    workflow: WorkflowDefinition,
    complaint: ComplaintInput,
    maxConcurrency: number,
  ): Promise<WorkflowRunResult> {
    const workflowRunId = generateId('run');
    const validation = this.validateWorkflow(workflow);
    if (!validation.valid) {
      return {
        workflowRunId,
        status: 'failed',
        outputs: {},
        results: [],
        revisionCount: 0,
        error: validation.errors.join('; '),
      };
    }

    const controller = new AbortController();
    this.runControllers.set(workflowRunId, controller);
    try {
      return await this.executeWorkflow(
        workflow,
        complaint,
        maxConcurrency,
        workflowRunId,
        controller.signal,
      );
    } finally {
      this.runControllers.delete(workflowRunId);
    }
  }

  cancelWorkflow(workflowRunId: string): void {
    this.runControllers.get(workflowRunId)?.abort();
    this.engine.cancelAll();
  }

  /** Aborts every currently-active run. The UI only ever drives one run at a
   * time, so "Stop All" doesn't need to track a specific workflowRunId. */
  cancelAllRuns(): void {
    for (const controller of this.runControllers.values()) controller.abort();
    this.engine.cancelAll();
  }

  private async executeWorkflow(
    workflow: WorkflowDefinition,
    complaint: ComplaintInput,
    maxConcurrency: number,
    workflowRunId: string,
    signal: AbortSignal,
  ): Promise<WorkflowRunResult> {
    const { bus, engine } = this;
    bus.emit({ type: 'workflow-started', workflowRunId });

    const context: WorkflowContext = { complaint, outputs: {}, revisionCount: 0 };
    const results: AgentRunResult[] = [];
    const completed = new Set<string>();
    const failed = new Set<string>();
    const skipped = new Set<string>();
    const nodesById = new Map(workflow.nodes.map((n) => [n.id, n]));
    let cancelled = false;

    const recomputeSkips = (): void => {
      for (const node of workflow.nodes) {
        if (completed.has(node.id) || failed.has(node.id) || skipped.has(node.id)) continue;
        const blocked = node.dependsOn.some((dep) => failed.has(dep) || skipped.has(dep));
        if (blocked) skipped.add(node.id);
      }
    };

    const emitHandoff = (fromNodeId: string, node: WorkflowNode): void => {
      bus.emit({ type: 'handoff', fromNodeId, toNodeId: node.id });
      bus.emit({ type: 'agent-queued', agentId: node.agentId, nodeId: node.id });
      bus.emit({ type: 'agent-walking', agentId: node.agentId, nodeId: node.id });
      bus.emit({ type: 'agent-started', agentId: node.agentId, nodeId: node.id });
    };

    while (!signal.aborted) {
      recomputeSkips();
      if (completed.size + failed.size + skipped.size >= workflow.nodes.length) break;

      const ready = workflow.nodes.filter(
        (n) =>
          !completed.has(n.id) &&
          !failed.has(n.id) &&
          !skipped.has(n.id) &&
          n.dependsOn.every((dep) => completed.has(dep)),
      );
      if (ready.length === 0) break; // nothing else can progress

      for (const node of ready) {
        bus.emit({ type: 'agent-queued', agentId: node.agentId, nodeId: node.id });
      }
      for (const node of ready) {
        bus.emit({ type: 'agent-walking', agentId: node.agentId, nodeId: node.id });
      }
      for (const node of ready) {
        bus.emit({ type: 'agent-started', agentId: node.agentId, nodeId: node.id });
      }

      const jobs = ready.map((node) => ({
        jobId: generateId('job'),
        agentId: node.agentId,
        input: node.buildInput(context),
      }));
      const waveResults = await engine.runAgentsParallel(jobs, maxConcurrency);

      waveResults.forEach((result, idx) => {
        const node = ready[idx];
        results.push(result);
        if (result.status === 'completed') {
          completed.add(node.id);
          context.outputs[node.id] = result.output;
          bus.emit({ type: 'agent-completed', agentId: node.agentId, nodeId: node.id, result });
        } else if (result.status === 'cancelled') {
          cancelled = true;
        } else {
          failed.add(node.id);
          bus.emit({
            type: 'agent-failed',
            agentId: node.agentId,
            nodeId: node.id,
            error: result.error ?? KOREAN_ERRORS.upstreamFailed,
          });
        }
      });

      if (cancelled || signal.aborted) break;

      // Revision edge: only fires once (gated by maxRevisions), right after
      // the "from" node (reviewer) completes in this wave.
      const edge = workflow.revisionEdge;
      if (edge && completed.has(edge.from) && context.revisionCount < edge.maxRevisions) {
        const fromOutput = context.outputs[edge.from];
        if (edge.shouldRevise(fromOutput)) {
          context.revisionCount += 1;
          bus.emit({ type: 'revision-requested', fromNodeId: edge.from, toNodeId: edge.to });

          const toNode = nodesById.get(edge.to)!;
          emitHandoff(edge.from, toNode);
          const revisionInput = edge.buildRevisionInput(context, fromOutput);
          const revisionResult = await engine.runAgent(toNode.agentId, revisionInput);
          results.push(revisionResult);

          if (revisionResult.status === 'completed') {
            context.outputs[toNode.id] = revisionResult.output;
            bus.emit({
              type: 'agent-completed',
              agentId: toNode.agentId,
              nodeId: toNode.id,
              result: revisionResult,
            });

            if (edge.rereviewAfterRevision) {
              const fromNode = nodesById.get(edge.from)!;
              emitHandoff(toNode.id, fromNode);
              const reReviewInput = fromNode.buildInput(context);
              const reReviewResult = await engine.runAgent(fromNode.agentId, reReviewInput);
              results.push(reReviewResult);
              if (reReviewResult.status === 'completed') {
                context.outputs[fromNode.id] = reReviewResult.output;
                bus.emit({
                  type: 'agent-completed',
                  agentId: fromNode.agentId,
                  nodeId: fromNode.id,
                  result: reReviewResult,
                });
              } else {
                failed.add(fromNode.id);
                bus.emit({
                  type: 'agent-failed',
                  agentId: fromNode.agentId,
                  nodeId: fromNode.id,
                  error: reReviewResult.error ?? KOREAN_ERRORS.upstreamFailed,
                });
              }
            }
          } else if (revisionResult.status === 'cancelled') {
            cancelled = true;
          } else {
            failed.add(toNode.id);
            bus.emit({
              type: 'agent-failed',
              agentId: toNode.agentId,
              nodeId: toNode.id,
              error: revisionResult.error ?? KOREAN_ERRORS.upstreamFailed,
            });
          }
        }
      }
    }

    if (signal.aborted) cancelled = true;

    const status: WorkflowRunResult['status'] = cancelled
      ? 'cancelled'
      : failed.size > 0
        ? 'failed'
        : 'completed';

    if (status === 'completed') bus.emit({ type: 'workflow-completed', workflowRunId });
    else if (status === 'cancelled') bus.emit({ type: 'workflow-cancelled', workflowRunId });
    else {
      const failedSummary = [...failed].join(', ');
      bus.emit({ type: 'workflow-failed', workflowRunId, error: failedSummary });
    }

    return {
      workflowRunId,
      status,
      outputs: context.outputs,
      results,
      revisionCount: context.revisionCount,
      error: status === 'failed' ? `실행 실패 노드: ${[...failed].join(', ')}` : undefined,
    };
  }
}
