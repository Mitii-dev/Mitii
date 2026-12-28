import type { TurnLoopSketch } from "../../flow/steps/10-TurnLoop";
import { commandVerifyExcerpt } from "../task/CommandVerifyExcerpt";
import {
  DEFAULT_TOOL_RESULT_CONTENT_CHARS,
  TOOL_MESSAGE_ENVELOPE_CHARS,
  budgetToolOutputForModel,
  clipString,
} from "../tool-serialize";

export function recordToolSummary(
  rows: NonNullable<TurnLoopSketch["toolSummaries"]>,
  invocationId: string,
  patch: {
    summary?: string;
    reasonCode?: string;
    outputPreview?: string;
    outputExcerpt?: string;
    exitCode?: number;
  },
): void {
  const existing = rows.find((row) => row.invocationId === invocationId);
  if (existing) {
    if (patch.summary) existing.summary = patch.summary;
    if (patch.reasonCode) existing.reasonCode = patch.reasonCode;
    if (patch.outputPreview) existing.outputPreview = patch.outputPreview;
    if (patch.outputExcerpt) existing.outputExcerpt = patch.outputExcerpt;
    if (typeof patch.exitCode === "number") existing.exitCode = patch.exitCode;
    return;
  }
  rows.push({
    invocationId,
    ...(patch.summary ? { summary: patch.summary } : {}),
    ...(patch.reasonCode ? { reasonCode: patch.reasonCode } : {}),
    ...(patch.outputPreview ? { outputPreview: patch.outputPreview } : {}),
    ...(patch.outputExcerpt ? { outputExcerpt: patch.outputExcerpt } : {}),
    ...(typeof patch.exitCode === "number" ? { exitCode: patch.exitCode } : {}),
  });
}

/** Verify excerpt for the finish journal; compact preview stays UI-only. */
export function processVerifyExcerpt(output: unknown): string | undefined {
  return commandVerifyExcerpt(output);
}

/**
 * Compact preview for usage/leftover sketches.
 * Process tools put exitCode/argv first so truncation cannot drop the verdict.
 */
export function previewToolOutput(
  output: unknown,
  reason: string | undefined,
  ok: boolean,
): string | undefined {
  if (!ok && reason?.trim()) {
    return rejectionPreview(output, reason.trim()).slice(0, 1_000);
  }
  const processPreview = compactProcessOutputPreview(output);
  if (processPreview) return processPreview;
  if (typeof output === "string" && output.trim()) {
    return output.trim().slice(0, 240);
  }
  if (output == null) return undefined;
  try {
    return JSON.stringify(output).slice(0, 240);
  } catch {
    return undefined;
  }
}

/**
 * A rejected call's reason, the first line of its message, and the head of the
 * rejected patch when the tool named one.
 */
function rejectionPreview(output: unknown, reason: string): string {
  const record =
    output !== null && typeof output === "object"
      ? (output as { issues?: unknown; rejectedPatch?: unknown })
      : {};
  const issue = Array.isArray(record.issues)
    ? String(record.issues[0] ?? "").split("\n")[0]?.trim().slice(0, 400)
    : undefined;
  const patch = record.rejectedPatch as
    | { index?: number; of?: number; path?: string; line?: number; oldTextHead?: string; newTextHead?: string }
    | undefined;
  const head =
    patch && typeof patch.path === "string"
      ? `patch ${patch.index ?? 1}/${patch.of ?? 1} ${patch.path}${patch.line ? `:${patch.line}` : ""} old=${JSON.stringify((patch.oldTextHead ?? "").slice(0, 120))} new=${JSON.stringify((patch.newTextHead ?? "").slice(0, 120))}`
      : undefined;
  return [issue && issue !== reason ? `${reason}: ${issue}` : reason, head]
    .filter(Boolean)
    .join(" · ");
}

/** First-class exitCode for process tool payloads (authoritative). */
export function extractProcessExitCode(output: unknown): number | undefined {
  if (!output || typeof output !== "object") return undefined;
  const exitCode = (output as { exitCode?: unknown }).exitCode;
  return typeof exitCode === "number" ? exitCode : undefined;
}

export function compactProcessOutputPreview(
  output: unknown,
): string | undefined {
  if (!output || typeof output !== "object") return undefined;
  const record = output as {
    argv?: unknown;
    exitCode?: unknown;
    stdout?: unknown;
    stderr?: unknown;
  };
  const hasExit = typeof record.exitCode === "number";
  const argv = Array.isArray(record.argv)
    ? record.argv.filter((part): part is string => typeof part === "string")
    : [];
  if (!hasExit && argv.length === 0) return undefined;

  const stderr = typeof record.stderr === "string" ? record.stderr : "";
  const stdout = typeof record.stdout === "string" ? record.stdout : "";
  const hintLine =
    [...stderr.split("\n"), ...stdout.split("\n")].find(
      (line) => line.trim().length > 0,
    )?.trim() ?? "";

  // exitCode first — leftover verify must survive a 240-char slice.
  const envelope: Record<string, unknown> = {};
  if (hasExit) envelope.exitCode = record.exitCode;
  if (argv.length > 0) envelope.argv = argv;
  if (hintLine) envelope.hint = hintLine.slice(0, 120);
  try {
    return JSON.stringify(envelope).slice(0, 240);
  } catch {
    return undefined;
  }
}

/**
 * The tool message the model reads. Output is budgeted field by field
 * (`budgetToolOutputForModel`) to `maxContentChars`, so JSON stays valid; an
 * output that still overflows is sent as a clipped preview.
 */
export function formatToolMessageContent(
  output: unknown,
  meta: { ok: boolean; reason?: string; status: string; note?: string },
  maxContentChars: number = DEFAULT_TOOL_RESULT_CONTENT_CHARS,
): string {
  if (typeof output === "string" && output.trim().length > 0) {
    const clipped = clipString(output, maxContentChars).text;
    return meta.note ? `[${meta.note}]\n${clipped}` : clipped;
  }
  const envelope = {
    ok: meta.ok,
    status: meta.status,
    ...(meta.reason ? { reason: meta.reason } : {}),
    ...(meta.note ? { note: meta.note } : {}),
  };
  try {
    if (output === undefined) return JSON.stringify(envelope);
    const budgeted = budgetToolOutputForModel(output, maxContentChars);
    const message = JSON.stringify({
      ...envelope,
      output: budgeted.output,
      ...(budgeted.truncated ? { outputTruncatedForModel: true } : {}),
    });
    if (message.length <= maxContentChars + TOOL_MESSAGE_ENVELOPE_CHARS) {
      return message;
    }
    return JSON.stringify({
      ...envelope,
      outputPreview: clipString(JSON.stringify(output), maxContentChars).text,
      outputTruncatedForModel: true,
    });
  } catch {
    return JSON.stringify({
      ok: meta.ok,
      status: meta.status,
      reason: meta.reason ?? "unserializable_output",
    });
  }
}

export function parseRecoveredArgs(raw: string): unknown {
  if (!raw || !raw.trim()) return {};
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return { raw };
  }
}
