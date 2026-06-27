import * as iconv from 'iconv-lite';
import * as XLSX from 'xlsx';

import type { ColumnMapping, ComplaintRow, ParsedComplaintFile } from './types.js';

/** Known header aliases for auto column detection (README §지원 입력파일). */
const COLUMN_ALIASES = {
  applicationNumber: ['민원신청번호', '접수번호'],
  title: ['제목'],
  body: ['본문', '민원내용'],
  department: ['소관부서'],
  receivedAt: ['접수일'],
} as const;

/** Decode a CSV buffer trying UTF-8 (BOM-aware) first, falling back to CP949
 *  when the UTF-8 decode produces replacement characters — the standard
 *  mojibake signal for Korean CSV exports from Excel on Windows, which
 *  default to CP949/EUC-KR rather than UTF-8. */
function decodeCsvBuffer(buffer: Buffer): string {
  const utf8 = buffer.toString('utf-8').replace(/^﻿/, '');
  if (!utf8.includes('�')) return utf8;
  try {
    return iconv.decode(buffer, 'cp949');
  } catch {
    return utf8;
  }
}

function detectColumnMapping(headers: string[]): ColumnMapping | null {
  const normalized = headers.map((h) => h.trim());
  const find = (aliases: readonly string[]): string | undefined =>
    normalized.find((h) => aliases.includes(h));

  const body = find(COLUMN_ALIASES.body);
  if (!body) return null;

  return {
    applicationNumber: find(COLUMN_ALIASES.applicationNumber),
    title: find(COLUMN_ALIASES.title),
    body,
    department: find(COLUMN_ALIASES.department),
    receivedAt: find(COLUMN_ALIASES.receivedAt),
  };
}

export interface ParseOptions {
  /** Sheet to read for .xlsx files. Defaults to the first sheet. */
  sheetName?: string;
  /** Explicit column mapping from the upload-preview UI, overriding auto-detection. */
  mapping?: ColumnMapping;
}

function cell(record: Record<string, unknown>, column: string | undefined): string | undefined {
  if (!column) return undefined;
  const value = String(record[column] ?? '').trim();
  return value || undefined;
}

export function parseComplaintFile(
  buffer: Buffer,
  filename: string,
  options: ParseOptions = {},
): ParsedComplaintFile {
  const isXlsx = filename.toLowerCase().endsWith('.xlsx');
  const workbook = isXlsx
    ? XLSX.read(buffer, { type: 'buffer' })
    : XLSX.read(decodeCsvBuffer(buffer), { type: 'string' });

  const sheetName = options.sheetName ?? workbook.SheetNames[0];
  const sheet = sheetName ? workbook.Sheets[sheetName] : undefined;
  if (!sheet) {
    throw new Error(
      `시트 "${sheetName ?? ''}"를 찾을 수 없습니다. 사용 가능한 시트: ${workbook.SheetNames.join(', ')}`,
    );
  }

  // blankrows: true keeps fully-empty rows (e.g. a blank line in the CSV)
  // instead of silently dropping them, so empty-body rows still get a
  // rowId and surface as an explicit error row rather than shifting every
  // subsequent row's index.
  const records = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
    blankrows: true,
  });
  const detectedColumns = records.length > 0 ? Object.keys(records[0]) : [];

  const mapping = options.mapping ?? detectColumnMapping(detectedColumns);
  if (!mapping) {
    throw new Error(
      `본문 컬럼을 찾을 수 없습니다 (지원 컬럼명: ${COLUMN_ALIASES.body.join(', ')}). 컬럼을 직접 매핑해 주세요.`,
    );
  }

  const rows: ComplaintRow[] = records.map((record, index) => {
    const rawBody = cell(record, mapping.body) ?? '';
    const title =
      cell(record, mapping.title) ??
      rawBody.split(/[.!?\n]/)[0]?.slice(0, 60) ??
      `민원 ${index + 1}`;

    return {
      rowId: `row-${index + 1}`,
      applicationNumber: cell(record, mapping.applicationNumber),
      title: title || `민원 ${index + 1}`,
      rawBody,
      maskedBody: '',
      department: cell(record, mapping.department),
      receivedAt: cell(record, mapping.receivedAt),
      status: rawBody ? 'pending' : 'error',
      error: rawBody ? undefined : '본문이 비어 있어 처리할 수 없습니다',
    };
  });

  return { rows, detectedColumns, mapping, sheetNames: workbook.SheetNames };
}
