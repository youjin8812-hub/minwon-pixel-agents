import { API_AGENT_DEFAULT_MODEL } from '../providers/hook/api-agent/constants.js';
import type { OpenRouterMessage } from '../providers/hook/api-agent/openrouterClient.js';
import { chatCompletion } from '../providers/hook/api-agent/openrouterClient.js';
import type { BlackboardStore } from './blackboard.js';
import { DEFAULT_MAX_ROUNDS } from './blackboard.js';
import type { KnowledgeIndex } from './knowledgeSearch.js';
import { ROLE_AGENT_DEFINITIONS } from './roleAgents.js';
import type {
  Blackboard,
  ComplaintRow,
  ComplaintRunResult,
  RoleName,
  SubAgentDefinition,
} from './types.js';

export interface OrchestratorDeps {
  apiKey: string;
  model?: string;
  knowledgeIndex: KnowledgeIndex;
  blackboard: BlackboardStore;
  maxRounds?: number;
  /** Phase 5 (pixel visualization) hooks in here — orchestrator itself has
   *  zero AgentStateStore/webview knowledge, kept fully decoupled. */
  onSubAgentStart?: (complaintId: string, role: RoleName, subAgent: string) => void;
  onSubAgentEnd?: (complaintId: string, role: RoleName, subAgent: string) => void;
}

interface SubAgentLocation {
  role: RoleName;
  sub: SubAgentDefinition;
}

function findSubAgent(name: string): SubAgentLocation {
  for (const role of ROLE_AGENT_DEFINITIONS) {
    const sub = role.subAgents.find((s) => s.name === name);
    if (sub) return { role: role.role, sub };
  }
  throw new Error(`Unknown sub-agent: ${name}`);
}

/** Forces structured output via tool_choice and parses the single tool
 *  call's arguments. Throws if the model doesn't call the forced tool
 *  (network/model misbehavior) — caller's runComplaint() catches this per
 *  row so one bad row doesn't abort the whole batch. */
async function callSubAgent(
  name: string,
  userContent: string,
  complaintId: string,
  deps: OrchestratorDeps,
): Promise<Record<string, unknown>> {
  const { role, sub } = findSubAgent(name);
  deps.onSubAgentStart?.(complaintId, role, name);
  try {
    const messages: OpenRouterMessage[] = [
      { role: 'system', content: sub.systemPrompt },
      { role: 'user', content: userContent },
    ];
    const response = await chatCompletion(
      messages,
      [sub.resultTool],
      deps.model ?? API_AGENT_DEFAULT_MODEL,
      deps.apiKey,
      { type: 'function', function: { name: sub.resultTool.function.name } },
    );
    const call = response.choices[0]?.message.tool_calls?.[0];
    if (!call) throw new Error(`${name}이 구조화된 결과를 반환하지 않았습니다`);
    const result = JSON.parse(call.function.arguments) as Record<string, unknown>;
    deps.blackboard.appendLog(complaintId, {
      role,
      subAgent: name,
      summary:
        typeof result.summary === 'string' ? result.summary : JSON.stringify(result).slice(0, 200),
      sendTo: result.sendTo as { target: RoleName; reason: string } | undefined,
      timestamp: Date.now(),
    });
    return result;
  } finally {
    deps.onSubAgentEnd?.(complaintId, role, name);
  }
}

/** legal_researcher is restricted to knowledge/ search results only. If the
 *  index has nothing indexed (or nothing relevant), legalBasis is forced to
 *  "미확인" in CODE — not left to the model's instruction-following alone
 *  (defense in depth per 구현계획 §13). */
async function runSearch(
  row: ComplaintRow,
  complaintId: string,
  deps: OrchestratorDeps,
  revisionReason?: string,
): Promise<void> {
  const precedents = await deps.knowledgeIndex.search(row.maskedBody, 'precedent');
  const precedentResult = await callSubAgent(
    'precedent_retriever',
    `민원 본문: ${row.maskedBody}\n\n유사 민원(쟁점 비교용, 법적 근거 아님):\n${
      precedents.map((p) => `- ${p.text}`).join('\n') || '(검색 결과 없음)'
    }`,
    complaintId,
    deps,
  );
  deps.blackboard.update(complaintId, { precedents: precedentResult });

  const knowledgeHits = await deps.knowledgeIndex.search(row.maskedBody, 'knowledge');
  let legalResult: Record<string, unknown>;
  if (knowledgeHits.length === 0) {
    legalResult = { legalBasis: '미확인', confirmed: false };
  } else {
    legalResult = await callSubAgent(
      'legal_researcher',
      `민원 본문: ${row.maskedBody}\n\nknowledge/ 검색 결과:\n${knowledgeHits.map((h) => `- (${h.source}) ${h.text}`).join('\n')}` +
        (revisionReason ? `\n\n검수 단계의 보완 요청: ${revisionReason}` : ''),
      complaintId,
      deps,
    );
  }
  deps.blackboard.update(complaintId, { legalBasis: legalResult });
}

async function runDrafting(
  row: ComplaintRow,
  complaintId: string,
  deps: OrchestratorDeps,
  revisionReason?: string,
): Promise<void> {
  const board = deps.blackboard.get(complaintId);
  const context =
    `민원 본문: ${row.maskedBody}\n` +
    `분류: ${JSON.stringify(board?.classification ?? {})}\n` +
    `소관: ${JSON.stringify(board?.jurisdiction ?? {})}\n` +
    `유사민원 쟁점: ${JSON.stringify(board?.precedents ?? {})}\n` +
    `법률근거: ${JSON.stringify(board?.legalBasis ?? {})}\n` +
    `위험점검: ${JSON.stringify(board?.risk ?? {})}` +
    (revisionReason ? `\n\n검수 단계의 수정 요청: ${revisionReason}` : '');

  const draftResult = await callSubAgent('draft_writer', context, complaintId, deps);
  deps.blackboard.update(complaintId, { draft: draftResult.draft as string });

  const styleResult = await callSubAgent(
    'citizen_communication',
    `초안: ${draftResult.draft as string}`,
    complaintId,
    deps,
  );
  deps.blackboard.update(complaintId, { communicationStyle: styleResult });
}

function buildReviewContext(row: ComplaintRow, board: Blackboard | undefined): string {
  return (
    `민원 본문: ${row.maskedBody}\n` +
    `초안(문체 정리본): ${(board?.communicationStyle as { revisedDraft?: string } | undefined)?.revisedDraft ?? board?.draft ?? ''}\n` +
    `법률근거: ${JSON.stringify(board?.legalBasis ?? {})}\n` +
    `위험점검: ${JSON.stringify(board?.risk ?? {})}`
  );
}

function issuesOf(value: unknown): string[] {
  return Array.isArray((value as { issues?: unknown })?.issues)
    ? (value as { issues: string[] }).issues
    : [];
}

export async function runComplaint(
  row: ComplaintRow,
  deps: OrchestratorDeps,
): Promise<ComplaintRunResult> {
  const start = Date.now();
  const complaintId = row.rowId;
  const maxRounds = deps.maxRounds ?? DEFAULT_MAX_ROUNDS;
  deps.blackboard.create(complaintId);
  const extraNotes: string[] = [];

  try {
    const classification = await callSubAgent(
      'classifier',
      `민원 본문: ${row.maskedBody}`,
      complaintId,
      deps,
    );
    deps.blackboard.update(complaintId, { classification });

    const jurisdiction = await callSubAgent(
      'jurisdiction',
      `분류 결과: ${JSON.stringify(classification)}`,
      complaintId,
      deps,
    );
    deps.blackboard.update(complaintId, { jurisdiction });

    await runSearch(row, complaintId, deps);
    await runDrafting(row, complaintId, deps);

    let legalVerification: Record<string, unknown> = {};
    let qualityReview: Record<string, unknown> = {};

    for (;;) {
      const board = deps.blackboard.get(complaintId);
      const context = buildReviewContext(row, board);

      legalVerification = await callSubAgent('legal_verifier', context, complaintId, deps);
      deps.blackboard.update(complaintId, { legalVerification });

      qualityReview = await callSubAgent('quality_reviewer', context, complaintId, deps);
      deps.blackboard.update(complaintId, { qualityReview });

      const risk = await callSubAgent('risk_checker', context, complaintId, deps);
      deps.blackboard.update(complaintId, { risk });

      const sendTo =
        (legalVerification.sendTo as { target: RoleName; reason: string } | undefined) ??
        (qualityReview.sendTo as { target: RoleName; reason: string } | undefined);

      if (!sendTo) break;
      if (deps.blackboard.hasReachedRoundCap(complaintId, maxRounds)) {
        extraNotes.push('라운드 한도 도달 — 수동 검토 필요');
        break;
      }
      deps.blackboard.incrementRound(complaintId);

      if (sendTo.target === 'search') {
        await runSearch(row, complaintId, deps, sendTo.reason);
      } else {
        await runDrafting(row, complaintId, deps, sendTo.reason);
      }
    }

    const board = deps.blackboard.get(complaintId);
    return {
      rowId: row.rowId,
      status: 'done',
      draftAnswer:
        (board?.communicationStyle as { revisedDraft?: string } | undefined)?.revisedDraft ??
        board?.draft ??
        '',
      reviewNotes: [...issuesOf(legalVerification), ...issuesOf(qualityReview), ...extraNotes].join(
        '; ',
      ),
      classification: JSON.stringify(board?.classification ?? {}),
      jurisdiction: JSON.stringify(board?.jurisdiction ?? {}),
      legalReview: JSON.stringify(board?.legalVerification ?? {}),
      qualityReview: JSON.stringify(board?.qualityReview ?? {}),
      roundCount: board?.round ?? 0,
      processingMs: Date.now() - start,
    };
  } catch (err) {
    return {
      rowId: row.rowId,
      status: 'error',
      draftAnswer: '',
      reviewNotes: '',
      classification: '',
      jurisdiction: '',
      legalReview: '',
      qualityReview: '',
      roundCount: deps.blackboard.get(complaintId)?.round ?? 0,
      processingMs: Date.now() - start,
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    deps.blackboard.persist();
  }
}
