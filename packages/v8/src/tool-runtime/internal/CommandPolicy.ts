import type { CommandRule } from "../../modules/decision-policy";

import type { ToolReasonCode } from "../contracts";
import { DEFAULT_ALLOWED_COMMAND_ENV } from "../defaults";
import {
  argvMatchesPrefix,
  containsShellMetacharacters,
} from "../policy";
import { isLoaderEnvName, unwrapShellCommand } from "./ShellWrapperPolicy";

export class CommandPolicyError extends Error {
  public readonly reasonCode: ToolReasonCode;

  constructor(reasonCode: ToolReasonCode, message: string) {
    super(message);
    this.name = "CommandPolicyError";
    this.reasonCode = reasonCode;
  }
}

export interface ValidatedCommand {
  argv: string[];
  env: Record<string, string>;
  matchedPrefix: string;
}

/**
 * Validates an argv-form command against grant commandRules.
 * Rejects shell metacharacters and ambiguous string construction.
 */
export function validateReadonlyCommand(params: {
  argv: unknown;
  commandRules: readonly CommandRule[] | undefined;
  allowShellMetacharacters?: boolean;
  /**
   * Exact argv lists the user approved for this call. An exact match skips the
   * prefix / metacharacter / package-manager checks — the user decided.
   */
  approvedCommands?: ReadonlyArray<readonly string[]>;
}): ValidatedCommand {
  if (!Array.isArray(params.argv) || params.argv.length === 0) {
    throw new CommandPolicyError(
      "invalid_arguments",
      "Command argv must be a non-empty string array.",
    );
  }

  const argv: string[] = [];
  for (const part of params.argv) {
    if (typeof part !== "string" || part.length === 0) {
      throw new CommandPolicyError(
        "invalid_arguments",
        "Each argv element must be a non-empty string.",
      );
    }
    if (part.includes("\0")) {
      throw new CommandPolicyError(
        "command_injection",
        "Command argv contains a null byte.",
      );
    }
    argv.push(part);
  }

  if (isUserApprovedArgv(argv, params.approvedCommands)) {
    return {
      argv,
      matchedPrefix: USER_APPROVED_COMMAND_MARKER,
      env: commandEnv(),
    };
  }

  const rules = params.commandRules ?? [];
  if (rules.length === 0) {
    throw new CommandPolicyError(
      "command_not_allowed",
      "No commandRules are granted for process execution.",
    );
  }

  let matched: CommandRule | undefined;
  let matchedPrefix: string | undefined;
  const allowedPrefixes: string[] = [];
  for (const rule of rules) {
    for (const prefix of rule.prefixes) {
      allowedPrefixes.push(prefix);
      if (!matched && argvMatchesPrefix(argv, prefix)) {
        matched = rule;
        matchedPrefix = prefix;
      }
    }
  }

  if (!matched || !matchedPrefix) {
    const preview = allowedPrefixes.slice(0, 24).join(", ");
    const more =
      allowedPrefixes.length > 24
        ? ` (+${allowedPrefixes.length - 24} more)`
        : "";
    throw new CommandPolicyError(
      "command_not_allowed",
      `Command is not covered by granted prefixes: ${argv.join(" ")}. ` +
        `Allowed prefixes: ${preview || "(none)"}${more}. ` +
        "Use an argv-only command starting with an allowed prefix (no shell).",
    );
  }

  const allowMeta =
    params.allowShellMetacharacters === true ||
    matched.allowShellMetacharacters === true;

  if (!allowMeta) {
    for (const part of argv) {
      if (containsShellMetacharacters(part)) {
        throw new CommandPolicyError(
          "command_injection",
          `Command argument contains shell metacharacters: "${part}"`,
        );
      }
    }
  }

  assertShellWrapperInnerAllowed(argv, rules);
  rejectUnsafePackageManagerMutation(argv);

  return { argv, matchedPrefix, env: commandEnv() };
}

function coveredByRules(
  argv: readonly string[],
  rules: readonly CommandRule[],
): boolean {
  return rules.some((rule) =>
    rule.prefixes.some((prefix) => argvMatchesPrefix(argv, prefix)),
  );
}

/**
 * An interpreter `-c` call runs an inner program the argv does not name; that
 * program must be covered by the same granted prefixes, or the interpreter's
 * own prefix would open every command.
 */
function assertShellWrapperInnerAllowed(
  argv: readonly string[],
  rules: readonly CommandRule[],
): void {
  const unwrapped = unwrapShellCommand(argv);
  if (!unwrapped) return;
  if ("malformed" in unwrapped) {
    throw new CommandPolicyError(
      "command_not_allowed",
      `Shell wrapper refused: ${unwrapped.malformed}.`,
    );
  }
  for (const step of unwrapped.inner) {
    const hijack = step.assignedEnv.find(isLoaderEnvName);
    if (hijack) {
      throw new CommandPolicyError(
        "command_not_allowed",
        `Shell wrapper sets ${hijack}, which changes how programs load or resolve.`,
      );
    }
    if (!coveredByRules(step.argv, rules)) {
      throw new CommandPolicyError(
        "command_not_allowed",
        `Shell wrapper runs "${step.argv.join(" ")}", which is not covered by granted prefixes.`,
      );
    }
  }
}

/** `matchedPrefix` reported when the user approved this exact argv. */
export const USER_APPROVED_COMMAND_MARKER = "(user-approved)";

function isUserApprovedArgv(
  argv: readonly string[],
  approved: ReadonlyArray<readonly string[]> | undefined,
): boolean {
  return (approved ?? []).some(
    (candidate) =>
      candidate.length === argv.length &&
      candidate.every((part, index) => part === argv[index]),
  );
}

function commandEnv(): Record<string, string> {
  return {
    ...pickAllowedEnv(process.env),
    // Always set for Node module-load / fixture servers during verify.
    MITII_NO_LISTEN: process.env.MITII_NO_LISTEN?.trim() || "1",
  };
}

/**
 * Prefix grants such as "npm", "pnpm", and "yarn" are broad enough for
 * normal verification (`npm test`, `pnpm run build`, `yarn lint`). Keep
 * irreversible dependency remediation out of tool execution even when the
 * model has a mutating command grant and the host approved the call.
 */
function rejectUnsafePackageManagerMutation(argv: readonly string[]): void {
  const manager = argv[0];
  if (
    manager !== "npm" &&
    manager !== "pnpm" &&
    manager !== "yarn" &&
    manager !== "bun"
  ) {
    return;
  }

  const subcommands = argv
    .slice(1)
    .filter((part) => !part.startsWith("-"))
    .map((part) => part.toLowerCase());
  const first = subcommands[0];
  const second = subcommands[1];
  const hasForce =
    argv.includes("--force") ||
    argv.includes("-f") ||
    argv.some((part) => part.toLowerCase() === "--legacy-peer-deps");

  if (manager === "npm" && first === "audit" && second === "fix") {
    throw new CommandPolicyError(
      "command_not_allowed",
      "Refusing to run npm audit fix. Preview and patch dependency changes explicitly; forced audit remediation is not allowed.",
    );
  }

  const dependencyMutationCommands = new Set([
    "add",
    "dedupe",
    "install",
    "i",
    "remove",
    "rm",
    "uninstall",
    "unlink",
    "up",
    "update",
    "upgrade",
  ]);

  if (first && dependencyMutationCommands.has(first) && hasForce) {
    throw new CommandPolicyError(
      "command_not_allowed",
      `Refusing to run forced dependency mutation: ${argv.join(" ")}.`,
    );
  }
}

export function pickAllowedEnv(
  source: NodeJS.ProcessEnv,
  allowList: readonly string[] = DEFAULT_ALLOWED_COMMAND_ENV,
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const key of allowList) {
    const value = source[key];
    if (typeof value === "string" && value.length > 0) {
      env[key] = value;
    }
  }
  return env;
}

export function validateNetworkHost(params: {
  url: string;
  networkHosts: readonly string[] | undefined;
}): { host: string } {
  let parsed: URL;
  try {
    parsed = new URL(params.url);
  } catch {
    throw new CommandPolicyError(
      "invalid_arguments",
      `Invalid URL: "${params.url}"`,
    );
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new CommandPolicyError(
      "network_not_allowed",
      `Unsupported URL protocol: "${parsed.protocol}"`,
    );
  }

  const allowed = params.networkHosts ?? [];
  if (allowed.length === 0) {
    throw new CommandPolicyError(
      "network_not_allowed",
      "No networkHosts are granted.",
    );
  }

  const host = parsed.hostname.toLowerCase();
  const ok = allowed.some((entry) => {
    const normalized = entry.toLowerCase();
    return host === normalized || host.endsWith(`.${normalized}`);
  });

  if (!ok) {
    throw new CommandPolicyError(
      "network_not_allowed",
      `Host "${host}" is not in granted networkHosts.`,
    );
  }

  return { host };
}
