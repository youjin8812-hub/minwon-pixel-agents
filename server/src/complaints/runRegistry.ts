import * as crypto from 'crypto';

import type {
  Blackboard,
  ColumnMapping,
  ComplaintRow,
  ComplaintRunResult,
  ParsedComplaintFile,
} from './types.js';

export interface ComplaintRun {
  runId: string;
  filename: string;
  rows: ComplaintRow[];
  detectedColumns: string[];
  mapping: ColumnMapping;
  sheetNames: string[];
  status: 'awaiting-confirmation' | 'processing' | 'done' | 'error';
  results?: ComplaintRunResult[];
  blackboards?: Blackboard[];
  error?: string;
}

/** In-memory only — runs do not survive a server restart (구현계획 §15
 *  오픈 이슈: no resume-after-crash). One process = one registry instance. */
const runs = new Map<string, ComplaintRun>();

export function createRun(parsed: ParsedComplaintFile, filename: string): ComplaintRun {
  const run: ComplaintRun = {
    runId: crypto.randomUUID(),
    filename,
    rows: parsed.rows,
    detectedColumns: parsed.detectedColumns,
    mapping: parsed.mapping,
    sheetNames: parsed.sheetNames,
    status: 'awaiting-confirmation',
  };
  runs.set(run.runId, run);
  return run;
}

export function getRun(runId: string): ComplaintRun | undefined {
  return runs.get(runId);
}

export function updateRun(runId: string, patch: Partial<ComplaintRun>): void {
  const run = runs.get(runId);
  if (run) Object.assign(run, patch);
}
