import { useEffect, useRef } from 'react';

import type { TimelineEntry, WorkflowEvent } from './types.js';
import type { UseComplaintOffice } from './useComplaintOffice.js';

interface LogRow {
  type: string;
  agentId: string;
  tool: string;
  status: string;
  label: string;
}

function nodeIdToAgentId(nodeId: string): string {
  return nodeId === 'intake' || nodeId === 'wrapup' ? 'supervisor' : nodeId;
}

function describeEvent(event: WorkflowEvent): LogRow {
  switch (event.type) {
    case 'workflow-started':
      return { type: event.type, agentId: '-', tool: '-', status: '시작', label: '워크플로 시작' };
    case 'agent-queued':
      return {
        type: event.type,
        agentId: event.agentId,
        tool: event.nodeId,
        status: '대기',
        label: `${event.nodeId} 대기열 등록`,
      };
    case 'agent-walking':
      return {
        type: event.type,
        agentId: event.agentId,
        tool: event.nodeId,
        status: '이동',
        label: `${event.nodeId} 자리로 이동`,
      };
    case 'agent-started':
      return {
        type: event.type,
        agentId: event.agentId,
        tool: event.nodeId,
        status: '실행 중',
        label: `${event.nodeId} 실행 시작`,
      };
    case 'agent-completed':
      return {
        type: event.type,
        agentId: event.agentId,
        tool: event.nodeId,
        status: '완료',
        label: `${event.nodeId} 완료 (${event.result.durationMs}ms)`,
      };
    case 'agent-failed':
      return {
        type: event.type,
        agentId: event.agentId,
        tool: event.nodeId,
        status: '오류',
        label: `${event.nodeId} 실패: ${event.error}`,
      };
    case 'handoff':
      return {
        type: event.type,
        agentId: nodeIdToAgentId(event.toNodeId),
        tool: `${event.fromNodeId}→${event.toNodeId}`,
        status: '핸드오프',
        label: `${event.fromNodeId} -> ${event.toNodeId} 핸드오프`,
      };
    case 'revision-requested':
      return {
        type: event.type,
        agentId: nodeIdToAgentId(event.toNodeId),
        tool: event.toNodeId,
        status: '재작성 요청',
        label: `${event.fromNodeId} 검수 의견으로 ${event.toNodeId} 재작성 요청`,
      };
    case 'workflow-completed':
      return { type: event.type, agentId: '-', tool: '-', status: '완료', label: '워크플로 완료' };
    case 'workflow-failed':
      return {
        type: event.type,
        agentId: '-',
        tool: '-',
        status: '실패',
        label: `워크플로 실패: ${event.error}`,
      };
    case 'workflow-cancelled':
      return {
        type: event.type,
        agentId: '-',
        tool: '-',
        status: '중지됨',
        label: '워크플로 중지됨',
      };
    default:
      return { type: 'unknown', agentId: '-', tool: '-', status: '-', label: '-' };
  }
}

function formatTime(at: number): string {
  const d = new Date(at);
  const pad = (n: number, len = 2) => String(n).padStart(len, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

interface ComplaintLogTableProps {
  office: UseComplaintOffice;
}

const COLUMNS = ['seq', 'time', 'type', 'agent_id', 'tool', 'status', 'label'];

/** Real-time, append-only execution log. Every WorkflowEvent already lands in
 * state.timeline (useComplaintOffice.ts), so this is purely a presentational
 * mapping — no new event wiring needed. */
export function ComplaintLogTable({ office }: ComplaintLogTableProps) {
  const { state } = office;
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [state.timeline.length]);

  return (
    <div
      ref={scrollRef}
      className="pixel-panel bg-bg-dark max-h-[180px] overflow-y-auto"
      data-testid="complaint-log-table"
    >
      <table className="w-full text-2xs border-collapse">
        <thead className="sticky top-0 bg-bg-dark">
          <tr>
            {COLUMNS.map((col) => (
              <th key={col} className="text-left px-4 py-2 text-text-muted border-b border-border">
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {state.timeline.map((entry: TimelineEntry, i: number) => {
            const row = describeEvent(entry.event);
            return (
              <tr key={i}>
                <td className="px-4 py-1">{i + 1}</td>
                <td className="px-4 py-1">{formatTime(entry.at)}</td>
                <td className="px-4 py-1">{row.type}</td>
                <td className="px-4 py-1">{row.agentId}</td>
                <td className="px-4 py-1">{row.tool}</td>
                <td className="px-4 py-1">{row.status}</td>
                <td className="px-4 py-1 truncate max-w-[220px]">{row.label}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
