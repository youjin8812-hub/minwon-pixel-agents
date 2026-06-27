/**
 * Provider registry: re-exports all bundled providers.
 *
 * Adding a new CLI provider:
 *   1. Create `server/src/providers/hook/<cli>/<cli>.ts` implementing HookProvider.
 *      (File-based and stream-based provider types will land when the first such
 *       provider ships.)
 *   2. Add an export line below.
 *
 * The adapter (VS Code extension, standalone CLI, etc.) imports from here rather
 * than reaching into each provider directory directly.
 */

import type { HookProvider } from '../../../core/src/provider.js';
import { apiAgentProvider } from './hook/api-agent/apiAgentProvider.js';
import { claudeProvider } from './hook/claude/claude.js';

export { copyApiAgentScript } from './hook/api-agent/apiAgentInstaller.js';
export { apiAgentProvider } from './hook/api-agent/apiAgentProvider.js';
export { claudeProvider } from './hook/claude/claude.js';
export { copyHookScript } from './hook/claude/claudeHookInstaller.js';

/** Lookup table for provider selection at agent-launch time (`+Agent` picker). */
export const hookProviders: Record<string, HookProvider> = {
  [claudeProvider.id]: claudeProvider,
  [apiAgentProvider.id]: apiAgentProvider,
};

export function getHookProvider(id: string): HookProvider | undefined {
  return hookProviders[id];
}
