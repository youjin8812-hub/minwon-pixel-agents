// Two workflow presets sharing one fixed agent roster (supervisor +
// classifier + retriever(s) + drafter + reviewer). `sequentialPreset` matches
// the attached HTML 1:1; `parallelPreset` runs law/history retrieval
// concurrently. Both share the same revisionEdge (reviewer -> drafter, max 1).

import { DEFAULT_MODEL, SUPERVISOR_HANDOFF_DELAY_MS } from './constants.js';
import { getDefaultPrompt } from './prompts.js';
import type {
  BrowserAgentDefinition,
  ClassifierOutput,
  ComplaintInput,
  DrafterOutput,
  HistoryRetrieverOutput,
  LawRetrieverOutput,
  RetrieverOutput,
  ReviewerOutput,
  WorkflowContext,
  WorkflowDefinition,
} from './types.js';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runSupervisorStub(): Promise<{ 단계: string }> {
  await sleep(SUPERVISOR_HANDOFF_DELAY_MS);
  return { 단계: '처리 중' };
}

export function createDefaultAgents(): BrowserAgentDefinition[] {
  return [
    {
      id: 'supervisor',
      name: '감독관',
      role: 'supervisor',
      description:
        '민원을 접수하고 각 역할에 작업을 배분한 뒤 최종 결과를 취합합니다. OpenRouter를 호출하지 않습니다.',
      model: '',
      systemPrompt: '',
      characterId: 'supervisor',
      animationWhenRunning: 'read',
      temperature: 0,
      maxTokens: 0,
      outputMode: 'json',
      enabled: true,
      isLocal: true,
      localRunner: runSupervisorStub,
    },
    {
      id: 'classifier',
      name: '민원분류 담당',
      role: 'classifier',
      description: '민원의 소관 부서, 유형, 긴급도를 분류합니다.',
      model: DEFAULT_MODEL,
      systemPrompt: getDefaultPrompt('classifier'),
      characterId: 'classifier',
      animationWhenRunning: 'read',
      temperature: 0.1,
      maxTokens: 1200,
      outputMode: 'json',
      enabled: true,
    },
    {
      id: 'retriever',
      name: '근거조사 담당',
      role: 'retriever',
      description: '관련 법령 및 과거 답변 후보를 조사합니다.',
      model: DEFAULT_MODEL,
      systemPrompt: getDefaultPrompt('retriever'),
      characterId: 'retriever',
      animationWhenRunning: 'read',
      temperature: 0.1,
      maxTokens: 1200,
      outputMode: 'json',
      enabled: true,
    },
    {
      id: 'lawRetriever',
      name: '법령조사 담당',
      role: 'lawRetriever',
      description: '관련 법령 후보만 조사합니다 (병렬 워크플로용).',
      model: DEFAULT_MODEL,
      systemPrompt: getDefaultPrompt('lawRetriever'),
      characterId: 'lawRetriever',
      animationWhenRunning: 'read',
      temperature: 0.1,
      maxTokens: 1000,
      outputMode: 'json',
      enabled: true,
    },
    {
      id: 'historyRetriever',
      name: '사례조사 담당',
      role: 'historyRetriever',
      description: '과거 유사 민원 답변 후보만 조사합니다 (병렬 워크플로용).',
      model: DEFAULT_MODEL,
      systemPrompt: getDefaultPrompt('historyRetriever'),
      characterId: 'historyRetriever',
      animationWhenRunning: 'read',
      temperature: 0.1,
      maxTokens: 1000,
      outputMode: 'json',
      enabled: true,
    },
    {
      id: 'drafter',
      name: '답변작성 담당',
      role: 'drafter',
      description: '근거 기반 답변 초안을 작성합니다.',
      model: DEFAULT_MODEL,
      systemPrompt: getDefaultPrompt('drafter'),
      characterId: 'drafter',
      animationWhenRunning: 'type',
      temperature: 0.2,
      maxTokens: 1800,
      outputMode: 'json',
      enabled: true,
    },
    {
      id: 'reviewer',
      name: '답변검수 담당',
      role: 'reviewer',
      description: '답변 초안의 말투·정확성·근거를 검수합니다.',
      model: DEFAULT_MODEL,
      systemPrompt: getDefaultPrompt('reviewer'),
      characterId: 'reviewer',
      animationWhenRunning: 'read',
      temperature: 0.1,
      maxTokens: 1800,
      outputMode: 'json',
      enabled: true,
    },
  ];
}

function complaintOf(context: WorkflowContext): ComplaintInput {
  return context.complaint;
}

function buildClassifierInput(context: WorkflowContext): unknown {
  const complaint = complaintOf(context);
  return {
    민원신청번호: complaint.id,
    민원제목: complaint.title,
    민원원문: complaint.content,
  };
}

function buildRetrieverInput(context: WorkflowContext): unknown {
  return {
    민원원문: complaintOf(context).content,
    분류결과: context.outputs.classifier as ClassifierOutput | undefined,
  };
}

function buildDrafterInputSequential(context: WorkflowContext): unknown {
  const complaint = complaintOf(context);
  const retrieval = context.outputs.retriever as RetrieverOutput | undefined;
  return {
    민원원문: complaint.content,
    민원제목: complaint.title,
    분류결과: context.outputs.classifier as ClassifierOutput | undefined,
    관련법령: retrieval?.관련법령 ?? [],
    과거답변: retrieval?.과거답변 ?? [],
  };
}

function buildDrafterInputParallel(context: WorkflowContext): unknown {
  const complaint = complaintOf(context);
  const law = context.outputs.lawRetriever as LawRetrieverOutput | undefined;
  const history = context.outputs.historyRetriever as HistoryRetrieverOutput | undefined;
  return {
    민원원문: complaint.content,
    민원제목: complaint.title,
    분류결과: context.outputs.classifier as ClassifierOutput | undefined,
    관련법령: law?.관련법령 ?? [],
    과거답변: history?.과거답변 ?? [],
  };
}

function buildReviewerInput(context: WorkflowContext): unknown {
  const draft = context.outputs.drafter as DrafterOutput | undefined;
  return {
    민원원문: complaintOf(context).content,
    답변초안: draft?.답변초안 ?? '',
    인용근거: draft?.인용근거 ?? [],
  };
}

const REVISION_INSTRUCTION =
  '검수 의견에서 지적된 사항을 모두 반영하되, 확인되지 않은 법령·사실을 단정적으로 쓰지 말 것';

function buildRevisionInput(buildBaseInput: (context: WorkflowContext) => unknown) {
  return (context: WorkflowContext, priorOutput: unknown): unknown => {
    const review = priorOutput as ReviewerOutput;
    const base = buildBaseInput(context) as Record<string, unknown>;
    const draft = context.outputs.drafter as DrafterOutput | undefined;
    return {
      ...base,
      기존답변초안: draft?.답변초안 ?? '',
      검수의견: review.수정사항 ?? [],
      재작성지시: REVISION_INSTRUCTION,
    };
  };
}

function shouldRevise(output: unknown): boolean {
  return (output as ReviewerOutput)?.통과여부 === '재작성';
}

export const sequentialPreset: WorkflowDefinition = {
  id: 'sequential',
  name: 'HTML 호환 순차 워크플로',
  nodes: [
    { id: 'intake', agentId: 'supervisor', dependsOn: [], buildInput: () => ({}) },
    {
      id: 'classifier',
      agentId: 'classifier',
      dependsOn: ['intake'],
      buildInput: buildClassifierInput,
    },
    {
      id: 'retriever',
      agentId: 'retriever',
      dependsOn: ['classifier'],
      buildInput: buildRetrieverInput,
    },
    {
      id: 'drafter',
      agentId: 'drafter',
      dependsOn: ['retriever'],
      buildInput: buildDrafterInputSequential,
    },
    { id: 'reviewer', agentId: 'reviewer', dependsOn: ['drafter'], buildInput: buildReviewerInput },
    { id: 'wrapup', agentId: 'supervisor', dependsOn: ['reviewer'], buildInput: () => ({}) },
  ],
  revisionEdge: {
    from: 'reviewer',
    to: 'drafter',
    maxRevisions: 1,
    shouldRevise,
    buildRevisionInput: buildRevisionInput(buildDrafterInputSequential),
    rereviewAfterRevision: true,
  },
};

export const parallelPreset: WorkflowDefinition = {
  id: 'parallel',
  name: '병렬 확장 워크플로 (법령/사례 동시 조사)',
  nodes: [
    { id: 'intake', agentId: 'supervisor', dependsOn: [], buildInput: () => ({}) },
    {
      id: 'classifier',
      agentId: 'classifier',
      dependsOn: ['intake'],
      buildInput: buildClassifierInput,
    },
    {
      id: 'lawRetriever',
      agentId: 'lawRetriever',
      dependsOn: ['classifier'],
      buildInput: buildRetrieverInput,
    },
    {
      id: 'historyRetriever',
      agentId: 'historyRetriever',
      dependsOn: ['classifier'],
      buildInput: buildRetrieverInput,
    },
    {
      id: 'drafter',
      agentId: 'drafter',
      dependsOn: ['lawRetriever', 'historyRetriever'],
      buildInput: buildDrafterInputParallel,
    },
    { id: 'reviewer', agentId: 'reviewer', dependsOn: ['drafter'], buildInput: buildReviewerInput },
    { id: 'wrapup', agentId: 'supervisor', dependsOn: ['reviewer'], buildInput: () => ({}) },
  ],
  revisionEdge: {
    from: 'reviewer',
    to: 'drafter',
    maxRevisions: 1,
    shouldRevise,
    buildRevisionInput: buildRevisionInput(buildDrafterInputParallel),
    rereviewAfterRevision: true,
  },
};

export const WORKFLOW_PRESETS: WorkflowDefinition[] = [sequentialPreset, parallelPreset];

/** Distinct agentIds used by a workflow, in first-appearance order — the
 * order roles are spawned/seated in the complaint office. */
export function getWorkflowRoleIds(workflow: WorkflowDefinition): string[] {
  return [...new Set(workflow.nodes.map((n) => n.agentId))];
}
