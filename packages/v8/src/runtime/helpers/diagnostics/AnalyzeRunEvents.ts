import { z } from "zod";

import {
  runHealthCheckSchema,
  runHealthChecks,
  type RunHealthSignals,
  type RunHealthVerification,
} from "./RunHealthChecks";
import {
  readDeclaredOutcomes,
  readDiscoveryStop,
  readPlanRejection,
  readRunDecision,
  readRunIdentity,
  readRunVerification,
  repeatedToolCalls,
  runDecisionSchema,
  runIdentitySchema,
  runPlanRejectionSchema,
  runRepeatedToolCallSchema,
  runVerificationSchema,
  type RunDecision,
  type RunIdentity,
  type RunPlanRejection,
  type RunVerification,
} from "./RunEventsSignals";

/**
 * Pure analyzer over a session event log (one JSON event per line).
 * Attributes model turns and tool outcomes to the task that was active when
 * they happened so token burn can be compared per phase before and after a
 * change. No I/O: callers pass already-read lines.
 */

const eventSchema = z
  .object({
    type: z.string().optional(),
    at: z.string().optional(),
  })
  .passthrough();

const modelTurnSchema = z.object({
  inputTokens: z.number().optional(),
  outputTokens: z.number().optional(),
  cacheHitTokens: z.number().optional(),
  messageCount: z.number().optional(),
  compactionStages: z.array(z.string()).optional(),
});

const taskListSchema = z.object({
  activeId: z.string().optional(),
  completedCount: z.number().optional(),
  totalCount: z.number().optional(),
});

const toolCompletedSchema = z.object({
  status: z.string().optional(),
  reasonCode: z.string().optional(),
  toolName: z.string().optional(),
  summary: z.string().optional(),
  effect: z.string().optional(),
});

export const RUN_EVENTS_NO_ACTIVE_TASK = "(no active task)";

export const runEventsPhaseStatsSchema = z.object({
  taskId: z.string(),
  modelCalls: z.number().int().nonnegative(),
  inputTokens: z.number().nonnegative(),
  outputTokens: z.number().nonnegative(),
  toolCalls: z.number().int().nonnegative(),
  failedToolCalls: z.number().int().nonnegative(),
  skippedToolCalls: z.number().int().nonnegative(),
  enteredCount: z.number().int().nonnegative(),
});

export const runEventsReportSchema = z.object({
  schemaVersion: z.literal(1),
  eventCount: z.number().int().nonnegative(),
  invalidLineCount: z.number().int().nonnegative(),
  modelCalls: z.number().int().nonnegative(),
  inputTokens: z.number().nonnegative(),
  outputTokens: z.number().nonnegative(),
  totalTokens: z.number().nonnegative(),
  /** Provider prompt-cache hits summed over turns that reported them. */
  cacheHitTokens: z.number().nonnegative(),
  /** Largest message count sent on one request. */
  maxMessageCount: z.number().int().nonnegative(),
  /** Requests that followed a compaction which changed history. */
  compactedTurns: z.number().int().nonnegative(),
  toolCalls: z.number().int().nonnegative(),
  toolFailuresByReason: z.record(z.number().int().nonnegative()),
  toolSkipsByReason: z.record(z.number().int().nonnegative()),
  idempotentSkips: z.number().int().nonnegative(),
  invalidArguments: z.number().int().nonnegative(),
  suspensions: z.number().int().nonnegative(),
  runStarts: z.number().int().nonnegative(),
  /** Model and engine build from each `run_start`, in log order. */
  runIdentities: z.array(runIdentitySchema),
  /** Times a task id became active again after another task had been active. */
  taskReentries: z.number().int().nonnegative(),
  /** Identical tool calls (same tool and summary) made three or more times. */
  repeatedToolCalls: z.array(runRepeatedToolCallSchema),
  /** Routing decisions in log order, with the request-understanding vote. */
  decisions: z.array(runDecisionSchema),
  /** Plan drafts the plan gate refused, in log order. */
  planRejections: z.array(runPlanRejectionSchema),
  /** Last verification verdict in the log. */
  verification: runVerificationSchema.optional(),
  phases: z.array(runEventsPhaseStatsSchema),
  /** Pass/fail run health checks (see RunHealthChecks). */
  health: z.array(runHealthCheckSchema),
});

export type RunEventsPhaseStats = z.infer<typeof runEventsPhaseStatsSchema>;
export type RunEventsReport = z.infer<typeof runEventsReportSchema>;

function emptyPhase(taskId: string): RunEventsPhaseStats {
  return {
    taskId,
    modelCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    toolCalls: 0,
    failedToolCalls: 0,
    skippedToolCalls: 0,
    enteredCount: 0,
  };
}

function bump(record: Record<string, number>, key: string): void {
  record[key] = (record[key] ?? 0) + 1;
}

export function analyzeRunEvents(lines: readonly string[]): RunEventsReport {
  const phases = new Map<string, RunEventsPhaseStats>();
  const failuresByReason: Record<string, number> = {};
  const skipsByReason: Record<string, number> = {};
  const toolCallKeys: { toolName: string; summary: string; effect?: string }[] = [];
  const decisions: RunDecision[] = [];
  const planRejections: RunPlanRejection[] = [];
  const runIdentities: RunIdentity[] = [];
  let verification: RunVerification | undefined;
  const healthVerifications: RunHealthVerification[] = [];
  const closeouts: { answer: string; verificationStatus?: string }[] = [];
  const discoveryStops: RunHealthSignals["discoveryStops"][number][] = [];
  let runVerdict: string | undefined;
  let eventCount = 0;
  let invalidLineCount = 0;
  let modelCalls = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let cacheHitTokens = 0;
  let maxMessageCount = 0;
  let compactedTurns = 0;
  let toolCalls = 0;
  let suspensions = 0;
  let runStarts = 0;
  let taskReentries = 0;
  let idempotentSkips = 0;
  let invalidArguments = 0;
  let activeId = RUN_EVENTS_NO_ACTIVE_TASK;
  const seenActive = new Set<string>();

  const phase = (id: string): RunEventsPhaseStats => {
    let existing = phases.get(id);
    if (!existing) {
      existing = emptyPhase(id);
      phases.set(id, existing);
    }
    return existing;
  };

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed.startsWith("{")) continue;
    let json: unknown;
    try {
      json = JSON.parse(trimmed);
    } catch {
      invalidLineCount += 1;
      continue;
    }
    const parsed = eventSchema.safeParse(json);
    if (!parsed.success) {
      invalidLineCount += 1;
      continue;
    }
    eventCount += 1;
    const event = parsed.data;
    const kind =
      event.type ?? (typeof (json as { kind?: unknown }).kind === "string"
        ? ((json as { kind: string }).kind)
        : undefined);

    if (kind === "run_start") {
      runStarts += 1;
      runIdentities.push(readRunIdentity(json));
      runVerdict = undefined;
      continue;
    }
    if (kind === "run_end") {
      const answer = (json as { answer?: unknown }).answer;
      closeouts.push({
        answer: typeof answer === "string" ? answer : "",
        ...(runVerdict ? { verificationStatus: runVerdict } : {}),
      });
      runVerdict = undefined;
      continue;
    }
    if (kind === "stage_completed") {
      const stop = readDiscoveryStop(event);
      if (stop) discoveryStops.push(stop);
      const rejection = readPlanRejection(event);
      if (rejection) planRejections.push(rejection);
      continue;
    }
    if (kind === "suspended") {
      suspensions += 1;
      continue;
    }
    if (kind === "decision_made") {
      const decision = readRunDecision(event);
      if (decision) decisions.push(decision);
      continue;
    }
    if (kind === "verification_completed") {
      const read = readRunVerification(event);
      if (read) {
        verification = read;
        runVerdict = read.status;
        healthVerifications.push({
          status: read.status,
          ...(read.runnerStatus ? { runnerStatus: read.runnerStatus } : {}),
          reasonCodes: read.reasonCodes,
          declaredOutcomes: readDeclaredOutcomes(event),
        });
      }
      continue;
    }
    if (kind === "task_list_updated") {
      const list = taskListSchema.safeParse(event);
      const next = list.success ? list.data.activeId : undefined;
      const nextId = next && next.length > 0 ? next : RUN_EVENTS_NO_ACTIVE_TASK;
      if (nextId !== activeId) {
        if (nextId !== RUN_EVENTS_NO_ACTIVE_TASK) {
          if (seenActive.has(nextId)) taskReentries += 1;
          seenActive.add(nextId);
          phase(nextId).enteredCount += 1;
        }
        activeId = nextId;
      }
      continue;
    }
    if (kind === "model_turn") {
      const turn = modelTurnSchema.safeParse(event);
      const data = turn.success ? turn.data : {};
      const input = data.inputTokens ?? 0;
      const output = data.outputTokens ?? 0;
      modelCalls += 1;
      inputTokens += input;
      outputTokens += output;
      cacheHitTokens += data.cacheHitTokens ?? 0;
      maxMessageCount = Math.max(maxMessageCount, data.messageCount ?? 0);
      if ((data.compactionStages?.length ?? 0) > 0) compactedTurns += 1;
      const bucket = phase(activeId);
      bucket.modelCalls += 1;
      bucket.inputTokens += input;
      bucket.outputTokens += output;
      continue;
    }
    if (kind === "tool_completed") {
      const tool = toolCompletedSchema.safeParse(event);
      const status = tool.success ? (tool.data.status ?? "") : "";
      const reason = tool.success ? (tool.data.reasonCode ?? "") : "";
      toolCalls += 1;
      if (tool.success && tool.data.toolName) {
        toolCallKeys.push({
          toolName: tool.data.toolName,
          summary: tool.data.summary ?? "",
          ...(tool.data.effect ? { effect: tool.data.effect } : {}),
        });
      }
      const bucket = phase(activeId);
      bucket.toolCalls += 1;
      if (status === "failed" || status === "rejected") {
        bucket.failedToolCalls += 1;
        bump(failuresByReason, reason || "unspecified");
        if (reason === "invalid_arguments") invalidArguments += 1;
      } else if (status === "skipped") {
        bucket.skippedToolCalls += 1;
        bump(skipsByReason, reason || "unspecified");
        if (reason.includes("idempotent")) idempotentSkips += 1;
      }
    }
  }

  const repeated = repeatedToolCalls(toolCallKeys);
  return runEventsReportSchema.parse({
    schemaVersion: 1,
    eventCount,
    invalidLineCount,
    modelCalls,
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    cacheHitTokens,
    maxMessageCount,
    compactedTurns,
    toolCalls,
    toolFailuresByReason: failuresByReason,
    toolSkipsByReason: skipsByReason,
    idempotentSkips,
    invalidArguments,
    suspensions,
    runStarts,
    runIdentities,
    taskReentries,
    repeatedToolCalls: repeated,
    decisions,
    planRejections,
    ...(verification ? { verification } : {}),
    phases: [...phases.values()].filter((p) => p.modelCalls + p.toolCalls > 0),
    health: runHealthChecks({
      verifications: healthVerifications,
      closeouts,
      discoveryStops,
      repeatedToolCalls: repeated,
    }),
  });
}
