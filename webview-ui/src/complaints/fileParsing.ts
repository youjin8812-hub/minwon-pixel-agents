import * as XLSX from 'xlsx';

import type { ComplaintInput } from './types.js';

// ── Shared text utilities (used here and by mockAgents.ts) ──────────────────

export function cleanText(value: unknown): string {
  return String(value ?? '')
    .replace(/\r\n/g, '\n')
    .trim();
}

export function truncate(text: unknown, length = 90): string {
  const s = cleanText(text);
  return s.length > length ? `${s.slice(0, length)}…` : s;
}

function normalizeHeader(header: unknown): string {
  return String(header ?? '')
    .replace(/\s+/g, '')
    .toLowerCase();
}

export function guessHeader(headers: string[], candidates: string[]): string {
  const normalizedCandidates = candidates.map(normalizeHeader);
  return (
    headers.find((header) => {
      const normalized = normalizeHeader(header);
      return normalizedCandidates.some(
        (candidate) => normalized === candidate || normalized.includes(candidate),
      );
    }) ?? ''
  );
}

export const ID_COLUMN_CANDIDATES = ['민원신청번호', '신청번호', '민원번호', '접수번호', 'id'];
export const TITLE_COLUMN_CANDIDATES = ['제목', '민원제목', 'subject', 'title'];
export const CONTENT_COLUMN_CANDIDATES = [
  '본문',
  '민원내용',
  '민원본문',
  '내용',
  '질의내용',
  'content',
  'body',
];

export interface ParsedFile {
  rawRows: Record<string, unknown>[];
  headers: string[];
  fileMeta: string;
}

export async function parseUploadedFile(file: File): Promise<ParsedFile> {
  const name = file.name.toLowerCase();
  if (!/\.(xlsx|xls|csv)$/.test(name)) {
    throw new Error('지원하지 않는 파일 형식입니다.');
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('시트를 찾을 수 없습니다.');
  }

  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[firstSheetName], {
    defval: '',
    raw: false,
  });

  if (!rows.length) {
    throw new Error('파일에서 데이터 행을 찾지 못했습니다.');
  }

  return {
    rawRows: rows,
    headers: Object.keys(rows[0] ?? {}),
    fileMeta: `${file.name} · ${rows.length.toLocaleString()}건 · 첫 시트: ${firstSheetName}`,
  };
}

export function guessColumnMapping(headers: string[]): {
  idColumn: string;
  titleColumn: string;
  contentColumn: string;
} {
  const idColumn = guessHeader(headers, ID_COLUMN_CANDIDATES);
  const titleColumn = guessHeader(headers, TITLE_COLUMN_CANDIDATES);
  let contentColumn = guessHeader(headers, CONTENT_COLUMN_CANDIDATES);
  if (!contentColumn && headers.length) {
    contentColumn = headers[headers.length - 1];
  }
  return { idColumn, titleColumn, contentColumn };
}

export function buildComplaints(
  rawRows: Record<string, unknown>[],
  idColumn: string,
  titleColumn: string,
  contentColumn: string,
): ComplaintInput[] {
  return rawRows
    .map((row, index) => ({
      sourceIndex: index,
      id: idColumn ? cleanText(row[idColumn]) : String(index + 1),
      title: titleColumn ? cleanText(row[titleColumn]) : '',
      content: cleanText(row[contentColumn]),
    }))
    .filter((item) => item.content);
}

export const SAMPLE_RAW_ROWS: Record<string, unknown>[] = [
  {
    민원신청번호: 'SAMPLE-001',
    제목: '보도블록 파손 안전 위험 신고',
    본문: '안녕하세요. ○○로 12길 횡단보도 인근 보도블록이 깨져 보행자가 넘어질 위험이 있습니다. 현장 확인 후 정비를 요청드립니다.',
  },
  {
    민원신청번호: 'SAMPLE-002',
    제목: '공사장 야간 소음 관련 문의',
    본문: '주택가 인근 공사장에서 늦은 시각까지 큰 소음이 발생하고 있습니다. 담당 부서의 조치 가능한 기준을 안내해 주시기 바랍니다.',
  },
];

export function loadSampleComplaints(): ParsedFile & { complaints: ComplaintInput[] } {
  const rawRows = SAMPLE_RAW_ROWS;
  const headers = Object.keys(rawRows[0]);
  const complaints = buildComplaints(rawRows, '민원신청번호', '제목', '본문');
  return {
    rawRows,
    headers,
    fileMeta: '내장 샘플 · 2건',
    complaints,
  };
}
