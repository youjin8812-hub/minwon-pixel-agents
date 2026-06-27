import * as XLSX from 'xlsx';

import type { Blackboard, ComplaintRow, ComplaintRunResult } from './types.js';

/** Fixed disclaimer appended to every draft answer per 구현계획 §13 — the
 *  result is never the final answer; a case officer must confirm it. */
const DRAFT_DISCLAIMER = '초안 — 담당자 최종 확인 필요';

function originalColumns(row: ComplaintRow): Record<string, unknown> {
  return {
    민원ID: row.rowId,
    민원신청번호: row.applicationNumber ?? '',
    제목: row.title,
    본문: row.rawBody,
    소관부서: row.department ?? '',
    접수일: row.receivedAt ?? '',
  };
}

function draftAnswerSheetRows(
  rows: ComplaintRow[],
  resultByRowId: Map<string, ComplaintRunResult>,
): Record<string, unknown>[] {
  return rows.map((row) => {
    const result = resultByRowId.get(row.rowId);
    return {
      ...originalColumns(row),
      처리상태: result?.status === 'done' ? '완료' : '오류',
      답변초안: result?.draftAnswer ? `${result.draftAnswer}\n\n[${DRAFT_DISCLAIMER}]` : '',
      검토필요사항: result?.reviewNotes ?? '',
      분류결과: result?.classification ?? '',
      소관판단: result?.jurisdiction ?? '',
      법률검수: result?.legalReview ?? '',
      품질검수: result?.qualityReview ?? '',
      에이전트라운드: result?.roundCount ?? 0,
      처리시간: result?.processingMs ?? 0,
      처리오류: result?.error ?? '',
    };
  });
}

function executionDetailSheetRows(
  rows: ComplaintRow[],
  resultByRowId: Map<string, ComplaintRunResult>,
  boardByComplaintId: Map<string, Blackboard>,
): Record<string, unknown>[] {
  return rows.map((row) => {
    const board = boardByComplaintId.get(row.rowId);
    const reachedRoundCap = (resultByRowId.get(row.rowId)?.reviewNotes ?? '').includes(
      '라운드 한도',
    );
    return {
      민원ID: row.rowId,
      라운드: board?.round ?? 0,
      에이전트방문횟수: board?.agentLog.length ?? 0,
      최종경고: reachedRoundCap ? '라운드 한도 도달 — 수동 검토 필요' : '',
      공유산출물_분류: JSON.stringify(board?.classification ?? {}),
      공유산출물_소관: JSON.stringify(board?.jurisdiction ?? {}),
      공유산출물_유사민원: JSON.stringify(board?.precedents ?? {}),
      공유산출물_법률근거: JSON.stringify(board?.legalBasis ?? {}),
      공유산출물_위험점검: JSON.stringify(board?.risk ?? {}),
    };
  });
}

function agentLogSheetRows(blackboards: Blackboard[]): Record<string, unknown>[] {
  return blackboards.flatMap((board) =>
    board.agentLog.map((entry) => ({
      민원ID: board.complaintId,
      역할: entry.role,
      세부에이전트: entry.subAgent,
      요약: entry.summary,
      재호출대상: entry.sendTo?.target ?? '',
      재호출이유: entry.sendTo?.reason ?? '',
      신뢰도: entry.confidence ?? '',
      시각: new Date(entry.timestamp).toISOString(),
    })),
  );
}

/** Builds the 3-sheet result workbook (답변초안/실행상세/에이전트로그) per
 *  the source spec's README. */
export function buildResultWorkbook(
  rows: ComplaintRow[],
  results: ComplaintRunResult[],
  blackboards: Blackboard[],
): XLSX.WorkBook {
  const resultByRowId = new Map(results.map((r) => [r.rowId, r]));
  const boardByComplaintId = new Map(blackboards.map((b) => [b.complaintId, b]));

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet(draftAnswerSheetRows(rows, resultByRowId)),
    '답변초안',
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet(executionDetailSheetRows(rows, resultByRowId, boardByComplaintId)),
    '실행상세',
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet(agentLogSheetRows(blackboards)),
    '에이전트로그',
  );
  return workbook;
}

export function workbookToXlsxBuffer(workbook: XLSX.WorkBook): Buffer {
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

/** CSV download includes only the core 답변초안 sheet, per README. */
export function buildDraftAnswerCsv(rows: ComplaintRow[], results: ComplaintRunResult[]): string {
  const resultByRowId = new Map(results.map((r) => [r.rowId, r]));
  const sheet = XLSX.utils.json_to_sheet(draftAnswerSheetRows(rows, resultByRowId));
  return XLSX.utils.sheet_to_csv(sheet);
}
