/** Presentation model for a pending command-execution approval. */

import type { DesktopSuspension } from '../../shared/suspension.js';

export interface CommandApprovalView {
  /** Command as the user would read it in a terminal. */
  command: string;
  /** Shell wrapping the script (`bash -lc "<script>"` → `bash`), when any. */
  shell?: string;
  cwd?: string;
  /** Short policy reasons, one sentence each. */
  reasons: string[];
}

const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash', 'fish']);
const SHELL_SCRIPT_FLAG = /^-[a-zA-Z]*c[a-zA-Z]*$/;

function basename(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] ?? path;
}

function quoteToken(token: string): string {
  if (token === '') return "''";
  if (/^[\w@%+=:,./-]+$/.test(token)) return token;
  return `'${token.replace(/'/g, `'\\''`)}'`;
}

function asStringArray(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  return value.every((item) => typeof item === 'string')
    ? (value as string[])
    : null;
}

function reasonsFrom(rationale: string | undefined, raw: string[]): string[] {
  let text = (rationale ?? '').trim();
  const wrapped = text.match(/^Approval required to run [^(]+\(([\s\S]*)\)\s*$/);
  if (wrapped?.[1] !== undefined) text = wrapped[1];
  for (const needle of raw) {
    const at = needle ? text.indexOf(needle) : -1;
    if (at >= 0) text = text.slice(0, at);
  }
  return text
    .split(/(?<=\.)\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * Describe an approval whose arguments are a command (`argv` array or
 * `command` string); null for any other kind of tool approval.
 */
export function describeCommandApproval(
  suspension: DesktopSuspension,
): CommandApprovalView | null {
  const args = suspension.approval?.arguments;
  if (!args || typeof args !== 'object') return null;
  const record = args as Record<string, unknown>;
  const cwd =
    typeof record.cwd === 'string' && record.cwd.trim()
      ? record.cwd.trim()
      : undefined;

  const argv = asStringArray(record.argv);
  if (argv) {
    const [first = '', flag, script] = argv;
    const shellName = basename(first);
    const wrapsScript =
      SHELLS.has(shellName) &&
      flag !== undefined &&
      SHELL_SCRIPT_FLAG.test(flag) &&
      typeof script === 'string' &&
      argv.length === 3;
    return {
      command: wrapsScript ? script : argv.map(quoteToken).join(' '),
      ...(wrapsScript ? { shell: shellName } : {}),
      ...(cwd ? { cwd } : {}),
      reasons: reasonsFrom(suspension.rationale, [
        argv.join(' '),
        ...(wrapsScript ? [script] : []),
      ]),
    };
  }

  if (typeof record.command === 'string' && record.command.trim()) {
    const command = record.command.trim();
    return {
      command,
      ...(cwd ? { cwd } : {}),
      reasons: reasonsFrom(suspension.rationale, [command]),
    };
  }
  return null;
}
