import { useState } from 'react';

import { Button } from '../components/ui/Button.js';
import { MAX_CONCURRENCY_LIMIT } from './constants.js';
import { parallelPreset, sequentialPreset } from './presets.js';
import type { WorkflowDefinition } from './types.js';
import type { UseComplaintOffice } from './useComplaintOffice.js';

interface WorkflowPanelProps {
  office: UseComplaintOffice;
}

const PRESETS: WorkflowDefinition[] = [sequentialPreset, parallelPreset];

export function WorkflowPanel({ office }: WorkflowPanelProps) {
  const { state, actions } = office;
  const [validationMessage, setValidationMessage] = useState<string | null>(null);
  const running = state.workflowStatus === 'running';
  const selectedPreset = PRESETS.find((p) => p.id === state.selectedWorkflowId) ?? sequentialPreset;
  const canRun = !running && state.selectedComplaintIndex !== null;

  return (
    <div className="flex flex-col gap-12">
      <div className="flex flex-col gap-4">
        <label className="text-2xs text-text">워크플로 프리셋</label>
        {PRESETS.map((preset) => (
          <label
            key={preset.id}
            className="flex items-center gap-6 text-xs text-text cursor-pointer"
          >
            <input
              type="radio"
              name="workflow-preset"
              disabled={running}
              checked={state.selectedWorkflowId === preset.id}
              onChange={() => actions.setWorkflow(preset.id)}
            />
            {preset.name}
          </label>
        ))}
      </div>

      <div className="flex flex-col gap-4">
        <label className="text-2xs text-text">노드 구성</label>
        <ul className="text-2xs text-text-muted pl-12 list-disc">
          {selectedPreset.nodes.map((node) => (
            <li key={node.id}>
              {node.id} ({node.agentId})
              {node.dependsOn.length > 0 ? ` ← ${node.dependsOn.join(', ')}` : ' (선행 노드 없음)'}
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-col gap-4">
        <label className="text-2xs text-text">최대 동시 실행 수</label>
        <input
          type="number"
          min={1}
          max={MAX_CONCURRENCY_LIMIT}
          className="pixel-panel bg-bg p-4 w-full text-text"
          disabled={running}
          value={state.maxConcurrency}
          onChange={(e) => actions.setMaxConcurrency(Number(e.target.value))}
        />
      </div>

      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-4">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              const result = actions.validateWorkflow(state.selectedWorkflowId);
              setValidationMessage(result.valid ? '유효성 검사 통과' : result.errors.join('; '));
            }}
          >
            유효성 검사
          </Button>
          {!running ? (
            <Button
              variant="accent"
              size="sm"
              disabled={!canRun}
              onClick={() => void actions.runWorkflow()}
            >
              선택 민원 실행 (에이전트 가동)
            </Button>
          ) : (
            <Button variant="default" size="sm" onClick={() => actions.stopWorkflow()}>
              전체 중지
            </Button>
          )}
        </div>
        <p className="text-2xs text-text-muted">
          ※ 선택한 민원의 분석 및 초안 작성을 시작합니다. (OpenRouter API 호출)
        </p>
      </div>
      {validationMessage && <p className="text-2xs text-text-muted">{validationMessage}</p>}
      {state.errorMessage && <p className="text-2xs text-danger">{state.errorMessage}</p>}
    </div>
  );
}
