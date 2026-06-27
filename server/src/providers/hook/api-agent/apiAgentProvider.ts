import * as path from 'path';

import type { AgentEvent, HookProvider } from '../../../../../core/src/provider.js';
import { BASH_COMMAND_DISPLAY_MAX_LENGTH } from '../../../constants.js';
import { getApiAgentCliPath } from './apiAgentInstaller.js';
import { API_AGENT_TERMINAL_NAME_PREFIX } from './constants.js';

// ── formatToolStatus: same four tools as Claude's Read/Edit/Write/Bash cases,
// deliberately copy-compatible since the script sends the same input field
// names (file_path, command) in its tool-call JSON schema. ──

export function formatToolStatus(toolName: string, input?: unknown): string {
  const inp = (input ?? {}) as Record<string, unknown>;
  const base = (p: unknown) => (typeof p === 'string' ? path.basename(p) : '');
  switch (toolName) {
    case 'Read':
      return `Reading ${base(inp.file_path)}`;
    case 'Edit':
      return `Editing ${base(inp.file_path)}`;
    case 'Write':
      return `Writing ${base(inp.file_path)}`;
    case 'Bash': {
      const cmd = (inp.command as string) || '';
      return `Running: ${cmd.length > BASH_COMMAND_DISPLAY_MAX_LENGTH ? cmd.slice(0, BASH_COMMAND_DISPLAY_MAX_LENGTH) + '…' : cmd}`;
    }
    default:
      return `Using ${toolName}`;
  }
}

// ── normalizeHookEvent: this provider owns BOTH ends (apiAgentCli.ts is the
// only producer), so the raw POST body is designed to already match
// AgentEvent almost verbatim — normalizeHookEvent's job is purely to
// validate the discriminant + required fields per kind and reject anything
// malformed, not to translate between two different vocabularies the way
// Claude's normalizer does. ──

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

function normalizeHookEvent(
  raw: Record<string, unknown>,
): { sessionId: string; event: AgentEvent } | null {
  const sessionId = raw.session_id;
  const kind = raw.kind;
  if (typeof sessionId !== 'string' || typeof kind !== 'string') return null;

  switch (kind) {
    case 'toolStart': {
      if (typeof raw.toolId !== 'string' || typeof raw.toolName !== 'string') return null;
      return {
        sessionId,
        event: {
          kind: 'toolStart',
          toolId: raw.toolId,
          toolName: raw.toolName,
          input: isRecord(raw.input) ? raw.input : undefined,
        },
      };
    }

    case 'toolEnd': {
      if (typeof raw.toolId !== 'string') return null;
      return { sessionId, event: { kind: 'toolEnd', toolId: raw.toolId } };
    }

    case 'turnEnd':
      return { sessionId, event: { kind: 'turnEnd' } };

    case 'permissionRequest':
      return { sessionId, event: { kind: 'permissionRequest' } };

    case 'sessionStart':
      return {
        sessionId,
        event: {
          kind: 'sessionStart',
          source: typeof raw.source === 'string' ? raw.source : undefined,
          cwd: typeof raw.cwd === 'string' ? raw.cwd : undefined,
        },
      };

    case 'sessionEnd':
      return {
        sessionId,
        event: {
          kind: 'sessionEnd',
          reason: typeof raw.reason === 'string' ? raw.reason : undefined,
        },
      };

    default:
      return null;
  }
}

// ── Install/uninstall: no-ops. There's no external settings file to
// register against — the "hook" is just the script's own direct POSTs. ──

function installHooks(): Promise<void> {
  return Promise.resolve();
}

function uninstallHooks(): Promise<void> {
  return Promise.resolve();
}

function areHooksInstalled(): Promise<boolean> {
  return Promise.resolve(true);
}

function buildLaunchCommand(
  sessionId: string,
  _cwd: string,
): { command: string; args: string[]; env?: Record<string, string> } {
  return {
    command: 'node',
    args: [`"${getApiAgentCliPath()}"`, '--session-id', sessionId],
    env: { OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY ?? '' },
  };
}

// ── The provider ──

export const apiAgentProvider: HookProvider = {
  kind: 'hook',
  id: 'api-agent',
  displayName: 'API Agent (OpenRouter)',
  protocolVersion: 1,

  normalizeHookEvent,

  installHooks,
  uninstallHooks,
  areHooksInstalled,

  formatToolStatus,
  // Every tool call requires explicit user approval in the terminal — no exemptions.
  permissionExemptTools: new Set(),
  subagentToolNames: new Set(),
  readingTools: new Set(['Read']),
  terminalNamePrefix: API_AGENT_TERMINAL_NAME_PREFIX,

  buildLaunchCommand,
};
