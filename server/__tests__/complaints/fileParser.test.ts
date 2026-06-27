import * as iconv from 'iconv-lite';
import { describe, expect, it } from 'vitest';

import { parseComplaintFile } from '../../src/complaints/fileParser.js';

function csvBuffer(text: string): Buffer {
  return Buffer.from(text, 'utf-8');
}

describe('parseComplaintFile (CSV)', () => {
  it('auto-detects 본문/제목/접수번호 columns and parses rows', () => {
    const csv = '접수번호,제목,본문\n1001,소음 민원,밤마다 소음이 심합니다\n';
    const result = parseComplaintFile(csvBuffer(csv), 'complaints.csv');

    expect(result.mapping.body).toBe('본문');
    expect(result.mapping.applicationNumber).toBe('접수번호');
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].rawBody).toBe('밤마다 소음이 심합니다');
    expect(result.rows[0].title).toBe('소음 민원');
    expect(result.rows[0].applicationNumber).toBe('1001');
    expect(result.rows[0].status).toBe('pending');
  });

  it('falls back to first sentence of body when 제목 column is absent', () => {
    const csv = '본문\n도로가 파손되어 위험합니다. 빠른 보수 요청\n';
    const result = parseComplaintFile(csvBuffer(csv), 'complaints.csv');
    expect(result.rows[0].title).toBe('도로가 파손되어 위험합니다');
  });

  it('marks empty-body rows as error status without throwing', () => {
    const csv = '본문\n\n실제 민원 내용\n';
    const result = parseComplaintFile(csvBuffer(csv), 'complaints.csv');
    expect(result.rows[0].status).toBe('error');
    expect(result.rows[0].error).toBeDefined();
    expect(result.rows[1].status).toBe('pending');
  });

  it('throws a Korean error when no recognizable body column exists', () => {
    const csv = 'col_a,col_b\nx,y\n';
    expect(() => parseComplaintFile(csvBuffer(csv), 'complaints.csv')).toThrow(/본문 컬럼/);
  });

  it('strips a UTF-8 BOM before parsing', () => {
    const withBom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), csvBuffer('본문\n테스트\n')]);
    const result = parseComplaintFile(withBom, 'complaints.csv');
    expect(result.rows[0].rawBody).toBe('테스트');
  });

  it('decodes CP949-encoded CSV (Windows Excel export) via mojibake fallback', () => {
    const cp949Buffer = iconv.encode('본문\n인코딩 테스트\n', 'cp949');
    const result = parseComplaintFile(cp949Buffer, 'complaints.csv');
    expect(result.rows[0].rawBody).toBe('인코딩 테스트');
  });

  it('respects an explicit column mapping override', () => {
    const csv = 'desc\n사용자 지정 매핑 테스트\n';
    const result = parseComplaintFile(csvBuffer(csv), 'complaints.csv', {
      mapping: { body: 'desc' },
    });
    expect(result.rows[0].rawBody).toBe('사용자 지정 매핑 테스트');
  });
});
