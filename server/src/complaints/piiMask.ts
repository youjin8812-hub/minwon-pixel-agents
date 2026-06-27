import type { ComplaintRow } from './types.js';

/**
 * Regex-based PII masking. This is a SUPPORTING measure only — per the
 * source spec's security notes (and 구현계획 §13), it does not reliably
 * remove person names, detailed addresses, or contextual identifying
 * information embedded in free-text complaint bodies. Never treat masked
 * text as fully de-identified.
 */

const PHONE_RE = /01[016789]-?\d{3,4}-?\d{4}/g;
const RESIDENT_NUMBER_RE = /\d{6}-?[1-4]\d{6}/g;
const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.-]+/g;

export function maskPii(text: string): string {
  return text
    .replace(RESIDENT_NUMBER_RE, '[주민등록번호]')
    .replace(PHONE_RE, '[전화번호]')
    .replace(EMAIL_RE, '[이메일]');
}

/** Private placeholder for the application number. This value (not the raw
 *  applicationNumber) is the only form that may ever reach an LLM prompt. */
export function maskApplicationNumber(rowId: string): string {
  return `[비공개-${rowId}]`;
}

export function applyMasking(row: ComplaintRow): ComplaintRow {
  return { ...row, maskedBody: maskPii(row.rawBody) };
}
