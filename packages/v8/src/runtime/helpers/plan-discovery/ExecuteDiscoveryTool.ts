/**
 * Execute one discovery tool call and classify the result kind.
 */

import type { ModelToolCall } from "../../../modules/model-gateway";
import type { DiscoveryObservation } from "../../../modules/planning";
import type { GrantSurface } from "../../tools/CheckToolAgainstGrant";
import type { RuntimeToolExecutorPort } from "../../ports/RuntimeToolExecutorPort";
import { summarizeToolCall } from "../tool-recovery";
import { continueTruncatedDiscoveryRead } from "./continueTruncatedDiscoveryRead";
import {
  isPlanningDiscoveryHelper,
  runPlanningDiscoveryHelper,
} from "./planningDiscoveryHelperTools";
import { isDigLoopReadReason } from "./PlanDiscoveryQuality";
import { DISCOVERY_PRECISION_TOOLS } from "./BuildReadonlyDiscoveryGrant";

export type DiscoveryToolKind =
  | "read"
  | "search"
  | "list"
  | "check"
  | "helper"
  | "precision"
  | "other";

export type DiscoveryToolExecution = {
  kind: DiscoveryToolKind;
  path?: string;
  queryRef?: string;
  command?: string;
  toolId?: string;
  outputText: string;
};

export async function executeDiscoveryTool(params: {
  call: ModelToolCall;
  tools: RuntimeToolExecutorPort;
  grant: GrantSurface;
  invocationId: string;
  observation?: DiscoveryObservation;
}): Promise<DiscoveryToolExecution> {
  if (isPlanningDiscoveryHelper(params.call.name) && params.observation) {
    if (params.call.name === "continue_file_read") {
      const continued = await continueObservedTruncatedReads({
        observation: params.observation,
        tools: params.tools,
        grant: params.grant,
        invocationId: params.invocationId,
      });
      return {
        kind: "helper",
        outputText: JSON.stringify({ continued }),
      };
    }
    return {
      kind: "helper",
      outputText: runPlanningDiscoveryHelper(
        params.call.name,
        params.observation,
      ),
    };
  }

  let args: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(params.call.arguments) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      args = parsed as Record<string, unknown>;
    }
  } catch {
    args = {};
  }

  const repeatedPath = alreadyFullyRead(
    params.call.name,
    args,
    params.observation,
  );
  if (repeatedPath) {
    return {
      kind: "other",
      path: repeatedPath,
      outputText: `already read in full during this research pass: ${repeatedPath}. Read a different file or search instead.`,
    };
  }

  const result = await params.tools.execute({
    toolId: params.call.name,
    args,
    grant: params.grant,
    invocationId: params.invocationId,
  });

  const path =
    typeof args.path === "string"
      ? args.path
      : Array.isArray(args.paths) && typeof args.paths[0] === "string"
        ? args.paths[0]
        : undefined;
  const queryRef =
    typeof args.pattern === "string"
      ? args.pattern
      : typeof args.query === "string"
        ? args.query
        : undefined;
  const command =
    typeof args.command === "string"
      ? args.command
      : Array.isArray(args.argv)
        ? args.argv.map(String).join(" ")
        : undefined;

  const outputText = result.ok
    ? stringifyOutput(result.output)
    : `error:${result.reasonCode ?? "tool_failed"}`;

  if (
    params.call.name === "read_file" ||
    params.call.name === "read_many_files" ||
    params.call.name === "file_metadata"
  ) {
    return { kind: "read", path, outputText };
  }
  if (
    params.call.name === "search_files" ||
    params.call.name === "structural_search" ||
    params.call.name === "glob_files"
  ) {
    return { kind: "search", path, queryRef, outputText };
  }
  if (
    params.call.name === "list_directory" ||
    params.call.name === "directory_tree"
  ) {
    return { kind: "list", path, outputText };
  }
  if (params.call.name === "run_readonly_command") {
    return { kind: "check", command, outputText };
  }
  if ((DISCOVERY_PRECISION_TOOLS as readonly string[]).includes(params.call.name)) {
    return { kind: "precision", path, toolId: params.call.name, outputText };
  }
  return { kind: "other", path, outputText };
}

const RANGE_ARGS = ["offset", "startLine", "start_line", "endLine", "end_line", "limit", "range"];

/** A whole-file read of a path this pass already read completely adds nothing. */
function alreadyFullyRead(
  toolName: string,
  args: Record<string, unknown>,
  observation: DiscoveryObservation | undefined,
): string | undefined {
  if (toolName !== "read_file" || !observation) return undefined;
  if (RANGE_ARGS.some((key) => args[key] !== undefined)) return undefined;
  const path = typeof args.path === "string" ? args.path.trim() : "";
  if (!path) return undefined;
  const prior = (observation.filesRead ?? []).find(
    (file) =>
      file.path === path && !file.truncated && isDigLoopReadReason(file.reason),
  );
  return prior ? path : undefined;
}

export function recordDiscoveryDryRunCheck(params: {
  observation: DiscoveryObservation;
  reasonCodes: string[];
  command?: string;
  ok: boolean;
  outputPreview: string;
}): void {
  const command = (params.command ?? "run_readonly_command").slice(0, 300);
  const kind = inferDiscoveryVerificationKind(command);
  const reason = params.ok
    ? `dry_run_ok:${command}`.slice(0, 500)
    : `dry_run_soft_fail:${command} — ${params.outputPreview}`.slice(0, 500);

  params.observation.verificationHints = [
    ...(params.observation.verificationHints ?? []).filter(
      (hint) => hint.command !== command,
    ),
    { kind, command, reason },
  ].slice(0, 16);

  params.observation.notes = [
    ...(params.observation.notes ?? []),
    (params.ok
      ? `dry_run_ok:${command}`
      : `dry_run_soft_fail:${command}`
    ).slice(0, 500),
  ].slice(0, 16);

  params.reasonCodes.push(
    params.ok
      ? "discovery_dry_run_check_ok"
      : "discovery_dry_run_check_soft_fail",
  );
}

/**
 * Tool name plus the arguments that tell one call from another (query, path,
 * paths, line range), so repeats are only counted for identical calls.
 */
export function summarizeDiscoveryToolArgs(call: ModelToolCall): string {
  try {
    const parsed = JSON.parse(call.arguments) as Record<string, unknown>;
    const detailed = summarizeToolCall(call.name, parsed)?.trim();
    if (detailed && !detailed.startsWith("args=")) {
      return `${call.name} ${detailed}`.slice(0, 500);
    }
    const path =
      typeof parsed.path === "string"
        ? parsed.path
        : typeof parsed.pattern === "string"
          ? parsed.pattern
          : typeof parsed.query === "string"
            ? parsed.query
            : typeof parsed.command === "string"
              ? parsed.command
              : undefined;
    return path ? `${call.name} ${path}` : call.name;
  } catch {
    return call.name;
  }
}

function inferDiscoveryVerificationKind(
  command: string | undefined,
): "test" | "typecheck" | "lint" | "manual" | "unknown" {
  const text = (command ?? "").toLowerCase();
  if (/\b(test|vitest|jest|pytest|mocha|ava)\b/.test(text)) return "test";
  if (/\b(tsc|typecheck|type-check|typescript)\b/.test(text)) return "typecheck";
  if (/\b(lint|eslint|ruff|flake8|clippy)\b/.test(text)) return "lint";
  if (/\b(build|compile)\b/.test(text)) return "manual";
  return "unknown";
}

async function continueObservedTruncatedReads(params: {
  observation: DiscoveryObservation;
  tools: RuntimeToolExecutorPort;
  grant: GrantSurface;
  invocationId: string;
}): Promise<string[]> {
  const pending = (params.observation.filesRead ?? []).filter(
    (file) => file.truncated && typeof file.nextStartLine === "number",
  );
  const continued: string[] = [];
  for (const [index, file] of pending.slice(0, 4).entries()) {
    const ok = await continueTruncatedDiscoveryRead({
      observation: params.observation,
      path: file.path,
      nextStartLine: file.nextStartLine ?? 1,
      tools: params.tools,
      grant: params.grant,
      invocationId: `${params.invocationId}_${index + 1}`,
      reason: file.reason,
    });
    if (ok) continued.push(file.path);
  }
  return continued;
}

function stringifyOutput(value: unknown): string {
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
