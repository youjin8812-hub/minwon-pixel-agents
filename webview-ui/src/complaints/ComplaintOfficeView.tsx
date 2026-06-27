import { useRef } from 'react';

import { OfficeCanvas } from '../office/components/OfficeCanvas.js';
import { EditorState } from '../office/editor/editorState.js';
import { ComplaintOverlay } from './ComplaintOverlay.js';
import { COMPLAINT_OFFICE_COLS, COMPLAINT_OFFICE_ROWS } from './officeLayout.js';
import type { UseComplaintOffice } from './useComplaintOffice.js';

const ZOOM = 2;
const VIEW_WIDTH = COMPLAINT_OFFICE_COLS * 16 * ZOOM;
const VIEW_HEIGHT = COMPLAINT_OFFICE_ROWS * 16 * ZOOM;

const noop = (): void => {};
const noopTile = noop as (col: number, row: number) => void;
const noopDrag = noop as (uid: string, col: number, row: number) => void;

// This embed is never in edit mode. None of EditorState's fields are read by
// OfficeCanvas along the isEditMode=false branches it takes here.
const inertEditorState = new EditorState();

interface ComplaintOfficeViewProps {
  office: UseComplaintOffice;
}

/** Live, always-running canvas embed. Screenshot_v1.1.jpg (wired in via the
 * .complaint-office-frame CSS background, see index.css) is purely a backdrop
 * for the brief gap before sprites finish loading — OfficeCanvas itself is
 * never gated behind asset readiness, so resident characters animate as soon
 * as the engine has frames to draw, matching the off-canvas status cards. */
export function ComplaintOfficeView({ office }: ComplaintOfficeViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const panRef = useRef({ x: 0, y: 0 });

  return (
    <div
      ref={containerRef}
      className="complaint-office-frame"
      style={{ width: VIEW_WIDTH, height: VIEW_HEIGHT }}
      data-testid="complaint-office-view"
    >
      <OfficeCanvas
        officeState={office.officeState}
        onClick={noop}
        isEditMode={false}
        editorState={inertEditorState}
        onEditorTileAction={noopTile}
        onEditorEraseAction={noopTile}
        onEditorSelectionChange={noop}
        onDeleteSelected={noop}
        onRotateSelected={noop}
        onDragMove={noopDrag}
        editorTick={0}
        zoom={ZOOM}
        onZoomChange={noop}
        panRef={panRef}
      />
      <ComplaintOverlay
        officeState={office.officeState}
        characterIds={office.complaintCharacterIds}
        labels={office.characterLabels}
        containerRef={containerRef}
        zoom={ZOOM}
        panRef={panRef}
      />
    </div>
  );
}
