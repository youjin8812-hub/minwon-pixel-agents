import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { HOOK_SCRIPTS_DIR } from '../../../constants.js';
import { API_AGENT_CLI_SCRIPT_NAME } from './constants.js';

/** Returns the destination path for the bundled script (~/.pixel-agents/hooks/api-agent-cli.js). */
export function getApiAgentCliPath(): string {
  return path.join(os.homedir(), HOOK_SCRIPTS_DIR, API_AGENT_CLI_SCRIPT_NAME);
}

/** Copy the bundled API Agent CLI script from the extension/CLI dist dir to
 *  ~/.pixel-agents/hooks/. Unlike Claude's installer, there's no external
 *  settings file to register against — this is purely a script-copy step,
 *  called unconditionally at startup (not gated by the hooks-enabled toggle,
 *  which is conceptually Claude-specific). */
export function copyApiAgentScript(distRoot: string): void {
  const src = path.join(distRoot, 'dist', 'hooks', API_AGENT_CLI_SCRIPT_NAME);
  const dst = getApiAgentCliPath();
  const dstDir = path.dirname(dst);

  try {
    if (!fs.existsSync(dstDir)) {
      fs.mkdirSync(dstDir, { recursive: true, mode: 0o700 });
    }
    if (!fs.existsSync(src)) {
      console.warn(`[Pixel Agents] API Agent CLI script not found at ${src}`);
      return;
    }
    fs.copyFileSync(src, dst);
    fs.chmodSync(dst, 0o700);
    console.log(`[Pixel Agents] API Agent CLI script installed at ${dst}`);
  } catch (e) {
    console.error(`[Pixel Agents] Failed to copy API Agent CLI script: ${e}`);
  }
}
