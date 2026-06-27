import { useEffect, useState } from 'react';

import { CHARACTER_SITTING_OFFSET_PX, TOOL_OVERLAY_VERTICAL_OFFSET } from '../constants.js';
import type { OfficeState } from '../office/engine/officeState.js';
import { CharacterState, TILE_SIZE } from '../office/types.js';
import type { ComplaintCharacterLabel } from './characterBinding.js';

interface ComplaintOverlayProps {
  officeState: OfficeState;
  characterIds: number[];
  labels: Map<number, ComplaintCharacterLabel>;
  containerRef: React.RefObject<HTMLDivElement | null>;
  zoom: number;
  panRef: React.RefObject<{ x: number; y: number }>;
}

/** Floating speech bubble for complaint-workflow characters — reads the same
 * label map ComplaintAgentCards renders off-canvas, so the on-canvas bubble
 * and the card text change at the exact same tick. Reuses the screen-
 * projection math from ToolOverlay but renders its own pill-shaped bubble
 * (ToolOverlay itself is wired to agentTools/ServerMessage state this
 * feature never touches). */
export function ComplaintOverlay({
  officeState,
  characterIds,
  labels,
  containerRef,
  zoom,
  panRef,
}: ComplaintOverlayProps) {
  const [, setTick] = useState(0);
  useEffect(() => {
    let rafId = 0;
    const tick = () => {
      setTick((n) => n + 1);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const el = containerRef.current;
  if (!el || characterIds.length === 0) return null;

  const rect = el.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const canvasW = Math.round(rect.width * dpr);
  const canvasH = Math.round(rect.height * dpr);
  const layout = officeState.getLayout();
  const mapW = layout.cols * TILE_SIZE * zoom;
  const mapH = layout.rows * TILE_SIZE * zoom;
  const deviceOffsetX = Math.floor((canvasW - mapW) / 2) + Math.round(panRef.current.x);
  const deviceOffsetY = Math.floor((canvasH - mapH) / 2) + Math.round(panRef.current.y);

  return (
    <>
      {characterIds.map((id) => {
        const ch = officeState.characters.get(id);
        if (!ch) return null;
        const info = labels.get(id);
        if (!info) return null;

        const sittingOffset = ch.state === CharacterState.TYPE ? CHARACTER_SITTING_OFFSET_PX : 0;
        const screenX = (deviceOffsetX + ch.x * zoom) / dpr;
        const screenY =
          (deviceOffsetY + (ch.y + sittingOffset - TOOL_OVERLAY_VERTICAL_OFFSET) * zoom) / dpr;

        return (
          <div
            key={id}
            className="absolute flex flex-col items-center -translate-x-1/2"
            style={{ left: screenX, top: screenY - 30, pointerEvents: 'none', zIndex: 41 }}
            data-testid="complaint-agent-overlay"
            data-agent-id={id}
          >
            <span className={`complaint-bubble ${info.isError ? 'complaint-bubble--error' : ''}`}>
              {info.label}
            </span>
          </div>
        );
      })}
    </>
  );
}
