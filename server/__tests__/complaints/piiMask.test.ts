import { describe, expect, it } from 'vitest';

import { applyMasking, maskApplicationNumber, maskPii } from '../../src/complaints/piiMask.js';
import type { ComplaintRow } from '../../src/complaints/types.js';

describe('maskPii', () => {
  it('masks phone numbers', () => {
    expect(maskPii('연락처는 010-1234-5678 입니다')).toBe('연락처는 [전화번호] 입니다');
  });

  it('masks resident registration numbers', () => {
    expect(maskPii('주민번호 901231-1234567')).toBe('주민번호 [주민등록번호]');
  });

  it('masks email addresses', () => {
    expect(maskPii('연락은 user@example.com 으로')).toBe('연락은 [이메일] 으로');
  });

  it('leaves unrelated text untouched', () => {
    expect(maskPii('도로 파손 신고입니다')).toBe('도로 파손 신고입니다');
  });
});

describe('maskApplicationNumber', () => {
  it('returns a non-reversible placeholder keyed by rowId, never the raw number', () => {
    const placeholder = maskApplicationNumber('row-3');
    expect(placeholder).toBe('[비공개-row-3]');
    expect(placeholder).not.toMatch(/\d{4,}/);
  });
});

describe('applyMasking', () => {
  it('fills maskedBody from rawBody without mutating the original row', () => {
    const row: ComplaintRow = {
      rowId: 'row-1',
      title: '제목',
      rawBody: '제 번호는 010-0000-0000 입니다',
      maskedBody: '',
      status: 'pending',
    };
    const masked = applyMasking(row);
    expect(masked.maskedBody).toBe('제 번호는 [전화번호] 입니다');
    expect(row.maskedBody).toBe('');
  });
});
