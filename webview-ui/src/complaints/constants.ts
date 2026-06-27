// Constants for the browser-only complaint-drafting feature. Kept separate
// from webview-ui/src/constants.ts since this is a self-contained domain.

/** Offset for complaint-character ids, far away from real session-based
 * agent ids and from the negative subagent id range, to avoid collisions
 * in OfficeState.characters (a single Map shared by every character kind). */
export const COMPLAINT_AGENT_ID_BASE = 1_000_000;

export const MAX_CONCURRENCY_DEFAULT = 4;
export const MAX_CONCURRENCY_LIMIT = 8;

export const MOCK_AGENT_DELAY_MIN_MS = 700;
export const MOCK_AGENT_DELAY_MAX_MS = 1200;
export const SUPERVISOR_HANDOFF_DELAY_MS = 200;

export const DEFAULT_MODEL = 'nvidia/nemotron-3-super-120b-a12b';

export const MODEL_PRESETS = [
  'nvidia/nemotron-3-super-120b-a12b',
  'google/gemma-4-31b-it',
  'microsoft/phi-4',
  'meta-llama/llama-4-maverick',
  'mistralai/mistral-small-3.2-24b-instruct',
  'qwen/qwen3.5-plus-02-15',
  'google/gemini-2.5-flash',
];

export const OPENROUTER_CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions';
export const OPENROUTER_MODELS_URL = 'https://openrouter.ai/api/v1/models';
export const OPENROUTER_REQUEST_TITLE = 'Pixel Agents Civil Complaint Office';

export const OPENROUTER_TIMEOUT_MS = 45_000;
export const MAX_RETRIES_ON_PARSE_FAILURE = 1;
export const MAX_RETRIES_ON_TRANSPORT_ERROR = 1;

export const MAX_UPLOAD_ROWS = 500;

export const REVISION_MAX_COUNT_DEFAULT = 1;

/** Role names that should render the existing "reading" sprite animation
 * (everything else, notably 'drafter', falls through to typing). Registered
 * additively into the shared tool-name taxonomy by characterBinding.ts. */
export const COMPLAINT_READING_ROLE_NAMES = [
  'supervisor',
  'classifier',
  'retriever',
  'lawRetriever',
  'historyRetriever',
  'reviewer',
];

export const COMPLAINT_VISIBLE_ROLE_IDS = [
  'classifier',
  'retriever',
  'drafter',
  'reviewer',
] as const;
export type ComplaintVisibleRoleId = (typeof COMPLAINT_VISIBLE_ROLE_IDS)[number];

export const KOREAN_ERRORS = {
  missingApiKey: 'OpenRouter API Key가 입력되지 않았습니다.',
  invalidApiKey: '올바르지 않은 API Key입니다.',
  connectionFailed: 'OpenRouter 연결에 실패했습니다.',
  modelUnavailable: '선택한 모델을 사용할 수 없습니다.',
  timeout: '요청 시간이 초과되었습니다.',
  cancelled: '요청이 취소되었습니다.',
  emptyResponse: '모델 응답이 비어 있습니다.',
  invalidJson: 'JSON 응답 형식이 올바르지 않습니다.',
  quotaExceeded: 'OpenRouter 사용 한도 또는 결제 상태를 확인해 주세요.',
  cyclicWorkflow: '워크플로에 순환 의존성이 있습니다.',
  upstreamFailed: '선행 에이전트 실행에 실패했습니다.',
  missingContentColumn: '민원 내용 컬럼을 선택해 주세요.',
  noDataRows: '파일에서 처리할 데이터를 찾지 못했습니다.',
  unsupportedFile: '지원하지 않는 파일 형식입니다.',
  unknownAgent: '존재하지 않는 에이전트입니다.',
  duplicateNode: '워크플로에 중복된 노드 ID가 있습니다.',
} as const;
