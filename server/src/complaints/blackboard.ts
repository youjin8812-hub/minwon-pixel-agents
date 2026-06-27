import * as fs from 'fs';
import * as path from 'path';

import { COMPLAINTS_BASE_DIR } from './constants.js';
import type { AgentLogEntry, Blackboard } from './types.js';

/** Default cap on send_to round-trips (검수 -> 작성/검색) per complaint before
 *  forcing a manual-review exit. Mitigates unbounded send_to loops driving
 *  up LLM cost (구현계획 §8-F). Override per BlackboardStore instance. */
export const DEFAULT_MAX_ROUNDS = 3;

/** Per-run, per-complaint shared state. Memory is authoritative during a
 *  run; persist() is a best-effort durability snapshot, not a resumability
 *  guarantee (구현계획 §15 오픈 이슈 — no resume-after-crash logic yet). */
export class BlackboardStore {
  private readonly boards = new Map<string, Blackboard>();
  private readonly baseDir: string;

  constructor(
    private readonly runId: string,
    baseDir: string = COMPLAINTS_BASE_DIR,
  ) {
    this.baseDir = baseDir;
  }

  private filePath(): string {
    return path.join(this.baseDir, this.runId, 'blackboard.json');
  }

  create(complaintId: string): Blackboard {
    const board: Blackboard = { complaintId, round: 0, agentLog: [] };
    this.boards.set(complaintId, board);
    return board;
  }

  get(complaintId: string): Blackboard | undefined {
    return this.boards.get(complaintId);
  }

  private getOrCreate(complaintId: string): Blackboard {
    return this.boards.get(complaintId) ?? this.create(complaintId);
  }

  update(
    complaintId: string,
    patch: Partial<Omit<Blackboard, 'complaintId' | 'agentLog' | 'round'>>,
  ): Blackboard {
    const board = this.getOrCreate(complaintId);
    Object.assign(board, patch);
    return board;
  }

  appendLog(complaintId: string, entry: AgentLogEntry): Blackboard {
    const board = this.getOrCreate(complaintId);
    board.agentLog.push(entry);
    return board;
  }

  incrementRound(complaintId: string): number {
    const board = this.getOrCreate(complaintId);
    board.round += 1;
    return board.round;
  }

  hasReachedRoundCap(complaintId: string, maxRounds: number = DEFAULT_MAX_ROUNDS): boolean {
    return (this.boards.get(complaintId)?.round ?? 0) >= maxRounds;
  }

  all(): Blackboard[] {
    return [...this.boards.values()];
  }

  /** Atomic tmp+rename snapshot, same pattern as fileStateAdapter.ts. */
  persist(): void {
    const file = this.filePath();
    const dir = path.dirname(file);
    try {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      }
      const json = JSON.stringify(this.all(), null, 2);
      const tmp = `${file}.tmp`;
      fs.writeFileSync(tmp, json, 'utf-8');
      fs.renameSync(tmp, file);
    } catch (e) {
      console.error('[Pixel Agents] Failed to persist complaint blackboard:', e);
    }
  }
}
