// Prototype-mode mock agent responses. Ported from the attached HTML's
// callMockAgent, split per role so both the sequential and parallel presets
// can address law/history retrieval independently.

import { MOCK_AGENT_DELAY_MAX_MS, MOCK_AGENT_DELAY_MIN_MS } from './constants.js';
import { cleanText, truncate } from './fileParsing.js';
import type {
  ClassifierOutput,
  DrafterOutput,
  HistoryRetrieverOutput,
  LawRetrieverOutput,
  LegalReference,
  PastAnswerReference,
  RetrieverOutput,
  ReviewerOutput,
} from './types.js';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomMockDelay(): number {
  return (
    MOCK_AGENT_DELAY_MIN_MS +
    Math.floor(Math.random() * (MOCK_AGENT_DELAY_MAX_MS - MOCK_AGENT_DELAY_MIN_MS))
  );
}

function safeArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

interface ClassificationRule {
  keywords: string[];
  dept: string;
  type: string;
}

const CLASSIFICATION_RULES: ClassificationRule[] = [
  {
    keywords: ['보도블록', '도로', '포트홀', '횡단보도'],
    dept: '도로관리 관련 부서(추정)',
    type: '도로·보행 안전',
  },
  {
    keywords: ['공사', '소음', '체육시설'],
    dept: '공사관리 관련 부서(추정)',
    type: '공사 인허가·소음 분쟁',
  },
  { keywords: ['주차', '불법주정차'], dept: '교통지도 관련 부서(추정)', type: '주정차 관리' },
  { keywords: ['쓰레기', '폐기물', '청소'], dept: '청소행정 관련 부서(추정)', type: '환경·청소' },
  {
    keywords: ['공무원', '민원', '친절'],
    dept: '인사 관련 부서(추정)',
    type: '공무원 인사·복무 지적',
  },
];

function classifyMock(complaintText: string): ClassifierOutput {
  const matched =
    CLASSIFICATION_RULES.find((rule) => rule.keywords.some((kw) => complaintText.includes(kw))) ??
    null;

  const dept = matched?.dept ?? '민원이관 부서 1차 분류 필요';
  const type = matched?.type ?? '일반 진정·건의';

  const urgent = /위험|사고|붕괴|도난|긴급/.test(complaintText)
    ? '상'
    : /불편|민원|반복|요청/.test(complaintText)
      ? '중'
      : '하';

  return {
    부서: dept,
    유형: type,
    긴급도: urgent,
    분류근거:
      '민원 원문의 핵심 키워드와 요청 형태를 기준으로 분류한 시뮬레이션 결과이며 실제 조직부장 확인이 필요합니다.',
  };
}

function buildLegalRefs(type: string): LegalReference[] {
  return [
    {
      법령명: '민원 처리에 관한 법률',
      조항: '관련 조항 확인 필요',
      요약: '민원의 접수·처리·결과 통지에 관한 일반 절차를 확인할 후보입니다.',
      확인필요: true,
    },
    {
      법령명: type.includes('도로')
        ? '도로법 및 관할 지방자치단체 도로관리 기준'
        : '소관 업무 관련 법령·시행규칙',
      조항: '세부 조항 확인 필요',
      요약: `${type} 관련 현장 확인, 관리 주체, 조치 기준을 검토할 후보입니다.`,
      확인필요: true,
    },
  ];
}

function buildPastAnswers(type: string): PastAnswerReference[] {
  return [
    {
      민원요약: `${type} 관련 사실 확인 및 조치 요청`,
      답변요약:
        '소관 부서의 관리 주체를 확인하고, 현장 또는 관련 기록을 검토한 뒤 가능한 조치와 처리 절차를 안내하는 형태의 답변',
      유사도: '중',
      확인필요: true,
    },
  ];
}

function runMockClassifier(input: unknown): ClassifierOutput {
  const record = input as Record<string, unknown>;
  const complaintText = cleanText(record?.민원원문);
  return classifyMock(complaintText);
}

function runMockRetriever(input: unknown): RetrieverOutput {
  const record = input as Record<string, unknown>;
  const classification = record?.분류결과 as ClassifierOutput | undefined;
  const type = classification?.유형 ?? '일반 민원';
  return { 관련법령: buildLegalRefs(type), 과거답변: buildPastAnswers(type) };
}

function runMockLawRetriever(input: unknown): LawRetrieverOutput {
  const record = input as Record<string, unknown>;
  const classification = record?.분류결과 as ClassifierOutput | undefined;
  return { 관련법령: buildLegalRefs(classification?.유형 ?? '일반 민원') };
}

function runMockHistoryRetriever(input: unknown): HistoryRetrieverOutput {
  const record = input as Record<string, unknown>;
  const classification = record?.분류결과 as ClassifierOutput | undefined;
  return { 과거답변: buildPastAnswers(classification?.유형 ?? '일반 민원') };
}

function runMockDrafter(input: unknown): DrafterOutput {
  const record = input as Record<string, unknown>;
  const source = cleanText(record?.민원원문);
  const issue = truncate(source, 115);
  const classification = record?.분류결과 as ClassifierOutput | undefined;
  const department = classification?.부서 ?? '소관 부서';

  const revisionNotes = safeArray<string>(record?.검수의견);
  const revisionSentence = revisionNotes.length
    ? `\n\n검수 의견(${revisionNotes.join(', ')})을 반영하여 확정되지 않은 사항은 담당자 확인 대상으로 표현하였습니다.`
    : '';

  return {
    답변초안: `안녕하십니까. 귀하께서 제기하신 민원에 대해 다음과 같이 답변드립니다.

귀하의 민원은 "${issue}"에 관한 내용으로 이해됩니다.

해당 사항은 ${department}의 소관 여부와 구체적인 사실관계, 관리 주체 및 조치 기준을 우선 확인할 필요가 있습니다. 담당 부서에서는 민원 내용과 관련 자료를 검토하고, 필요한 경우 현장 확인 등을 거쳐 조치 가능 여부와 처리 절차를 안내해 드릴 예정입니다.

다만, 현재 제시된 관련 법령과 과거 답변은 실제 법령 데이터베이스 및 내부 사례와 연결되지 않은 참고 정보이므로, 정확한 법령명·조항 및 처리 기준은 담당자가 원문과 내부 기준을 추가로 확인해야 합니다.

추가 확인이 필요한 사항이 있는 경우 담당 부서에서 별도로 안내드릴 수 있으며, 보다 구체적인 위치·발생 시점·사진 등 참고 자료가 있다면 사실 확인에 도움이 될 수 있습니다.

귀하의 의견에 감사드립니다.${revisionSentence}`,
    인용근거: [
      '민원 원문',
      '민원 처리에 관한 법률 관련 조항 후보 — 담당자 원문 확인 필요',
      '소관 업무 관련 법령·시행규칙 후보 — 담당자 확인 필요',
    ],
    핵심포인트: [
      '민원 요지 명확화',
      '소관 부서 및 사실관계 확인 필요',
      '미확인 법령·조항의 확정적 인용 방지',
      '현장 확인 및 후속 안내 가능성 제시',
    ],
  };
}

function runMockReviewer(input: unknown): ReviewerOutput {
  const record = input as Record<string, unknown>;
  const draft = cleanText(record?.답변초안);
  const prohibited = /반드시 처리|즉시 완료|100%|무조건/.test(draft);
  const hasCaution = /확인 필요|확인해야|추가로 확인/.test(draft);

  if (prohibited || !hasCaution) {
    return {
      통과여부: '재작성',
      말투점검: '공문화된 문장 구조는 적절하나 일부 단정적 표현을 완화할 필요가 있습니다.',
      정확성점검: '사실관계와 처리 가능 여부가 확인되기 전 단정적 표현 사용을 피해야 합니다.',
      근거점검: '참고 근거가 확인 필요 상태임을 답변 본문에 명시해야 합니다.',
      수정사항: [
        '처리 완료 또는 단정 약속으로 읽힐 수 있는 표현 삭제',
        '법령 및 내부 기준은 담당자 확인 필요 문구 추가',
      ],
      최종초안: draft,
    };
  }

  return {
    통과여부: '통과',
    말투점검: '정중한 공공기관 답변 말투로 작성되었습니다.',
    정확성점검: '사실관계가 확인되지 않은 부분을 조건부·검토 표현으로 처리하였습니다.',
    근거점검: '참고 근거가 확인 필요 상태임을 명시하여 단정적 인용 가능성을 낮췄습니다.',
    수정사항: [
      '발송 전 실제 소관 부서 확인',
      '발송 전 법령 원문 및 내부 처리 기준 확인',
      '개인정보·특정 위치정보 공개 범위 점검',
    ],
    최종초안: draft,
  };
}

export async function runMockAgent(agentId: string, input: unknown): Promise<unknown> {
  await sleep(randomMockDelay());

  switch (agentId) {
    case 'classifier':
      return runMockClassifier(input);
    case 'retriever':
      return runMockRetriever(input);
    case 'lawRetriever':
      return runMockLawRetriever(input);
    case 'historyRetriever':
      return runMockHistoryRetriever(input);
    case 'drafter':
      return runMockDrafter(input);
    case 'reviewer':
      return runMockReviewer(input);
    default:
      throw new Error('정의되지 않은 에이전트입니다.');
  }
}
