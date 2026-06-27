import type { OrchestratorDeps } from './orchestrator.js';
import { runComplaint } from './orchestrator.js';
import { applyMasking } from './piiMask.js';
import type { ComplaintRow, ComplaintRunResult } from './types.js';

/** README's BATCH_CONCURRENCY default. Also doubles as the visible-on-screen
 *  complaint-group count for Phase 5 (구현계획 §9-5 — no evidence yet to
 *  justify splitting "API concurrency" from "visible groups" into two
 *  separate knobs, so one setting drives both). */
export const DEFAULT_BATCH_CONCURRENCY = 2;

export interface BatchDriverOptions {
  concurrency?: number;
  onProgress?: (completed: number, total: number) => void;
  onRowStart?: (row: ComplaintRow) => void;
}

function errorResult(row: ComplaintRow): ComplaintRunResult {
  return {
    rowId: row.rowId,
    status: 'error',
    draftAnswer: '',
    reviewNotes: '',
    classification: '',
    jurisdiction: '',
    legalReview: '',
    qualityReview: '',
    roundCount: 0,
    processingMs: 0,
    error: row.error ?? '본문이 비어 있습니다',
  };
}

/**
 * Drives a parsed batch of complaint rows through runComplaint() with a
 * concurrency cap. `deps` (blackboard, knowledgeIndex, apiKey, ...) is
 * shared across the whole batch — the blackboard already namespaces state
 * per row via complaintId (row.rowId), and knowledgeIndex's embeddings are
 * loaded once and reused, not reloaded per row.
 */
export async function runBatch(
  rows: ComplaintRow[],
  deps: OrchestratorDeps,
  options: BatchDriverOptions = {},
): Promise<ComplaintRunResult[]> {
  const maskedRows = rows.map((row) => (row.status === 'error' ? row : applyMasking(row)));
  const results: ComplaintRunResult[] = new Array(maskedRows.length);
  const concurrency = Math.max(
    1,
    Math.min(options.concurrency ?? DEFAULT_BATCH_CONCURRENCY, maskedRows.length || 1),
  );
  let completed = 0;
  let nextIndex = 0;

  async function worker(): Promise<void> {
    for (;;) {
      const index = nextIndex++;
      if (index >= maskedRows.length) return;
      const row = maskedRows[index];

      if (row.status === 'error') {
        results[index] = errorResult(row);
      } else {
        options.onRowStart?.(row);
        results[index] = await runComplaint(row, deps);
      }

      completed++;
      options.onProgress?.(completed, maskedRows.length);
    }
  }

  const workers = Array.from({ length: concurrency }, () => worker());
  await Promise.all(workers);
  return results;
}
