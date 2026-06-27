import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';

import {
  buildComplaints,
  guessColumnMapping,
  guessHeader,
  loadSampleComplaints,
  parseUploadedFile,
} from '../src/complaints/fileParsing.js';

function makeXlsxFile(rows: Record<string, unknown>[], fileName = 'test.xlsx'): File {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Sheet1');
  const bytes = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
  return {
    name: fileName,
    arrayBuffer: async () => bytes,
  } as unknown as File;
}

describe('guessHeader', () => {
  it('matches a header that exactly equals a normalized candidate', () => {
    expect(guessHeader(['민원신청번호', '제목', '본문'], ['민원신청번호', '신청번호'])).toBe(
      '민원신청번호',
    );
  });

  it('matches a header that contains a candidate as a substring', () => {
    expect(guessHeader(['민원 처리 본문 내용'], ['본문'])).toBe('민원 처리 본문 내용');
  });

  it('returns an empty string when nothing matches', () => {
    expect(guessHeader(['아무거나'], ['본문', 'content'])).toBe('');
  });
});

describe('guessColumnMapping', () => {
  it('guesses id/title/content columns from common header names', () => {
    const mapping = guessColumnMapping(['민원신청번호', '제목', '본문']);
    expect(mapping).toEqual({
      idColumn: '민원신청번호',
      titleColumn: '제목',
      contentColumn: '본문',
    });
  });

  it('falls back to the last header when no content candidate matches', () => {
    const mapping = guessColumnMapping(['col1', 'col2', 'col3']);
    expect(mapping.contentColumn).toBe('col3');
  });
});

describe('buildComplaints', () => {
  it('filters out rows with empty content', () => {
    const rows = [
      { id: '1', title: 't1', body: '내용1' },
      { id: '2', title: 't2', body: '   ' },
    ];
    const complaints = buildComplaints(rows, 'id', 'title', 'body');
    expect(complaints).toHaveLength(1);
    expect(complaints[0].id).toBe('1');
    expect(complaints[0].content).toBe('내용1');
  });

  it('defaults id to a 1-based row number when no id column is selected', () => {
    const rows = [{ body: '내용' }];
    const complaints = buildComplaints(rows, '', '', 'body');
    expect(complaints[0].id).toBe('1');
  });
});

describe('parseUploadedFile', () => {
  it('rejects unsupported file extensions', async () => {
    const file = {
      name: 'notes.txt',
      arrayBuffer: async () => new Uint8Array(),
    } as unknown as File;
    await expect(parseUploadedFile(file)).rejects.toThrow('지원하지 않는 파일 형식');
  });

  it('parses a real xlsx workbook into rows + headers', async () => {
    const file = makeXlsxFile([
      { 민원신청번호: '1', 제목: '제목1', 본문: '내용1' },
      { 민원신청번호: '2', 제목: '제목2', 본문: '내용2' },
    ]);
    const parsed = await parseUploadedFile(file);
    expect(parsed.headers).toEqual(['민원신청번호', '제목', '본문']);
    expect(parsed.rawRows).toHaveLength(2);
    expect(parsed.rawRows[0]['본문']).toBe('내용1');
  });

  it('rejects a workbook with no data rows', async () => {
    const file = makeXlsxFile([]);
    await expect(parseUploadedFile(file)).rejects.toThrow('데이터 행을 찾지 못했습니다');
  });
});

describe('loadSampleComplaints', () => {
  it('returns two built-in sample complaints', () => {
    const sample = loadSampleComplaints();
    expect(sample.complaints).toHaveLength(2);
    expect(sample.complaints[0].id).toBe('SAMPLE-001');
    expect(sample.complaints[0].content.length).toBeGreaterThan(0);
  });
});
