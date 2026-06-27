import { Button } from '../components/ui/Button.js';
import { Checkbox } from '../components/ui/Checkbox.js';
import { MODEL_PRESETS } from './constants.js';
import type { UseComplaintOffice } from './useComplaintOffice.js';

interface AgentConfigPanelProps {
  office: UseComplaintOffice;
}

export function AgentConfigPanel({ office }: AgentConfigPanelProps) {
  const { state, actions } = office;
  const running = state.workflowStatus === 'running';

  return (
    <div className="flex flex-col gap-8 max-h-[420px] overflow-y-auto">
      {state.agents.map((agent) => {
        const runtime = state.agentRuntime[agent.id];
        return (
          <div key={agent.id} className="pixel-panel bg-bg-dark p-8 flex flex-col gap-6">
            <div className="flex items-center justify-between gap-8">
              <div>
                <div className="text-xs text-text">{agent.name}</div>
                <div className="text-2xs text-text-muted">{agent.description}</div>
              </div>
              {runtime && <span className="text-2xs text-text-muted">{runtime.status}</span>}
            </div>

            {!agent.isLocal && (
              <>
                <div className="flex flex-col gap-4">
                  <label className="text-2xs text-text">모델</label>
                  <select
                    className="pixel-panel bg-bg p-4 w-full text-text"
                    disabled={running}
                    value={agent.model}
                    onChange={(e) => actions.updateAgent(agent.id, { model: e.target.value })}
                  >
                    {MODEL_PRESETS.map((id) => (
                      <option key={id} value={id}>
                        {id}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <label className="text-2xs text-text">시스템 프롬프트</label>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={running}
                      onClick={() => actions.resetAgentPrompt(agent.id)}
                    >
                      기본값 복원
                    </Button>
                  </div>
                  <textarea
                    className="pixel-panel bg-bg p-4 w-full text-2xs text-text"
                    rows={4}
                    disabled={running}
                    value={agent.systemPrompt}
                    onChange={(e) =>
                      actions.updateAgent(agent.id, { systemPrompt: e.target.value })
                    }
                  />
                </div>

                <div className="grid grid-cols-2 gap-8">
                  <div className="flex flex-col gap-4">
                    <label className="text-2xs text-text">temperature</label>
                    <input
                      type="number"
                      min={0}
                      max={2}
                      step={0.1}
                      className="pixel-panel bg-bg p-4 w-full text-text"
                      disabled={running}
                      value={agent.temperature}
                      onChange={(e) =>
                        actions.updateAgent(agent.id, { temperature: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="flex flex-col gap-4">
                    <label className="text-2xs text-text">max tokens</label>
                    <input
                      type="number"
                      min={100}
                      max={8000}
                      step={100}
                      className="pixel-panel bg-bg p-4 w-full text-text"
                      disabled={running}
                      value={agent.maxTokens}
                      onChange={(e) =>
                        actions.updateAgent(agent.id, { maxTokens: Number(e.target.value) })
                      }
                    />
                  </div>
                </div>
              </>
            )}

            <Checkbox
              label="에이전트 사용"
              checked={agent.enabled}
              onChange={() => actions.updateAgent(agent.id, { enabled: !agent.enabled })}
            />
          </div>
        );
      })}
    </div>
  );
}
