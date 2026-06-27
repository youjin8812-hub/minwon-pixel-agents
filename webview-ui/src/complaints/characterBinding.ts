// The ONLY module that touches OfficeState for the complaint feature. Owns a
// dedicated OfficeState and a stable role -> character mapping for the four
// resident complaint agents rendered in the mini office.

import { OfficeState } from '../office/engine/officeState.js';
import { addReadingToolNames } from '../office/toolUtils.js';
import { CharacterState, TILE_SIZE } from '../office/types.js';
import {
  COMPLAINT_AGENT_ID_BASE,
  COMPLAINT_READING_ROLE_NAMES,
  COMPLAINT_VISIBLE_ROLE_IDS,
  type ComplaintVisibleRoleId,
} from './constants.js';
import {
  COMPLAINT_SEAT_UIDS,
  type ComplaintSeatUid,
  createComplaintOfficeLayout,
} from './officeLayout.js';
import type { WorkflowEvent } from './types.js';
import type { WorkflowEventBus } from './workflowEngine.js';

addReadingToolNames(COMPLAINT_READING_ROLE_NAMES);

const IDLE_LABEL = '대기 중';
const NODE_QUEUED_LABEL = '작업 대기 중';

const RESIDENT_AGENT_SEATS: ReadonlyArray<{
  roleId: ComplaintVisibleRoleId;
  seatId: ComplaintSeatUid;
}> = [
  { roleId: 'classifier', seatId: COMPLAINT_SEAT_UIDS[0] },
  { roleId: 'retriever', seatId: COMPLAINT_SEAT_UIDS[1] },
  { roleId: 'drafter', seatId: COMPLAINT_SEAT_UIDS[2] },
  { roleId: 'reviewer', seatId: COMPLAINT_SEAT_UIDS[3] },
];

const NODE_RUNNING_LABEL: Record<string, string> = {
  intake: '민원 접수 중',
  classifier: '민원 분류 중',
  retriever: '근거 검색 중',
  lawRetriever: '법령 근거 검색 중',
  historyRetriever: '과거 사례 검색 중',
  drafter: '답변 초안 작성 중',
  reviewer: '답변 검수 중',
  wrapup: '결과 취합 중',
};

const NODE_STAGE_INDEX: Record<string, number> = {
  intake: 1,
  classifier: 1,
  retriever: 2,
  lawRetriever: 2,
  historyRetriever: 2,
  drafter: 3,
  reviewer: 4,
  wrapup: 4,
};

function visibleRoleForAgent(agentId: string): ComplaintVisibleRoleId | null {
  switch (agentId) {
    case 'classifier':
    case 'retriever':
    case 'drafter':
    case 'reviewer':
      return agentId;
    case 'lawRetriever':
    case 'historyRetriever':
      return 'retriever';
    default:
      return null;
  }
}

function visibleRoleForNode(nodeId: string): ComplaintVisibleRoleId | null {
  return visibleRoleForAgent(nodeId);
}

function runningLabel(nodeId: string, agentId: string): string {
  const base = NODE_RUNNING_LABEL[nodeId] ?? `${agentId} 작업 중`;
  const stage = NODE_STAGE_INDEX[nodeId];
  return stage ? `${stage}단계 · ${base}` : base;
}

function handoffLabel(fromNodeId: string, toNodeId: string): string {
  const fromStage = NODE_STAGE_INDEX[fromNodeId];
  const toStage = NODE_STAGE_INDEX[toNodeId];
  return fromStage && toStage ? `${fromStage}단계 → ${toStage}단계 전달` : '업무 전달 중';
}

let nextCharacterId = COMPLAINT_AGENT_ID_BASE;

function allocateCharacterId(officeState: OfficeState): number {
  let id = nextCharacterId;
  nextCharacterId += 1;
  while (officeState.characters.has(id)) {
    id = nextCharacterId;
    nextCharacterId += 1;
  }
  return id;
}

export interface ComplaintCharacterLabel {
  label: string;
  isError: boolean;
}

export class ComplaintCharacterBinding {
  private readonly officeState = new OfficeState(createComplaintOfficeLayout());
  private readonly roleToCharacterId = new Map<ComplaintVisibleRoleId, number>();
  private readonly labels = new Map<number, ComplaintCharacterLabel>();
  private unsubscribe: (() => void) | null = null;
  private readonly onLabelsChanged: () => void;

  constructor(onLabelsChanged: () => void) {
    this.onLabelsChanged = onLabelsChanged;
    this.ensureResidentCharacters();
    this.syncResidentCharactersToSeats();
  }

  getOfficeState(): OfficeState {
    return this.officeState;
  }

  getCharacterIds(): number[] {
    return COMPLAINT_VISIBLE_ROLE_IDS.map((roleId) => this.roleToCharacterId.get(roleId)).filter(
      (id): id is number => id !== undefined,
    );
  }

  getLabels(): Map<number, ComplaintCharacterLabel> {
    return this.labels;
  }

  refreshLayout(): void {
    this.officeState.rebuildFromLayout(createComplaintOfficeLayout());
    this.ensureResidentCharacters();
    this.syncResidentCharactersToSeats();
    this.onLabelsChanged();
  }

  attach(bus: WorkflowEventBus, roleIds: string[]): void {
    void roleIds;
    this.ensureResidentCharacters();
    this.resetResidentState();
    this.unsubscribe?.();
    this.unsubscribe = bus.subscribe((event) => this.handleEvent(event));
    this.onLabelsChanged();
  }

  detach(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.resetResidentState();
    this.onLabelsChanged();
  }

  private ensureResidentCharacters(): void {
    for (const { roleId, seatId } of RESIDENT_AGENT_SEATS) {
      const existingCharacterId = this.roleToCharacterId.get(roleId);
      if (
        existingCharacterId !== undefined &&
        this.officeState.characters.has(existingCharacterId)
      ) {
        this.labels.set(
          existingCharacterId,
          this.labels.get(existingCharacterId) ?? { label: IDLE_LABEL, isError: false },
        );
        continue;
      }

      const characterId = existingCharacterId ?? allocateCharacterId(this.officeState);
      this.officeState.addAgent(characterId, undefined, undefined, seatId, true);
      this.roleToCharacterId.set(roleId, characterId);
      this.labels.set(characterId, { label: IDLE_LABEL, isError: false });
    }
    this.syncResidentCharactersToSeats();
  }

  private syncResidentCharactersToSeats(): void {
    if (this.officeState.seats.size === 0) return;

    for (const seat of this.officeState.seats.values()) {
      seat.assigned = false;
    }

    for (const { roleId, seatId } of RESIDENT_AGENT_SEATS) {
      const characterId = this.roleToCharacterId.get(roleId);
      if (characterId === undefined) continue;

      const character = this.officeState.characters.get(characterId);
      const seat = this.officeState.seats.get(seatId);
      if (!character || !seat) continue;

      seat.assigned = true;
      character.seatId = seatId;
      character.tileCol = seat.seatCol;
      character.tileRow = seat.seatRow;
      character.x = seat.seatCol * TILE_SIZE + TILE_SIZE / 2;
      character.y = seat.seatRow * TILE_SIZE + TILE_SIZE / 2;
      character.dir = seat.facingDir;
      character.path = [];
      character.moveProgress = 0;
      character.state = CharacterState.IDLE;
      character.frame = 0;
      character.frameTimer = 0;
      character.currentTool = null;
      character.isActive = false;
      character.seatTimer = 0;
      character.wanderTimer = Number.POSITIVE_INFINITY;
      character.wanderCount = 0;
      character.bubbleType = null;
      character.bubbleTimer = 0;
    }
  }

  private resetResidentState(): void {
    this.syncResidentCharactersToSeats();
    for (const characterId of this.roleToCharacterId.values()) {
      this.officeState.setAgentActive(characterId, false);
      this.officeState.setAgentTool(characterId, null);
      this.officeState.dismissBubble(characterId);
      const character = this.officeState.characters.get(characterId);
      if (character) {
        character.state = CharacterState.IDLE;
        character.path = [];
        character.moveProgress = 0;
        character.wanderTimer = Number.POSITIVE_INFINITY;
      }
      this.labels.set(characterId, { label: IDLE_LABEL, isError: false });
    }
  }

  private setLabel(characterId: number, label: string, isError = false): void {
    this.labels.set(characterId, { label, isError });
    this.onLabelsChanged();
  }

  private characterIdForAgent(agentId: string): number | undefined {
    const roleId = visibleRoleForAgent(agentId);
    return roleId ? this.roleToCharacterId.get(roleId) : undefined;
  }

  private characterIdForNode(nodeId: string): number | undefined {
    const roleId = visibleRoleForNode(nodeId);
    return roleId ? this.roleToCharacterId.get(roleId) : undefined;
  }

  private handleEvent(event: WorkflowEvent): void {
    switch (event.type) {
      case 'agent-queued': {
        const id = this.characterIdForAgent(event.agentId);
        if (id === undefined) return;
        this.officeState.setAgentActive(id, false);
        this.setLabel(id, NODE_QUEUED_LABEL);
        break;
      }
      case 'agent-walking': {
        const id = this.characterIdForAgent(event.agentId);
        if (id === undefined) return;
        this.officeState.sendToSeat(id);
        this.setLabel(id, '자리로 이동 중');
        break;
      }
      case 'agent-started': {
        const id = this.characterIdForAgent(event.agentId);
        if (id === undefined) return;
        this.officeState.dismissBubble(id);
        this.officeState.setAgentActive(id, true);
        this.officeState.setAgentTool(id, event.agentId);
        this.setLabel(id, runningLabel(event.nodeId, event.agentId));
        break;
      }
      case 'agent-completed': {
        const id = this.characterIdForAgent(event.agentId);
        if (id === undefined) return;
        this.officeState.setAgentActive(id, false);
        this.officeState.setAgentTool(id, null);
        this.officeState.showWaitingBubble(id, false);
        this.setLabel(id, '처리 완료');
        break;
      }
      case 'agent-failed': {
        const id = this.characterIdForAgent(event.agentId);
        if (id === undefined) return;
        this.officeState.setAgentActive(id, false);
        this.officeState.setAgentTool(id, null);
        this.officeState.dismissBubble(id);
        this.setLabel(id, '오류 발생', true);
        break;
      }
      case 'handoff': {
        const text = handoffLabel(event.fromNodeId, event.toNodeId);
        const fromId = this.characterIdForNode(event.fromNodeId);
        const toId = this.characterIdForNode(event.toNodeId);
        if (fromId !== undefined) this.setLabel(fromId, text);
        if (toId !== undefined) this.setLabel(toId, text);
        break;
      }
      case 'revision-requested': {
        const id = this.characterIdForNode(event.toNodeId);
        if (id === undefined) return;
        this.setLabel(id, '수정 요청');
        break;
      }
      case 'workflow-completed':
      case 'workflow-cancelled':
      case 'workflow-failed':
        this.resetResidentState();
        this.onLabelsChanged();
        break;
      default:
        break;
    }
  }
}
