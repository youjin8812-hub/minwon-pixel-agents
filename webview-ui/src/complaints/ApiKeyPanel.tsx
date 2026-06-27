import { useState } from 'react';

import { Button } from '../components/ui/Button.js';
import { MODEL_PRESETS } from './constants.js';
import type { UseComplaintOffice } from './useComplaintOffice.js';

interface ApiKeyPanelProps {
  office: UseComplaintOffice;
}

export function ApiKeyPanel({ office }: ApiKeyPanelProps) {
  const { state, actions } = office;
  const [showKey, setShowKey] = useState(false);

  const statusLabel = {
    disconnected: '연결 전',
    testing: '연결 테스트 중',
    connected: '연결됨',
    error: '연결 오류',
  }[state.connectionStatus];

  const statusColor = {
    disconnected: 'text-text-muted',
    testing: 'text-warning',
    connected: 'text-status-success',
    error: 'text-danger',
  }[state.connectionStatus];

  return (
    <div className="flex flex-col gap-12">
      <div className="pixel-panel bg-bg p-6 flex flex-col gap-3">
        <span className="text-xs text-text">OpenRouter API 모드</span>
        <p className="text-2xs text-text-muted">
          이 대시보드는 OpenRouter API 호출을 통해서만 민원 분석과 답변 초안 생성을 실행합니다.
        </p>
      </div>

      <div className="flex flex-col gap-4">
        <label className="text-xs text-text">OpenRouter API Key</label>
        <div className="flex gap-4">
          <input
            type={showKey ? 'text' : 'password'}
            autoComplete="off"
            className="pixel-panel bg-bg p-4 w-full text-text"
            placeholder="sk-or-v1-..."
            value={state.apiKey}
            onChange={(e) => actions.setApiKey(e.target.value)}
          />
          <Button variant="ghost" size="sm" onClick={() => setShowKey((v) => !v)}>
            {showKey ? '숨기기' : '표시'}
          </Button>
        </div>
        <p className="text-2xs text-text-muted">
          입력한 API Key는 현재 브라우저 메모리에서만 사용하며 영구 저장하지 않습니다.
        </p>
      </div>

      <div className="flex flex-col gap-4">
        <label className="text-xs text-text">OpenRouter 모델 선택</label>
        <select
          className="pixel-panel bg-bg p-4 w-full text-text"
          value={state.globalDefaultModel}
          onChange={(e) => actions.setGlobalModel(e.target.value)}
        >
          {MODEL_PRESETS.map((id) => (
            <option key={id} value={id}>
              {id}
            </option>
          ))}
        </select>
      </div>

      <div className="flex items-center gap-4">
        <Button variant="default" size="sm" onClick={() => void actions.testConnection()}>
          연결 테스트
        </Button>
        <span className={`text-xs ${statusColor}`}>{statusLabel}</span>
      </div>
      {state.connectionMessage && (
        <p className="text-2xs text-text-muted">{state.connectionMessage}</p>
      )}
    </div>
  );
}
