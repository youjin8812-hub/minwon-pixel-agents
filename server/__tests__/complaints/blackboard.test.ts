import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { BlackboardStore, DEFAULT_MAX_ROUNDS } from '../../src/complaints/blackboard.js';

describe('BlackboardStore', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-blackboard-test-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('creates a board lazily and tracks per-field updates', () => {
    const store = new BlackboardStore('run-1', tempDir);
    store.update('complaint-1', { classification: { type: '소음' } });
    const board = store.get('complaint-1');
    expect(board?.classification).toEqual({ type: '소음' });
    expect(board?.round).toBe(0);
    expect(board?.agentLog).toEqual([]);
  });

  it('appends agent log entries without overwriting existing ones', () => {
    const store = new BlackboardStore('run-1', tempDir);
    store.appendLog('complaint-1', {
      role: 'classification',
      subAgent: 'classifier',
      summary: '소음 민원으로 분류',
      timestamp: 1,
    });
    store.appendLog('complaint-1', {
      role: 'classification',
      subAgent: 'jurisdiction',
      summary: '환경과 소관',
      timestamp: 2,
    });
    expect(store.get('complaint-1')?.agentLog).toHaveLength(2);
  });

  it('increments round and enforces the round cap', () => {
    const store = new BlackboardStore('run-1', tempDir);
    for (let i = 0; i < DEFAULT_MAX_ROUNDS; i++) {
      expect(store.hasReachedRoundCap('complaint-1')).toBe(false);
      store.incrementRound('complaint-1');
    }
    expect(store.hasReachedRoundCap('complaint-1')).toBe(true);
  });

  it('respects a custom round cap', () => {
    const store = new BlackboardStore('run-1', tempDir);
    store.incrementRound('complaint-1');
    expect(store.hasReachedRoundCap('complaint-1', 1)).toBe(true);
  });

  it('persists all boards to <baseDir>/<runId>/blackboard.json atomically', () => {
    const store = new BlackboardStore('run-2', tempDir);
    store.update('complaint-1', { draft: '초안 내용' });
    store.persist();

    const filePath = path.join(tempDir, 'run-2', 'blackboard.json');
    expect(fs.existsSync(filePath)).toBe(true);
    const saved = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    expect(saved).toHaveLength(1);
    expect(saved[0].complaintId).toBe('complaint-1');
    expect(saved[0].draft).toBe('초안 내용');
  });
});
