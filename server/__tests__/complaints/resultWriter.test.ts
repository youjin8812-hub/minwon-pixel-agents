import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';

import {
  buildDraftAnswerCsv,
  buildResultWorkbook,
  workbookToXlsxBuffer,
} from '../../src/complaints/resultWriter.js';
import type { Blackboard, ComplaintRow, ComplaintRunResult } from '../../src/complaints/types.js';

const row: ComplaintRow = {
  rowId: 'row-1',
  applicationNumber: '1001',
  title: '소음 민원',
  rawBody: '밤마다 소음이 심합니다',
  maskedBody: '밤마다 소음이 심합니다',
  department: '환경과',
  receivedAt: '2026-01-01',
  status: 'done',
};

const result: ComplaintRunResult = {
  rowId: 'row-1',
  status: 'done',
  draftAnswer: '민원에 대한 답변 초안입니다',
  reviewNotes: '특이사항 없음',
  classification: '{"type":"소음"}',
  jurisdiction: '{"department":"환경과"}',
  legalReview: '{"verified":true}',
  qualityReview: '{"passed":true}',
  roundCount: 0,
  processingMs: 1234,
};

const board: Blackboard = {
  complaintId: 'row-1',
  round: 0,
  classification: { type: '소음' },
  agentLog: [
    {
      role: 'classification',
      subAgent: 'classifier',
      summary: '소음으로 분류',
      timestamp: 1700000000000,
    },
    {
      role: 'review',
      subAgent: 'legal_verifier',
      summary: '검증 완료',
      sendTo: { target: 'search', reason: '근거 보완' },
      timestamp: 1700000001000,
    },
  ],
};

describe('buildResultWorkbook', () => {
  it('produces exactly the 3 sheets in order: 답변초안, 실행상세, 에이전트로그', () => {
    const workbook = buildResultWorkbook([row], [result], [board]);
    expect(workbook.SheetNames).toEqual(['답변초안', '실행상세', '에이전트로그']);
  });

  it('답변초안 sheet keeps original columns, never the masked body, and appends the draft disclaimer', () => {
    const workbook = buildResultWorkbook([row], [result], [board]);
    const sheetRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      workbook.Sheets['답변초안'],
    );
    expect(sheetRows).toHaveLength(1);
    expect(sheetRows[0]['본문']).toBe('밤마다 소음이 심합니다');
    expect(sheetRows[0]['민원신청번호']).toBe('1001');
    expect(sheetRows[0]['처리상태']).toBe('완료');
    expect(String(sheetRows[0]['답변초안'])).toContain('민원에 대한 답변 초안입니다');
    expect(String(sheetRows[0]['답변초안'])).toContain('담당자 최종 확인 필요');
  });

  it('실행상세 sheet reports agent visit counts and a round-cap warning when applicable', () => {
    const cappedResult: ComplaintRunResult = {
      ...result,
      reviewNotes: '라운드 한도 도달 — 수동 검토 필요',
    };
    const workbook = buildResultWorkbook([row], [cappedResult], [board]);
    const sheetRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      workbook.Sheets['실행상세'],
    );
    expect(sheetRows[0]['에이전트방문횟수']).toBe(2);
    expect(String(sheetRows[0]['최종경고'])).toContain('라운드 한도');
  });

  it('에이전트로그 sheet flattens every agentLog entry across all blackboards, including sendTo', () => {
    const workbook = buildResultWorkbook([row], [result], [board]);
    const sheetRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      workbook.Sheets['에이전트로그'],
    );
    expect(sheetRows).toHaveLength(2);
    expect(sheetRows[1]['재호출대상']).toBe('search');
    expect(sheetRows[1]['재호출이유']).toBe('근거 보완');
  });

  it('workbookToXlsxBuffer returns a non-empty Buffer readable back as the same workbook', () => {
    const workbook = buildResultWorkbook([row], [result], [board]);
    const buffer = workbookToXlsxBuffer(workbook);
    expect(buffer.length).toBeGreaterThan(0);
    const reread = XLSX.read(buffer, { type: 'buffer' });
    expect(reread.SheetNames).toEqual(['답변초안', '실행상세', '에이전트로그']);
  });
});

describe('buildDraftAnswerCsv', () => {
  it('includes only the core draft-answer columns, not the full 실행상세/에이전트로그 detail', () => {
    const csv = buildDraftAnswerCsv([row], [result]);
    expect(csv).toContain('민원에 대한 답변 초안입니다');
    expect(csv).not.toContain('에이전트방문횟수');
  });
});
