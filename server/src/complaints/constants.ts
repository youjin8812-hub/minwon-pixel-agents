import * as os from 'os';
import * as path from 'path';

/** Deliberately kept OUTSIDE the repository (구현계획 §9-4) — complaint data,
 *  knowledge base files, and the precedent dataset may contain sensitive
 *  real-world content and must never be committed. */
export const COMPLAINTS_BASE_DIR = path.join(os.homedir(), '.pixel-agents', 'complaints');

/** User-managed legal/administrative reference docs (.txt/.md). The legal
 *  researcher sub-agent is restricted to citing only what's found here. */
export const KNOWLEDGE_DIR = path.join(COMPLAINTS_BASE_DIR, 'knowledge');

/** Past-complaint dataset for issue-comparison search only — never used as
 *  legal basis or a model answer (source spec's explicit restriction). */
export const PRECEDENTS_CSV_PATH = path.join(COMPLAINTS_BASE_DIR, 'precedents.csv');

export const EMBEDDING_TOP_K = 3;

/** Upload size cap (10 MB) — large enough for the README's 40-row sample,
 *  small enough to keep a single upload from blocking the event loop for
 *  long during parsing. */
export const COMPLAINT_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;

/** Upper bound on rows accepted per upload, independent of file size —
 *  protects against runaway LLM cost from an oversized batch (구현계획 §13). */
export const COMPLAINT_MAX_ROWS = 200;
