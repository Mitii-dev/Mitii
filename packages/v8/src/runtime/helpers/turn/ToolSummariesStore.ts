import type { TurnLoopSketch } from "../../flow/steps/10-TurnLoop";
import type { ToolInvocationRecord } from "../tool-journal";
import {
  extractProcessExitCode,
  processVerifyExcerpt,
  recordToolSummary,
} from "./TurnLoopToolEventHelpers";

type ToolSummaryRow = NonNullable<TurnLoopSketch["toolSummaries"]>[number];

type SliceStore = {
  getSlice<T>(key: string): T | undefined;
  setSlice(key: string, value: unknown): void;
};

/** Store slice that keeps per-call summaries next to `toolJournal`. */
export const TOOL_SUMMARIES_SLICE = "toolSummaries";

/**
 * Summaries (command text, exit code, output excerpt) recorded by earlier
 * turn loops of this run, so evidence survives approval resumes.
 */
export function restoreToolSummaries(store: SliceStore): ToolSummaryRow[] {
  const rows = store.getSlice<ToolSummaryRow[]>(TOOL_SUMMARIES_SLICE);
  return Array.isArray(rows) ? rows.map((row) => ({ ...row })) : [];
}

/**
 * A call approved on resume runs outside the turn loop: overwrite its
 * `pending_approval` summary with the real result so finish can score it.
 */
export function settleApprovedToolSummary(
  slices: Record<string, unknown>,
  params: {
    invocationId: string;
    toolId: string;
    ok: boolean;
    summary?: string;
    output: unknown;
    outputPreview?: string;
    reasonCode?: string;
  },
): void {
  const journal = Array.isArray(slices.toolJournal)
    ? (slices.toolJournal as ToolInvocationRecord[])
    : [];
  if (!journal.some((row) => row.invocationId === params.invocationId)) {
    const now = new Date().toISOString();
    // Distinct key: an approved run must never satisfy a later idempotent replay.
    const key = `${params.toolId}::approved::${params.invocationId}`;
    slices.toolJournal = [
      ...journal,
      {
        invocationId: params.invocationId,
        toolId: params.toolId,
        idempotencyKey: key,
        status: params.ok ? "succeeded" : "failed",
        inputHash: key,
        effectClass: "external",
        startedAt: now,
        finishedAt: now,
      } satisfies ToolInvocationRecord,
    ];
  }
  const rows = Array.isArray(slices[TOOL_SUMMARIES_SLICE])
    ? (slices[TOOL_SUMMARIES_SLICE] as ToolSummaryRow[]).map((row) => ({ ...row }))
    : [];
  const outputExcerpt = processVerifyExcerpt(params.output);
  const exitCode = extractProcessExitCode(params.output);
  const existing = rows.find((row) => row.invocationId === params.invocationId);
  if (existing?.reasonCode === "pending_approval") delete existing.reasonCode;
  recordToolSummary(rows, params.invocationId, {
    ...(params.summary ? { summary: params.summary } : {}),
    ...(params.reasonCode ? { reasonCode: params.reasonCode.slice(0, 80) } : {}),
    ...(params.outputPreview ? { outputPreview: params.outputPreview } : {}),
    ...(outputExcerpt ? { outputExcerpt } : {}),
    ...(typeof exitCode === "number" ? { exitCode } : {}),
  });
  slices[TOOL_SUMMARIES_SLICE] = rows;
}

/** Persist the journal and its summaries together; summaries without a journal row are dropped. */
export function persistToolJournal(
  store: SliceStore,
  journal: readonly ToolInvocationRecord[],
  summaries: readonly ToolSummaryRow[],
): void {
  const ids = new Set(journal.map((row) => row.invocationId));
  store.setSlice("toolJournal", journal);
  store.setSlice(
    TOOL_SUMMARIES_SLICE,
    summaries.filter((row) => ids.has(row.invocationId)),
  );
}
