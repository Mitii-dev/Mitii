import { MAX_APPROVED_COMMANDS } from "../../modules/decision-policy";

import type { GrantSurface } from "./CheckToolAgainstGrant";

export const APPROVED_COMMANDS_SLICE = "approvedCommands";

/**
 * Unique argv rows, newest last, within the grant's approved-command cap.
 * The oldest approvals fall off first so the latest one is always kept.
 */
export function capApprovedArgvRows(
  rows: ReadonlyArray<readonly string[]>,
): string[][] {
  const unique: string[][] = [];
  for (const row of rows) {
    const existing = unique.findIndex((kept) => sameArgv(kept, row));
    if (existing >= 0) unique.splice(existing, 1);
    unique.push([...row]);
  }
  return unique.slice(-MAX_APPROVED_COMMANDS);
}

export function rememberApprovedArgv(
  previous: ReadonlyArray<readonly string[]> | undefined,
  argv: readonly string[] | undefined,
): string[][] {
  const rows = [...(previous ?? [])];
  if (argv?.length) rows.push(argv);
  return capApprovedArgvRows(rows);
}

export function withRememberedApprovedCommands(
  grant: GrantSurface,
  remembered: unknown,
): GrantSurface {
  const rows = asArgvRows(remembered);
  if (rows.length === 0) return grant;
  return {
    ...grant,
    approvedCommands: capApprovedArgvRows([
      ...(grant.approvedCommands ?? []),
      ...rows,
    ]),
  };
}

export function grantHasApprovedArgv(
  grant: GrantSurface,
  argv: readonly string[] | undefined,
): boolean {
  if (!argv?.length) return false;
  return (grant.approvedCommands ?? []).some((row) => sameArgv(row, argv));
}

export function argvFromToolArgs(args: unknown): string[] | undefined {
  const argv = (args as { argv?: unknown } | undefined)?.argv;
  return Array.isArray(argv) &&
    argv.length > 0 &&
    argv.every((part) => typeof part === "string" && part.length > 0)
    ? (argv as string[])
    : undefined;
}

function asArgvRows(value: unknown): string[][] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (row): row is string[] =>
      Array.isArray(row) &&
      row.length > 0 &&
      row.every((part) => typeof part === "string" && part.length > 0),
  );
}

function sameArgv(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((part, i) => part === right[i]);
}
