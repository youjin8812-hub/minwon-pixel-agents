import { AgentConfigPanel } from './AgentConfigPanel.js';
import { ApiKeyPanel } from './ApiKeyPanel.js';
import { ComplaintAgentCards } from './ComplaintAgentCards.js';
import { ComplaintList } from './ComplaintList.js';
import { ComplaintLogTable } from './ComplaintLogTable.js';
import { ComplaintOfficeView } from './ComplaintOfficeView.js';
import { ComplaintUpload } from './ComplaintUpload.js';
import { ResultPanel } from './ResultPanel.js';
import type { UseComplaintOffice } from './useComplaintOffice.js';
import { WorkflowPanel } from './WorkflowPanel.js';

interface ComplaintDashboardProps {
  office: UseComplaintOffice;
}

export function ComplaintDashboard({ office }: ComplaintDashboardProps) {
  return (
    <div
      className="complaint-theme w-full h-full flex bg-bg overflow-hidden p-12 gap-12"
      data-testid="complaint-dashboard"
    >
      <aside className="basis-[30%] w-[30%] shrink-0 h-full overflow-y-auto flex flex-col gap-12">
        <div className="pixel-panel p-12 flex flex-col gap-6">
          <h1 className="text-accent-bright text-lg whitespace-nowrap">
            픽셀 에이전트 민원 처리실
          </h1>
          <p className="text-xs text-text leading-snug">
            본 서비스는 Multi-Agent 파이프라인(분류 ➡️ 검색 ➡️ 작성 ➡️ 검수)을 시각화하여 근거
            기반의 민원 답변 초안을 생성하는 도구입니다. 왼쪽에서 민원을 선택한 후 실행해 주세요.
          </p>
        </div>

        <details className="pixel-panel p-10" open>
          <summary className="text-2xs text-text cursor-pointer">OpenRouter API 환경설정</summary>
          <div className="mt-8">
            <ApiKeyPanel office={office} />
          </div>
        </details>

        <div className="pixel-panel p-10 flex flex-col gap-6">
          <label className="text-2xs text-text">민원 입력</label>
          <ComplaintUpload office={office} />
        </div>

        <div className="pixel-panel p-10 flex-1 flex flex-col gap-6 min-h-0">
          <label className="text-2xs text-text">민원 목록</label>
          <ComplaintList office={office} />
        </div>
      </aside>

      <main className="flex-1 h-full overflow-y-auto flex flex-col gap-12">
        <div className="pixel-panel p-12 flex flex-col gap-6">
          <label className="text-2xs text-text">Pixel Agents Office</label>
          <ComplaintOfficeView office={office} />
          <ComplaintAgentCards office={office} />
        </div>

        <div className="pixel-panel p-12 flex flex-col gap-6">
          <label className="text-2xs text-text">Multi-Agent 파이프라인</label>
          <WorkflowPanel office={office} />
        </div>

        <div className="pixel-panel p-12 flex flex-col gap-4">
          <label className="text-2xs text-text">실시간 진행 로그</label>
          <ComplaintLogTable office={office} />
        </div>

        <div className="pixel-panel p-12 flex flex-col gap-6">
          <label className="text-2xs text-text">실행 결과</label>
          <ResultPanel office={office} />
        </div>

        <details className="pixel-panel p-10">
          <summary className="text-2xs text-text cursor-pointer">에이전트 세부 설정</summary>
          <div className="mt-8">
            <AgentConfigPanel office={office} />
          </div>
        </details>
      </main>
    </div>
  );
}
