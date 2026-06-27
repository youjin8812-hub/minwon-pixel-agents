import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/providers/hook/api-agent/openrouterClient.js', () => ({
  createEmbeddings: vi.fn(),
}));

import { KnowledgeIndex } from '../../src/complaints/knowledgeSearch.js';
import { createEmbeddings } from '../../src/providers/hook/api-agent/openrouterClient.js';

const mockCreateEmbeddings = createEmbeddings as unknown as ReturnType<typeof vi.fn>;

describe('KnowledgeIndex', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-knowledge-test-'));
    mockCreateEmbeddings.mockReset();
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('search() returns empty array without calling the embedding API when nothing is indexed', async () => {
    const index = new KnowledgeIndex('fake-key');
    const results = await index.search('아무 질의', 'knowledge');
    expect(results).toEqual([]);
    expect(mockCreateEmbeddings).not.toHaveBeenCalled();
    expect(index.hasKnowledge()).toBe(false);
  });

  it('loadKnowledge() chunks .txt/.md files and ranks search results by cosine similarity', async () => {
    fs.writeFileSync(path.join(tempDir, 'a.txt'), '관련 법령 A 내용');
    fs.writeFileSync(path.join(tempDir, 'b.md'), '관련 없는 내용 B');
    fs.writeFileSync(path.join(tempDir, 'c.json'), '{"ignored": true}'); // not .txt/.md

    // First call embeds the two knowledge chunks; second call embeds the query.
    mockCreateEmbeddings
      .mockResolvedValueOnce([
        [1, 0, 0],
        [0, 1, 0],
      ])
      .mockResolvedValueOnce([[1, 0, 0]]);

    const index = new KnowledgeIndex('fake-key');
    await index.loadKnowledge(tempDir);
    expect(index.hasKnowledge()).toBe(true);

    const results = await index.search('질의', 'knowledge');
    expect(results).toHaveLength(2);
    expect(results[0].source).toBe('a.txt');
    expect(results[0].score).toBeCloseTo(1, 5);
    expect(results[1].score).toBeCloseTo(0, 5);
  });

  it('loadPrecedents() excludes the row matching the current application number', async () => {
    const csv = '접수번호,제목,본문\n1,첫 민원,첫 본문\n2,둘째 민원,둘째 본문\n';
    fs.writeFileSync(path.join(tempDir, 'precedents.csv'), csv);
    mockCreateEmbeddings.mockResolvedValueOnce([[1, 0, 0]]);

    const index = new KnowledgeIndex('fake-key');
    await index.loadPrecedents(path.join(tempDir, 'precedents.csv'), '1');

    expect(mockCreateEmbeddings).toHaveBeenCalledWith(
      [expect.stringContaining('둘째 민원')],
      expect.any(String),
      'fake-key',
    );
  });

  it('does nothing (no throw) when the knowledge dir or precedents file does not exist', async () => {
    const index = new KnowledgeIndex('fake-key');
    await index.loadKnowledge(path.join(tempDir, 'missing-dir'));
    await index.loadPrecedents(path.join(tempDir, 'missing.csv'));
    expect(index.hasKnowledge()).toBe(false);
    expect(mockCreateEmbeddings).not.toHaveBeenCalled();
  });
});
