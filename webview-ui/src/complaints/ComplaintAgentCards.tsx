import { COMPLAINT_VISIBLE_ROLE_IDS } from './constants.js';
import type { AgentRuntimeState, AgentStatus } from './types.js';
import type { UseComplaintOffice } from './useComplaintOffice.js';

const STATUS_LABEL: Record<AgentStatus, string> = {
  idle: '대기 중',
  queued: '대기 중',
  walking: '이동 중',
  running: '실행 중',
  waiting: '대기 중',
  completed: '완료',
  failed: '오류',
  cancelled: '중지됨',
};

const STATUS_DOT_CLASS: Record<AgentStatus, string> = {
  idle: 'bg-text-muted',
  queued: 'bg-text-muted',
  walking: 'bg-accent-bright',
  running: 'bg-accent-bright',
  waiting: 'bg-accent-bright',
  completed: 'bg-status-success',
  failed: 'bg-danger',
  cancelled: 'bg-text-muted',
};

const ROLE_LABEL: Record<(typeof COMPLAINT_VISIBLE_ROLE_IDS)[number], string> = {
  classifier: '분류 담당',
  retriever: '검색 담당',
  drafter: '작성 담당',
  reviewer: '검수 담당',
};

const STATUS_PRIORITY: AgentStatus[] = [
  'failed',
  'running',
  'walking',
  'queued',
  'waiting',
  'completed',
  'cancelled',
  'idle',
];

function pickRuntime(
  roleId: string,
  runtime: Record<string, AgentRuntimeState>,
): AgentRuntimeState | undefined {
  if (roleId !== 'retriever') return runtime[roleId];
  const candidates = [runtime.retriever, runtime.lawRetriever, runtime.historyRetriever].filter(
    (item): item is AgentRuntimeState => item !== undefined,
  );
  return candidates.sort(
    (a, b) => STATUS_PRIORITY.indexOf(a.status) - STATUS_PRIORITY.indexOf(b.status),
  )[0];
}

interface ComplaintAgentCardsProps {
  office: UseComplaintOffice;
}

export function ComplaintAgentCards({ office }: ComplaintAgentCardsProps) {
  const { state, characterLabels, complaintCharacterIds } = office;

  return (
    <div className="grid grid-cols-4 gap-4">
      {COMPLAINT_VISIBLE_ROLE_IDS.map((roleId, index) => {
        const agent = state.agents.find((a) => a.id === roleId);
        const runtime = pickRuntime(roleId, state.agentRuntime);
        const status: AgentStatus = runtime?.status ?? 'idle';
        const model = runtime?.lastModel || agent?.model || state.globalDefaultModel;
        const characterId = complaintCharacterIds[index];
        const currentMessage =
          characterId !== undefined ? characterLabels.get(characterId)?.label : undefined;

        return (
          <div
            key={roleId}
            className="pixel-panel bg-bg-dark p-6 flex flex-col gap-2"
            data-testid="complaint-agent-card"
          >
            <div className="flex items-center gap-4">
              <span className={`inline-block w-6 h-6 ${STATUS_DOT_CLASS[status]}`} />
              <span className="text-2xs text-text">{agent?.name ?? ROLE_LABEL[roleId]}</span>
            </div>
            <span className="text-2xs text-text-muted truncate">{ROLE_LABEL[roleId]}</span>
            <span className="text-2xs text-text-muted truncate">{model}</span>
            <span className="text-2xs text-text">{STATUS_LABEL[status]}</span>
            {currentMessage && (
              <span className="text-2xs text-text-muted truncate">{currentMessage}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
