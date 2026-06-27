import type { UseComplaintOffice } from './useComplaintOffice.js';

interface ComplaintListProps {
  office: UseComplaintOffice;
}

export function ComplaintList({ office }: ComplaintListProps) {
  const { state, actions } = office;
  const running = state.workflowStatus === 'running';

  if (state.complaints.length === 0) {
    return <p className="text-2xs text-text-muted">민원 입력 탭에서 파일을 불러오세요.</p>;
  }

  const selected =
    state.selectedComplaintIndex !== null ? state.complaints[state.selectedComplaintIndex] : null;

  return (
    <div className="flex flex-col gap-8">
      <p className="text-2xs text-text-muted">{state.complaints.length.toLocaleString()}건</p>
      <div className="flex flex-col gap-4 max-h-[220px] overflow-y-auto">
        {state.complaints.map((complaint, index) => {
          const isSelected = index === state.selectedComplaintIndex;
          return (
            <button
              key={complaint.sourceIndex}
              disabled={running}
              onClick={() => actions.selectComplaint(index)}
              className={`text-left p-6 border-2 rounded-none ${
                isSelected ? 'border-accent bg-bg-dark' : 'border-border bg-bg'
              } ${running ? 'opacity-[var(--btn-disabled-opacity)] cursor-default' : 'cursor-pointer'}`}
            >
              <div className="text-2xs text-accent-bright">{complaint.id || `행 ${index + 1}`}</div>
              <div className="text-xs font-bold">{complaint.title || '제목 없음'}</div>
              <div className="text-2xs text-text-muted line-clamp-2">{complaint.content}</div>
            </button>
          );
        })}
      </div>

      {selected && (
        <div className="pixel-panel bg-bg-dark p-8 whitespace-pre-wrap text-xs max-h-[160px] overflow-y-auto">
          {selected.title ? `[제목] ${selected.title}\n\n` : ''}
          {selected.content}
        </div>
      )}
    </div>
  );
}
