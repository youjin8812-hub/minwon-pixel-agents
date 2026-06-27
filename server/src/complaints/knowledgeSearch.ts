import * as fs from 'fs';
import * as path from 'path';

import { OPENROUTER_DEFAULT_EMBEDDING_MODEL } from '../providers/hook/api-agent/constants.js';
import { createEmbeddings } from '../providers/hook/api-agent/openrouterClient.js';
import { EMBEDDING_TOP_K, KNOWLEDGE_DIR, PRECEDENTS_CSV_PATH } from './constants.js';
import { parseComplaintFile } from './fileParser.js';

export type SearchKind = 'knowledge' | 'precedent';

export interface SearchResult {
  kind: SearchKind;
  source: string;
  text: string;
  score: number;
}

interface Chunk {
  kind: SearchKind;
  source: string;
  text: string;
  embedding: number[];
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/** Splits on blank lines, keeping chunks under maxChars by re-joining short
 *  paragraphs and hard-splitting long ones. Simple by design — knowledge
 *  files are expected to be short administrative reference docs, not books. */
function chunkText(text: string, maxChars = 800): string[] {
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';
  for (const p of paragraphs) {
    const candidate = current ? `${current}\n\n${p}` : p;
    if (candidate.length > maxChars && current) {
      chunks.push(current);
      current = p;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);

  // Hard-split any chunk still over maxChars (e.g. one giant paragraph).
  return chunks.flatMap((c) => {
    if (c.length <= maxChars) return [c];
    const parts: string[] = [];
    for (let i = 0; i < c.length; i += maxChars) parts.push(c.slice(i, i + maxChars));
    return parts;
  });
}

/**
 * Embedding-based search over the knowledge/ folder (legal/administrative
 * reference docs) and the precedent dataset (past complaints, comparison-only).
 * Both are loaded from ~/.pixel-agents/complaints/ — deliberately outside the
 * repo (구현계획 §9-4). Embeddings are recomputed in memory on each server
 * start; no disk cache in this phase (구현계획 §15 오픈 이슈 후보).
 */
export class KnowledgeIndex {
  private chunks: Chunk[] = [];

  constructor(
    private readonly apiKey: string,
    private readonly embeddingModel: string = OPENROUTER_DEFAULT_EMBEDDING_MODEL,
  ) {}

  /** True once at least one knowledge chunk has been indexed. Callers use
   *  this to decide whether to skip the LLM call entirely and force
   *  legalBasis="미확인" rather than trust prompt instructions alone. */
  hasKnowledge(): boolean {
    return this.chunks.some((c) => c.kind === 'knowledge');
  }

  async loadKnowledge(dir: string = KNOWLEDGE_DIR): Promise<void> {
    if (!fs.existsSync(dir)) return;
    const files = fs.readdirSync(dir).filter((f) => /\.(txt|md)$/i.test(f));
    const pending: Array<{ source: string; text: string }> = [];
    for (const file of files) {
      const full = path.join(dir, file);
      const content = fs.readFileSync(full, 'utf-8');
      for (const chunk of chunkText(content)) {
        pending.push({ source: file, text: chunk });
      }
    }
    await this.embedAndStore('knowledge', pending);
  }

  /** @param excludeApplicationNumber Skip a precedent row that matches the
   *  current upload's own application number, so a complaint never matches
   *  against itself (구현계획 §13 / source spec's explicit rule). */
  async loadPrecedents(
    csvPath: string = PRECEDENTS_CSV_PATH,
    excludeApplicationNumber?: string,
  ): Promise<void> {
    if (!fs.existsSync(csvPath)) return;
    const buffer = fs.readFileSync(csvPath);
    const { rows } = parseComplaintFile(buffer, path.basename(csvPath));
    const pending = rows
      .filter((r) => r.rawBody && r.applicationNumber !== excludeApplicationNumber)
      .map((r) => ({ source: r.applicationNumber ?? r.rowId, text: `${r.title}\n${r.rawBody}` }));
    await this.embedAndStore('precedent', pending);
  }

  private async embedAndStore(
    kind: SearchKind,
    pending: Array<{ source: string; text: string }>,
  ): Promise<void> {
    if (pending.length === 0) return;
    const vectors = await createEmbeddings(
      pending.map((p) => p.text),
      this.embeddingModel,
      this.apiKey,
    );
    for (let i = 0; i < pending.length; i++) {
      this.chunks.push({
        kind,
        source: pending[i].source,
        text: pending[i].text,
        embedding: vectors[i],
      });
    }
  }

  async search(
    query: string,
    kind: SearchKind,
    topK: number = EMBEDDING_TOP_K,
  ): Promise<SearchResult[]> {
    const candidates = this.chunks.filter((c) => c.kind === kind);
    if (candidates.length === 0) return [];

    const [queryEmbedding] = await createEmbeddings([query], this.embeddingModel, this.apiKey);
    return candidates
      .map((c) => ({
        kind: c.kind,
        source: c.source,
        text: c.text,
        score: cosineSimilarity(queryEmbedding, c.embedding),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  }
}
