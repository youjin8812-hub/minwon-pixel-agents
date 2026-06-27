import { Button } from '../components/ui/Button.js';
import type { UseComplaintOffice } from './useComplaintOffice.js';

interface ResultPanelProps {
  office: UseComplaintOffice;
}

function formatJson(value: unknown): string {
  if (value === null || value === undefined) return '아직 데이터가 없습니다.';
  return JSON.stringify(value, null, 2);
}

export function ResultPanel({ office }: ResultPanelProps) {
  const { state, actions } = office;

  const agentEntries = Object.entries(state.agentRuntime);
  const total = state.agents.filter((a) => a.enabled).length;
  const doneCount = agentEntries.filter(([, r]) => r.status === 'completed').length;
  const failedCount = agentEntries.filter(([, r]) => r.status === 'failed').length;
  const runningCount = agentEntries.filter(([, r]) => r.status === 'running').length;
  const progress = total > 0 ? Math.round((doneCount / total) * 100) : 0;

  const handleCopy = async (): Promise<void> => {
    const text = state.finalDraft.trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      textarea.remove();
    }
  };

  return (
    <div className="flex flex-col gap-12">
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between text-2xs text-text-muted">
          <span>
            실행 ID: {state.activeWorkflowRunId ?? '없음'} · 상태: {state.workflowStatus}
          </span>
          <span>
            완료 {doneCount} · 실행 중 {runningCount} · 실패 {failedCount}
          </span>
        </div>
        <div className="w-full h-8 bg-bg-dark border-2 border-border">
          <div className="h-full bg-accent" style={{ width: `${progress}%` }} />
        </div>
        {state.revisionCount > 0 && (
          <p className="text-2xs text-warning">재작성 {state.revisionCount}회 발생</p>
        )}
      </div>

      <div className="flex flex-col gap-4 max-h-[160px] overflow-y-auto">
        <label className="text-2xs text-text">에이전트별 입력 · 출력</label>
        {state.agents.map((agent) => {
          const runtime = state.agentRuntime[agent.id];
          if (!runtime) return null;
          return (
            <details key={agent.id} className="pixel-panel bg-bg-dark p-6">
              <summary className="text-2xs text-text cursor-pointer">
                {agent.name} · {runtime.status}
                {runtime.lastDurationMs ? ` · ${runtime.lastDurationMs}ms` : ''}
              </summary>
              {runtime.lastError && (
                <p className="text-2xs text-danger mt-4">{runtime.lastError}</p>
              )}
              <pre className="text-2xs text-text whitespace-pre-wrap mt-4">
                INPUT: {formatJson(runtime.lastInput)}
              </pre>
              <pre className="text-2xs text-text whitespace-pre-wrap mt-4">
                OUTPUT: {formatJson(runtime.lastOutput)}
              </pre>
            </details>
          );
        })}
      </div>

      {state.reviewResult && (
        <div className="pixel-panel bg-bg-dark p-8 flex flex-col gap-4">
          <span className="inline-flex text-2xs text-text px-6 py-2 bg-bg border-2 border-border">
            검토 결과
          </span>
          <pre className="text-2xs text-text whitespace-pre-wrap">
            {formatJson(state.reviewResult)}
          </pre>
        </div>
      )}

      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-8">
          <label className="text-2xs text-text">최종 답변 초안 (수정 가능)</label>
          <div className="flex gap-4">
            <Button variant="ghost" size="sm" onClick={() => actions.resetRun()}>
              새 민원 처리
            </Button>
            <Button variant="accent" size="sm" onClick={() => void handleCopy()}>
              최종 초안 복사
            </Button>
          </div>
        </div>
        <p className="text-2xs text-text-muted">
          ※ 생성된 최종 답변 초안을 클립보드에 저장합니다. 발송 전 최종 검토는 필수입니다.
        </p>
        <textarea
          className="pixel-panel bg-bg p-8 w-full text-xs text-text"
          rows={10}
          value={state.finalDraft}
          onChange={(e) => actions.setFinalDraft(e.target.value)}
        />
        <p className="text-2xs text-text-muted">
          본 결과는 초안입니다. 법령 원문, 담당 부서 판단, 사실관계, 개인정보 포함 여부를 최종
          확인한 뒤 사용해 주세요.
        </p>
      </div>
    </div>
  );
}
