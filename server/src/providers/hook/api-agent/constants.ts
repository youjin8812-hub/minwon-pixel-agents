/**
 * API Agent (OpenRouter)-specific constants. Kept separate from
 * `server/src/constants.ts` so other providers don't pull in OpenRouter
 * specifics unless this provider is the active one.
 */

/** Output filename after esbuild compiles apiAgentCli.ts to CJS. */
export const API_AGENT_CLI_SCRIPT_NAME = 'api-agent-cli.js';

/** Default OpenRouter model id. User-configurable later; currently a passthrough string. */
export const API_AGENT_DEFAULT_MODEL = 'openai/gpt-5.5';

/** OpenRouter's OpenAI-compatible Chat Completions endpoint. */
export const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';

/** OpenRouter's OpenAI-compatible Embeddings endpoint. Confirmed live as of
 *  2026 (https://openrouter.ai/docs/api/reference/embeddings). */
export const OPENROUTER_EMBEDDINGS_URL = 'https://openrouter.ai/api/v1/embeddings';

/** Default OpenRouter embedding model id, per the official docs example. */
export const OPENROUTER_DEFAULT_EMBEDDING_MODEL = 'openai/text-embedding-3-small';

/** Terminal name prefix used when launching the API Agent script in VS Code.
 *  Used by the extension to match terminals to agents for adoption. */
export const API_AGENT_TERMINAL_NAME_PREFIX = 'API Agent';

/** Max bytes of file content echoed back to the model from a Read tool call. */
export const API_AGENT_READ_MAX_BYTES = 20_000;
