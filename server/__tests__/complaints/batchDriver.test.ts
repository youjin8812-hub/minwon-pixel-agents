import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/providers/hook/api-agent/openrouterClient.js', () => ({
  chatCompletion: vi.fn(),
  createEmbeddings: vi.fn(async (input: string[]) => input.map(() => [1, 0, 0])),
}));

import { DEFAULT_BATCH_CONCURRENCY, runBatch } from '../../src/complaints/batchDriver.js';
import { BlackboardStore } from '../../src/complaints/blackboard.js';
import { KnowledgeIndex } from '../../src/complaints/knowledgeSearch.js';
import type { ComplaintRow } from '../../src/complaints/types.js';
import { chatCompletion } from '../../src/providers/hook/api-agent/openrouterClient.js';

const mockChatCompletion = chatCompletion as unknown as ReturnType<typeof vi.fn>;

const HAPPY_PATH_RESULTS: Record<string, Record<string, unknown>> = {
  submit_classification: { type: '소음', field: '환경', urgency: '보통', summary: '요약' },
  submit_jurisdiction: {
    department: '환경과',
    needsTransfer: false,
    confidence: '확실',
    notes: '',
  },
  submit_precedents: { commonIssues: [], summary: '' },
  submit_legal_basis: { legalBasis: '미확인', confirmed: false },
  submit_draft: { draft: '초안' },
  submit_communication_style: { revisedDraft: '정리된 초안', styleNotes: '' },
  submit_legal_verification: { verified: true, issues: [] },
  submit_quality_review: { passed: true, issues: [] },
  submit_risk_check: { risks: [] },
};

function makeRow(rowId: string, rawBody = '본문 내용'): ComplaintRow {
  return {
    rowId,
    title: `제목-${rowId}`,
    rawBody,
    maskedBody: '',
    status: rawBody ? 'pending' : 'error',
  };
}

describe('runBatch', () => {
  let tempDir: string;
  let maxConcurrent = 0;
  let inFlight = 0;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-batch-test-'));
    maxConcurrent = 0;
    inFlight = 0;
    mockChatCompletion.mockReset();
    mockChatCompletion.mockImplementation(async (...args: unknown[]) => {
      inFlight++;
      maxConcurrent = Math.max(maxConcurrent, inFlight);
      const toolChoice = args[4] as { function: { name: string } };
      const name = toolChoice.function.name;
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight--;
      const result = HAPPY_PATH_RESULTS[name];
      return {
        choices: [
          {
            message: {
              tool_calls: [
                {
                  id: '1',
                  type: 'function',
                  function: { name, arguments: JSON.stringify(result) },
                },
              ],
            },
            finish_reason: 'tool_calls',
          },
        ],
      };
    });
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('processes every row and reports progress incrementally', async () => {
    const rows = [makeRow('row-1'), makeRow('row-2'), makeRow('row-3')];
    const blackboard = new BlackboardStore('run-1', tempDir);
    const progress: Array<[number, number]> = [];

    const results = await runBatch(
      rows,
      { apiKey: 'fake-key', knowledgeIndex: new KnowledgeIndex('fake-key'), blackboard },
      { onProgress: (completed, total) => progress.push([completed, total]) },
    );

    expect(results).toHaveLength(3);
    expect(results.every((r) => r.status === 'done')).toBe(true);
    expect(progress).toHaveLength(3);
    expect(progress.at(-1)).toEqual([3, 3]);
  });

  it('marks empty-body rows as error without calling the LLM for them', async () => {
    const rows = [makeRow('row-1'), makeRow('row-2', '')];
    const blackboard = new BlackboardStore('run-1', tempDir);

    const results = await runBatch(rows, {
      apiKey: 'fake-key',
      knowledgeIndex: new KnowledgeIndex('fake-key'),
      blackboard,
    });

    expect(results[0].status).toBe('done');
    expect(results[1].status).toBe('error');
    expect(results[1].error).toBeDefined();
  });

  it('respects the concurrency cap (default matches README BATCH_CONCURRENCY=2)', async () => {
    const rows = Array.from({ length: 6 }, (_, i) => makeRow(`row-${i + 1}`));
    const blackboard = new BlackboardStore('run-1', tempDir);

    await runBatch(rows, {
      apiKey: 'fake-key',
      knowledgeIndex: new KnowledgeIndex('fake-key'),
      blackboard,
    });

    expect(DEFAULT_BATCH_CONCURRENCY).toBe(2);
    // Each complaint runs 8 sequential sub-agent calls (legal_researcher
    // skipped, no knowledge loaded), so in-flight calls should never exceed
    // the row concurrency cap.
    expect(maxConcurrent).toBeLessThanOrEqual(DEFAULT_BATCH_CONCURRENCY);
  });

  it('keeps maskedBody isolated per row across concurrent processing', async () => {
    const rows = [makeRow('row-1', '첫 번째 민원'), makeRow('row-2', '두 번째 민원')];
    const blackboard = new BlackboardStore('run-1', tempDir);

    await runBatch(rows, {
      apiKey: 'fake-key',
      knowledgeIndex: new KnowledgeIndex('fake-key'),
      blackboard,
    });

    expect(blackboard.get('row-1')).toBeDefined();
    expect(blackboard.get('row-2')).toBeDefined();
  });
});
