import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/providers/hook/api-agent/openrouterClient.js', () => ({
  chatCompletion: vi.fn(),
  createEmbeddings: vi.fn(async (input: string[]) => input.map(() => [1, 0, 0])),
}));

import { BlackboardStore } from '../../src/complaints/blackboard.js';
import { KnowledgeIndex } from '../../src/complaints/knowledgeSearch.js';
import { runComplaint } from '../../src/complaints/orchestrator.js';
import type { ComplaintRow } from '../../src/complaints/types.js';
import { chatCompletion } from '../../src/providers/hook/api-agent/openrouterClient.js';

const mockChatCompletion = chatCompletion as unknown as ReturnType<typeof vi.fn>;

function toolResponse(name: string, args: Record<string, unknown>) {
  return {
    choices: [
      {
        message: {
          role: 'assistant' as const,
          content: null,
          tool_calls: [
            {
              id: 'call-1',
              type: 'function' as const,
              function: { name, arguments: JSON.stringify(args) },
            },
          ],
        },
        finish_reason: 'tool_calls',
      },
    ],
  };
}

const HAPPY_PATH_RESULTS: Record<string, Record<string, unknown>> = {
  submit_classification: {
    type: '소음',
    field: '환경',
    urgency: '보통',
    summary: '야간 소음 민원',
  },
  submit_jurisdiction: {
    department: '환경과',
    needsTransfer: false,
    confidence: '확실',
    notes: '',
  },
  submit_precedents: { commonIssues: [], summary: '유사 사례 없음' },
  submit_legal_basis: { legalBasis: '미확인', confirmed: false },
  submit_draft: { draft: '초안 내용입니다' },
  submit_communication_style: {
    revisedDraft: '정리된 초안입니다',
    styleNotes: '결론 우선으로 수정',
  },
  submit_legal_verification: { verified: true, issues: [] },
  submit_quality_review: { passed: true, issues: [] },
  submit_risk_check: { risks: [] },
};

function row(rowId = 'row-1'): ComplaintRow {
  return {
    rowId,
    title: '소음 민원',
    rawBody: '밤마다 소음이 심합니다',
    maskedBody: '밤마다 소음이 심합니다',
    status: 'pending',
  };
}

function forcedToolName(args: unknown[]): string {
  const toolChoice = args[4] as { type: 'function'; function: { name: string } };
  return toolChoice.function.name;
}

describe('runComplaint', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-orchestrator-test-'));
    mockChatCompletion.mockReset();
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('skips the legal_researcher LLM call when no knowledge is indexed, forcing 미확인 in code', async () => {
    mockChatCompletion.mockImplementation(async (...args: unknown[]) => {
      const name = forcedToolName(args);
      const result = HAPPY_PATH_RESULTS[name];
      if (!result) throw new Error(`unexpected forced tool: ${name}`);
      return toolResponse(name, result);
    });

    // KnowledgeIndex has nothing loaded -> legal_researcher must be skipped
    // entirely (8 of the 9 sub-agents actually call the LLM).
    const blackboard = new BlackboardStore('test-run', tempDir);
    const deps = { apiKey: 'fake-key', knowledgeIndex: new KnowledgeIndex('fake-key'), blackboard };

    const result = await runComplaint(row(), deps);

    expect(result.status).toBe('done');
    expect(result.draftAnswer).toBe('정리된 초안입니다');
    expect(result.roundCount).toBe(0);
    expect(mockChatCompletion).toHaveBeenCalledTimes(8);
    expect(mockChatCompletion).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
      { type: 'function', function: { name: 'submit_legal_basis' } },
    );

    const board = blackboard.get('row-1');
    expect(board?.legalBasis).toEqual({ legalBasis: '미확인', confirmed: false });
    expect(board?.agentLog).toHaveLength(8);
  });

  it('calls legal_researcher via the LLM when knowledge search returns hits', async () => {
    mockChatCompletion.mockImplementation(async (...args: unknown[]) => {
      const name = forcedToolName(args);
      const result = HAPPY_PATH_RESULTS[name];
      if (!result) throw new Error(`unexpected forced tool: ${name}`);
      return toolResponse(name, result);
    });

    const knowledgeIndex = new KnowledgeIndex('fake-key');
    fs.writeFileSync(path.join(tempDir, 'rule.txt'), '소음 관련 행정규칙 내용');
    await knowledgeIndex.loadKnowledge(tempDir);

    const blackboard = new BlackboardStore('test-run', tempDir);
    const result = await runComplaint(row(), { apiKey: 'fake-key', knowledgeIndex, blackboard });

    expect(result.status).toBe('done');
    expect(mockChatCompletion).toHaveBeenCalledTimes(9);
  });

  it('routes legal_verifier sendTo back to search and resolves within the round cap', async () => {
    let verifierCalls = 0;
    mockChatCompletion.mockImplementation(async (...args: unknown[]) => {
      const name = forcedToolName(args);
      if (name === 'submit_legal_verification') {
        verifierCalls++;
        if (verifierCalls === 1) {
          return toolResponse(name, {
            verified: false,
            issues: ['법률근거 미확인 상태로 초안 작성됨'],
            sendTo: { target: 'search', reason: '법률근거 재조사 필요' },
          });
        }
        return toolResponse(name, { verified: true, issues: [] });
      }
      const result = HAPPY_PATH_RESULTS[name];
      if (!result) throw new Error(`unexpected forced tool: ${name}`);
      return toolResponse(name, result);
    });

    const blackboard = new BlackboardStore('test-run', tempDir);
    const deps = { apiKey: 'fake-key', knowledgeIndex: new KnowledgeIndex('fake-key'), blackboard };

    const result = await runComplaint(row(), deps);

    expect(result.status).toBe('done');
    expect(result.roundCount).toBe(1);
    expect(verifierCalls).toBe(2);
    expect(result.reviewNotes).not.toContain('라운드 한도');
  });

  it('forces a manual-review exit once the round cap is reached', async () => {
    mockChatCompletion.mockImplementation(async (...args: unknown[]) => {
      const name = forcedToolName(args);
      if (name === 'submit_legal_verification') {
        return toolResponse(name, {
          verified: false,
          issues: ['계속 미확인'],
          sendTo: { target: 'search', reason: '계속 보완 필요' },
        });
      }
      const result = HAPPY_PATH_RESULTS[name];
      if (!result) throw new Error(`unexpected forced tool: ${name}`);
      return toolResponse(name, result);
    });

    const blackboard = new BlackboardStore('test-run', tempDir);
    const deps = {
      apiKey: 'fake-key',
      knowledgeIndex: new KnowledgeIndex('fake-key'),
      blackboard,
      maxRounds: 2,
    };

    const result = await runComplaint(row(), deps);

    expect(result.status).toBe('done');
    expect(result.roundCount).toBe(2);
    expect(result.reviewNotes).toContain('라운드 한도 도달');
  });

  it('returns a status: error result (not a thrown exception) when the model omits the forced tool call', async () => {
    mockChatCompletion.mockResolvedValueOnce({
      choices: [
        { message: { role: 'assistant', content: '텍스트만 응답함' }, finish_reason: 'stop' },
      ],
    });

    const blackboard = new BlackboardStore('test-run', tempDir);
    const deps = { apiKey: 'fake-key', knowledgeIndex: new KnowledgeIndex('fake-key'), blackboard };

    const result = await runComplaint(row(), deps);

    expect(result.status).toBe('error');
    expect(result.error).toBeDefined();
  });

  it('invokes onSubAgentStart/onSubAgentEnd hooks for every sub-agent (Phase 5 visualization seam)', async () => {
    mockChatCompletion.mockImplementation(async (...args: unknown[]) => {
      const name = forcedToolName(args);
      return toolResponse(name, HAPPY_PATH_RESULTS[name]);
    });

    const started: string[] = [];
    const ended: string[] = [];
    const blackboard = new BlackboardStore('test-run', tempDir);
    const deps = {
      apiKey: 'fake-key',
      knowledgeIndex: new KnowledgeIndex('fake-key'),
      blackboard,
      onSubAgentStart: (_id: string, _role: string, subAgent: string) => started.push(subAgent),
      onSubAgentEnd: (_id: string, _role: string, subAgent: string) => ended.push(subAgent),
    };

    await runComplaint(row(), deps);

    // legal_researcher is skipped (no knowledge indexed) -> 8 of 9 sub-agents
    // actually invoke the LLM and fire the visualization hooks.
    expect(started).toContain('classifier');
    expect(started).toContain('risk_checker');
    expect(started).not.toContain('legal_researcher');
    expect(started).toHaveLength(8);
    expect(ended).toHaveLength(8);
  });
});
