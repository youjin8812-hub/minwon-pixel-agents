import { describe, expect, it } from 'vitest';

import { runMockAgent } from '../src/complaints/mockAgents.js';
import type {
  ClassifierOutput,
  DrafterOutput,
  HistoryRetrieverOutput,
  LawRetrieverOutput,
  RetrieverOutput,
  ReviewerOutput,
} from '../src/complaints/types.js';

describe('runMockAgent: classifier', () => {
  it('marks an urgent-sounding complaint as 상', async () => {
    const output = (await runMockAgent('classifier', {
      민원원문: '도로에 위험한 붕괴 사고가 발생했습니다',
    })) as ClassifierOutput;
    expect(output.긴급도).toBe('상');
    expect(output.부서).toBeTruthy();
    expect(output.유형).toBeTruthy();
  });

  it('marks a low-urgency complaint as 하', async () => {
    const output = (await runMockAgent('classifier', {
      민원원문: '문의드립니다',
    })) as ClassifierOutput;
    expect(output.긴급도).toBe('하');
  });
});

describe('runMockAgent: retriever / lawRetriever / historyRetriever', () => {
  it('retriever returns both legal references and past answers, all unverified', async () => {
    const output = (await runMockAgent('retriever', {
      분류결과: { 유형: '도로·보행 안전' },
    })) as RetrieverOutput;
    expect(output.관련법령.length).toBeGreaterThan(0);
    expect(output.과거답변.length).toBeGreaterThan(0);
    expect(output.관련법령.every((r) => r.확인필요 === true)).toBe(true);
    expect(output.과거답변.every((r) => r.확인필요 === true)).toBe(true);
  });

  it('lawRetriever returns only legal references', async () => {
    const output = (await runMockAgent('lawRetriever', {
      분류결과: { 유형: '일반 민원' },
    })) as LawRetrieverOutput;
    expect(output.관련법령.length).toBeGreaterThan(0);
    expect((output as unknown as RetrieverOutput).과거답변).toBeUndefined();
  });

  it('historyRetriever returns only past answers', async () => {
    const output = (await runMockAgent('historyRetriever', {
      분류결과: { 유형: '일반 민원' },
    })) as HistoryRetrieverOutput;
    expect(output.과거답변.length).toBeGreaterThan(0);
    expect((output as unknown as RetrieverOutput).관련법령).toBeUndefined();
  });
});

describe('runMockAgent: drafter', () => {
  it('produces a draft with citations and key points', async () => {
    const output = (await runMockAgent('drafter', {
      민원원문: '보도블록이 파손되어 위험합니다',
      분류결과: { 부서: '도로관리과(추정)' },
    })) as DrafterOutput;
    expect(output.답변초안.length).toBeGreaterThan(0);
    expect(output.인용근거.length).toBeGreaterThan(0);
    expect(output.핵심포인트.length).toBeGreaterThan(0);
  });

  it('appends a revision sentence when 검수의견 is present', async () => {
    const withoutNotes = (await runMockAgent('drafter', {
      민원원문: '민원입니다',
    })) as DrafterOutput;
    const withNotes = (await runMockAgent('drafter', {
      민원원문: '민원입니다',
      검수의견: ['단정적 표현 삭제'],
    })) as DrafterOutput;
    expect(withNotes.답변초안.length).toBeGreaterThan(withoutNotes.답변초안.length);
    expect(withNotes.답변초안).toContain('검수 의견');
  });
});

describe('runMockAgent: reviewer', () => {
  it('flags a draft with prohibited absolute language for rewrite', async () => {
    const output = (await runMockAgent('reviewer', {
      답변초안: '반드시 처리하겠습니다. 확인 필요한 사항이 있습니다.',
    })) as ReviewerOutput;
    expect(output.통과여부).toBe('재작성');
    expect(output.수정사항.length).toBeGreaterThan(0);
  });

  it('passes a cautious, hedged draft', async () => {
    const output = (await runMockAgent('reviewer', {
      답변초안: '담당 부서에서 사실관계를 확인 필요한 사항으로 검토할 예정입니다.',
    })) as ReviewerOutput;
    expect(output.통과여부).toBe('통과');
  });

  it('flags a draft missing any caution language for rewrite', async () => {
    const output = (await runMockAgent('reviewer', {
      답변초안: '처리해드리겠습니다.',
    })) as ReviewerOutput;
    expect(output.통과여부).toBe('재작성');
  });
});

describe('runMockAgent: unknown role', () => {
  it('throws for an unrecognized agent id', async () => {
    await expect(runMockAgent('not-a-role', {})).rejects.toThrow('정의되지 않은 에이전트');
  });
});
