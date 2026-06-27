import type { OpenRouterTool } from '../providers/hook/api-agent/openrouterClient.js';
import type { RoleAgentDefinition } from './types.js';

/** Tool used to force structured output from a sub-agent call (tool_choice
 *  pins the model to exactly this function — no free-text parsing needed). */
function resultTool(
  name: string,
  description: string,
  properties: Record<string, unknown>,
  required: string[],
): OpenRouterTool {
  return {
    type: 'function',
    function: {
      name,
      description,
      parameters: { type: 'object', properties, required, additionalProperties: false },
    },
  };
}

/** Shared by legal_verifier/quality_reviewer — the only two sub-agents that
 *  may trigger a send_to loopback per the source spec's diagram (V->L/W,
 *  Q->T/W). Optional: omitted when the agent has no revision request. */
const SEND_TO_PROPERTY = {
  sendTo: {
    type: 'object',
    description: '다른 역할에 보완/수정을 요청해야 할 때만 채운다. 문제가 없으면 생략.',
    properties: {
      target: { type: 'string', enum: ['search', 'drafting'] },
      reason: { type: 'string' },
    },
    required: ['target', 'reason'],
  },
};

export const ROLE_AGENT_DEFINITIONS: RoleAgentDefinition[] = [
  {
    role: 'classification',
    displayName: '분류',
    isLead: true,
    subAgents: [
      {
        name: 'classifier',
        systemPrompt:
          '당신은 민원 분류 담당자입니다. 주어진 민원 본문(개인정보는 이미 마스킹됨)을 읽고 ' +
          '요구사항·유형·분야·긴급도를 분류하세요. 사실관계를 추측하지 말고 본문에 드러난 내용만 근거로 삼으세요.',
        resultTool: resultTool(
          'submit_classification',
          '민원 분류 결과 제출',
          {
            type: { type: 'string', description: '민원 유형 (예: 소음, 도로, 환경 등)' },
            field: { type: 'string', description: '관련 분야' },
            urgency: { type: 'string', enum: ['낮음', '보통', '높음'] },
            summary: { type: 'string', description: '한 문장 요약' },
          },
          ['type', 'field', 'urgency', 'summary'],
        ),
      },
      {
        name: 'jurisdiction',
        systemPrompt:
          '당신은 소관 부서 판단 담당자입니다. 분류 결과를 보고 어느 부서·기관이 처리해야 하는지, ' +
          '타 기관 이송이나 부서 간 협조가 필요한지 판단하세요. 확신이 없으면 후보를 여러 개 제시하고 ' +
          '"확인 필요"로 표시하세요 — 단정하지 마세요.',
        resultTool: resultTool(
          'submit_jurisdiction',
          '소관 부서 판단 결과 제출',
          {
            department: { type: 'string' },
            needsTransfer: { type: 'boolean' },
            confidence: { type: 'string', enum: ['확실', '확인 필요'] },
            notes: { type: 'string' },
          },
          ['department', 'needsTransfer', 'confidence', 'notes'],
        ),
      },
    ],
  },
  {
    role: 'search',
    displayName: '검색·조회',
    isLead: false,
    subAgents: [
      {
        name: 'precedent_retriever',
        systemPrompt:
          '당신은 유사 민원 비교 담당자입니다. 검색된 과거 유사 민원 목록(쟁점 비교용, 답변 없음)을 보고 ' +
          '공통 쟁점을 정리하세요. 이 자료는 법적 근거나 모범답안이 아니라 분류·쟁점 파악용일 뿐입니다 — ' +
          '과거 사례의 결론을 현재 민원의 답변으로 그대로 가져오지 마세요.',
        resultTool: resultTool(
          'submit_precedents',
          '유사민원 비교 결과 제출',
          {
            commonIssues: { type: 'array', items: { type: 'string' } },
            summary: { type: 'string' },
          },
          ['commonIssues', 'summary'],
        ),
      },
      {
        name: 'legal_researcher',
        systemPrompt:
          '당신은 법률 근거 조사 담당자입니다. 제공된 knowledge/ 검색 결과에서만 근거를 추출하세요. ' +
          '검색 결과가 비어 있거나 관련성이 낮으면 조문을 추측하지 말고 confirmed=false, ' +
          'legalBasis="미확인"으로 응답하세요. 이 규칙은 절대 어기지 마세요.',
        resultTool: resultTool(
          'submit_legal_basis',
          '법률 근거 조사 결과 제출',
          {
            legalBasis: { type: 'string' },
            confirmed: {
              type: 'boolean',
              description: 'knowledge/ 검색 결과로 실제 확인된 근거인가',
            },
          },
          ['legalBasis', 'confirmed'],
        ),
      },
    ],
  },
  {
    role: 'drafting',
    displayName: '작성',
    isLead: false,
    subAgents: [
      {
        name: 'draft_writer',
        systemPrompt:
          '당신은 답변 초안 작성 담당자입니다. 분류·소관·유사민원·법률근거·위험 점검 결과를 바탕으로 ' +
          '답변 초안을 작성하세요. legalBasis가 "미확인"이면 그 사실을 초안에 명시하고 조문을 임의로 ' +
          '채우지 마세요. 결론을 먼저 제시하고 후속 절차를 안내하세요.',
        resultTool: resultTool('submit_draft', '답변 초안 제출', { draft: { type: 'string' } }, [
          'draft',
        ]),
      },
      {
        name: 'citizen_communication',
        systemPrompt:
          '당신은 민원 소통 문체 담당자입니다. 작성된 초안을 쉬운 표현, 결론 우선, 친절한 어조로 ' +
          '다듬으세요. 사실관계나 법적 근거 내용 자체는 바꾸지 말고 문체만 정리하세요.',
        resultTool: resultTool(
          'submit_communication_style',
          '문체 정리 결과 제출',
          { revisedDraft: { type: 'string' }, styleNotes: { type: 'string' } },
          ['revisedDraft', 'styleNotes'],
        ),
      },
    ],
  },
  {
    role: 'review',
    displayName: '검수',
    isLead: false,
    subAgents: [
      {
        name: 'legal_verifier',
        systemPrompt:
          '당신은 법률 검수 담당자입니다. 초안의 법령·조문·수치·권한 표현이 legalBasis 검색 결과와 ' +
          '일치하는지 검증하세요. legalBasis가 "미확인"인데 초안이 구체적 조문을 단정하고 있다면 반드시 ' +
          '문제로 표시하고, search 역할(법률근거 재조사)에 sendTo로 보완을 요청하세요.',
        resultTool: resultTool(
          'submit_legal_verification',
          '법률 검수 결과 제출',
          {
            verified: { type: 'boolean' },
            issues: { type: 'array', items: { type: 'string' } },
            ...SEND_TO_PROPERTY,
          },
          ['verified', 'issues'],
        ),
      },
      {
        name: 'quality_reviewer',
        systemPrompt:
          '당신은 품질 검수 담당자입니다. 초안의 완결성·논리성·친절성·개인정보 보호를 검수하세요. ' +
          '문체 문제는 drafting 역할에 sendTo로 수정을 요청하고, 누락된 내용이 있으면 그 사실을 issues에 ' +
          '명시하세요.',
        resultTool: resultTool(
          'submit_quality_review',
          '품질 검수 결과 제출',
          {
            passed: { type: 'boolean' },
            issues: { type: 'array', items: { type: 'string' } },
            ...SEND_TO_PROPERTY,
          },
          ['passed', 'issues'],
        ),
      },
      {
        name: 'risk_checker',
        systemPrompt:
          '당신은 위험 점검 담당자입니다. 사실관계·개인정보 노출·권리구제 절차 안내 누락·처리기한·' +
          '최신성 위험을 점검하세요. 비공개 처리된 민원신청번호가 초안에 그대로 노출되어 있는지도 ' +
          '반드시 확인하세요.',
        resultTool: resultTool(
          'submit_risk_check',
          '위험 점검 결과 제출',
          { risks: { type: 'array', items: { type: 'string' } } },
          ['risks'],
        ),
      },
    ],
  },
];

export function getRoleAgentDefinition(role: string): RoleAgentDefinition | undefined {
  return ROLE_AGENT_DEFINITIONS.find((r) => r.role === role);
}
