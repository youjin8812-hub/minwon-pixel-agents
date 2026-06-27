// Browser-only complaint-drafting domain types. Pure client-side: no relation
// to server/src/complaints/* (a separate, unused, server-side batch design).

export type RunMode = 'mock' | 'openrouter';

export interface ComplaintInput {
  sourceIndex: number;
  id: string;
  title: string;
  content: string;
}

export type AgentStatus =
  | 'idle'
  | 'queued'
  | 'walking'
  | 'running'
  | 'waiting'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type AgentAnimation = 'idle' | 'walk' | 'read' | 'type' | 'waiting' | 'error';

export interface BrowserAgentDefinition {
  id: string;
  name: string;
  role: string;
  description: string;
  model: string;
  systemPrompt: string;
  /** Logical role id used by characterBinding.ts; NOT the numeric Character id. */
  characterId: string;
  animationWhenRunning: AgentAnimation;
  temperature: number;
  maxTokens: number;
  outputMode: 'text' | 'json';
  enabled: boolean;
  /** True for the Supervisor stub: never calls OpenRouter, resolves locally. */
  isLocal?: boolean;
  /** Required when isLocal is true; resolves the agent's output without any network call. */
  localRunner?: (input: unknown) => Promise<unknown>;
}

export interface AgentJob {
  jobId: string;
  agentId: string;
  input: unknown;
}

export interface OpenRouterUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

export interface AgentRunResult {
  jobId: string;
  agentId: string;
  model: string;
  input: unknown;
  output: unknown;
  rawText: string;
  status: 'completed' | 'failed' | 'cancelled';
  startedAt: number;
  completedAt: number;
  durationMs: number;
  error?: string;
  usage?: OpenRouterUsage;
}

export interface WorkflowContext {
  complaint: ComplaintInput;
  /** nodeId -> output, accumulated as the run progresses */
  outputs: Record<string, unknown>;
  revisionCount: number;
}

export interface WorkflowNode {
  id: string;
  agentId: string;
  dependsOn: string[];
  buildInput: (context: WorkflowContext) => unknown;
  optional?: boolean;
}

export interface RevisionEdge {
  /** Node id whose output decides whether a revision is needed (e.g. reviewer). */
  from: string;
  /** Node id to re-run (e.g. drafter). */
  to: string;
  maxRevisions: number;
  shouldRevise: (output: unknown) => boolean;
  buildRevisionInput: (context: WorkflowContext, priorOutput: unknown) => unknown;
  /** After revision + re-run of `to`, optionally also re-run `from` to re-review. */
  rereviewAfterRevision?: boolean;
}

export interface WorkflowDefinition {
  id: string;
  name: string;
  nodes: WorkflowNode[];
  revisionEdge?: RevisionEdge;
}

export type WorkflowEvent =
  | { type: 'workflow-started'; workflowRunId: string }
  | { type: 'agent-queued'; agentId: string; nodeId: string }
  | { type: 'agent-walking'; agentId: string; nodeId: string }
  | { type: 'agent-started'; agentId: string; nodeId: string }
  | { type: 'agent-completed'; agentId: string; nodeId: string; result: AgentRunResult }
  | { type: 'agent-failed'; agentId: string; nodeId: string; error: string }
  | { type: 'handoff'; fromNodeId: string; toNodeId: string }
  | { type: 'revision-requested'; fromNodeId: string; toNodeId: string }
  | { type: 'workflow-completed'; workflowRunId: string }
  | { type: 'workflow-failed'; workflowRunId: string; error: string }
  | { type: 'workflow-cancelled'; workflowRunId: string };

export interface WorkflowValidationResult {
  valid: boolean;
  errors: string[];
}

export interface WorkflowRunResult {
  workflowRunId: string;
  status: 'completed' | 'failed' | 'cancelled';
  outputs: Record<string, unknown>;
  results: AgentRunResult[];
  revisionCount: number;
  error?: string;
}

export interface OpenRouterModel {
  id: string;
  name?: string;
  contextLength?: number;
}

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
  models?: OpenRouterModel[];
}

// ── Complaint agent output contracts (mirrors the attached HTML 1:1) ────────

export type Urgency = '상' | '중' | '하';
export type Similarity = '상' | '중' | '하';

export interface ClassifierOutput {
  부서: string;
  유형: string;
  긴급도: Urgency;
  분류근거: string;
}

export interface LegalReference {
  법령명: string;
  조항: string;
  요약: string;
  확인필요: boolean;
}

export interface PastAnswerReference {
  민원요약: string;
  답변요약: string;
  유사도: Similarity;
  확인필요: boolean;
}

export interface RetrieverOutput {
  관련법령: LegalReference[];
  과거답변: PastAnswerReference[];
}

export interface LawRetrieverOutput {
  관련법령: LegalReference[];
}

export interface HistoryRetrieverOutput {
  과거답변: PastAnswerReference[];
}

export interface DrafterOutput {
  답변초안: string;
  인용근거: string[];
  핵심포인트: string[];
}

export interface ReviewerOutput {
  통과여부: '통과' | '재작성';
  말투점검: string;
  정확성점검: string;
  근거점검: string;
  수정사항: string[];
  최종초안: string;
}

// ── Top-level UI/engine state ────────────────────────────────────────────────

export interface TimelineEntry {
  event: WorkflowEvent;
  at: number;
}

export interface AgentRuntimeState {
  status: AgentStatus;
  lastInput?: unknown;
  lastOutput?: unknown;
  lastError?: string;
  lastDurationMs?: number;
  lastModel?: string;
}

export type ConnectionStatus = 'disconnected' | 'testing' | 'connected' | 'error';
export type WorkflowRunStatus = 'idle' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface ComplaintOfficeState {
  runMode: RunMode;
  apiKey: string;
  connectionStatus: ConnectionStatus;
  connectionMessage?: string;

  globalDefaultModel: string;
  models: OpenRouterModel[];

  rawRows: Record<string, unknown>[];
  headers: string[];
  idColumn: string;
  titleColumn: string;
  contentColumn: string;
  fileMeta: string | null;

  complaints: ComplaintInput[];
  selectedComplaintIndex: number | null;

  agents: BrowserAgentDefinition[];
  selectedWorkflowId: string;
  maxConcurrency: number;

  activeWorkflowRunId: string | null;
  workflowStatus: WorkflowRunStatus;
  agentRuntime: Record<string, AgentRuntimeState>;
  timeline: TimelineEntry[];
  revisionCount: number;
  finalDraft: string;
  reviewResult: ReviewerOutput | null;
  errorMessage: string | null;
}
