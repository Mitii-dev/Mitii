import { z } from "zod";

/**
 * Readers for the run-explaining events in a session log: routing votes,
 * the verification verdict, and identical tool calls repeated in a loop.
 */

export const REPEATED_TOOL_CALL_MIN = 3;
export const REPEATED_TOOL_CALLS_MAX = 10;

export const runRepeatedToolCallSchema = z.object({
  toolName: z.string(),
  summary: z.string(),
  count: z.number().int().positive(),
  /** Tool effect class from the event (`read`, `mutate`, ...), when logged. */
  effect: z.string().optional(),
});

export const runDecisionSchema = z.object({
  route: z.string(),
  taskBand: z.string().optional(),
  taskSizeSource: z.string().optional(),
  primaryTaskIntent: z.string().optional(),
  directionFallback: z.boolean().optional(),
});

export const runVerificationSchema = z.object({
  status: z.string(),
  reasonCodes: z.array(z.string()),
  runnerStatus: z.string().optional(),
  /** `command → outcome` for each declared plan verify command. */
  declaredChecks: z.array(z.string()),
});

/** Model and engine build a host wrote on `run_start` (all optional). */
export const runIdentitySchema = z.object({
  model: z.string().optional(),
  provider: z.string().optional(),
  providerHost: z.string().optional(),
  engineVersion: z.string().optional(),
  engineCommit: z.string().optional(),
  engineDirty: z.boolean().optional(),
});

export type RunIdentity = z.infer<typeof runIdentitySchema>;

const RUN_IDENTITY_KEYS = [
  "model",
  "provider",
  "providerHost",
  "engineVersion",
  "engineCommit",
  "engineDirty",
] as const;

export function readRunIdentity(event: unknown): RunIdentity {
  if (!event || typeof event !== "object") return {};
  const source = event as Record<string, unknown>;
  const identity: Record<string, unknown> = {};
  for (const key of RUN_IDENTITY_KEYS) {
    const value = source[key];
    if (key === "engineDirty" ? typeof value === "boolean" : typeof value === "string" && value.length > 0) {
      identity[key] = value;
    }
  }
  return runIdentitySchema.parse(identity);
}

export type RunRepeatedToolCall = z.infer<typeof runRepeatedToolCallSchema>;
export type RunDecision = z.infer<typeof runDecisionSchema>;
export type RunVerification = z.infer<typeof runVerificationSchema>;

const decisionEventSchema = z.object({
  route: z.string(),
  taskBand: z.string().optional(),
  taskSizeSource: z.string().optional(),
  direction: z
    .object({
      primaryTaskIntent: z.string().optional(),
      fallback: z.boolean().optional(),
    })
    .passthrough()
    .optional(),
});

const verificationEventSchema = z.object({
  status: z.string(),
  reasonCodes: z.array(z.string()).optional(),
  runnerStatus: z.string().optional(),
  declaredChecks: z
    .array(z.object({ command: z.string(), outcome: z.string() }).passthrough())
    .optional(),
});

export function readRunDecision(event: unknown): RunDecision | undefined {
  const parsed = decisionEventSchema.safeParse(event);
  if (!parsed.success) return undefined;
  const { route, taskBand, taskSizeSource, direction } = parsed.data;
  return {
    route,
    ...(taskBand ? { taskBand } : {}),
    ...(taskSizeSource ? { taskSizeSource } : {}),
    ...(direction?.primaryTaskIntent
      ? { primaryTaskIntent: direction.primaryTaskIntent }
      : {}),
    ...(typeof direction?.fallback === "boolean"
      ? { directionFallback: direction.fallback }
      : {}),
  };
}

export function readRunVerification(event: unknown): RunVerification | undefined {
  const parsed = verificationEventSchema.safeParse(event);
  if (!parsed.success) return undefined;
  const { status, reasonCodes, runnerStatus, declaredChecks } = parsed.data;
  return {
    status,
    reasonCodes: reasonCodes ?? [],
    ...(runnerStatus ? { runnerStatus } : {}),
    declaredChecks: (declaredChecks ?? []).map(
      (check) => `${check.command} → ${check.outcome}`,
    ),
  };
}

/** Raw outcome of each declared plan verify command on a verdict event. */
export function readDeclaredOutcomes(event: unknown): string[] {
  const parsed = verificationEventSchema.safeParse(event);
  if (!parsed.success) return [];
  return (parsed.data.declaredChecks ?? []).map((check) => check.outcome);
}

const discoveryStopEventSchema = z.object({
  stage: z.literal("discovery"),
  discoveryStop: z.object({
    reasonCode: z.string(),
    modelTurns: z.number(),
  }),
});

/** Why discovery stopped, from a `stage_completed` event for stage `discovery`. */
export function readDiscoveryStop(
  event: unknown,
): { reasonCode: string; modelTurns: number } | undefined {
  const parsed = discoveryStopEventSchema.safeParse(event);
  return parsed.success ? parsed.data.discoveryStop : undefined;
}

export const runPlanRejectionSchema = z.object({
  reasonCode: z.string(),
  qualityCodes: z.array(z.string()),
  concreteTargets: z.number(),
});

export type RunPlanRejection = z.infer<typeof runPlanRejectionSchema>;

const planRejectionEventSchema = z.object({
  stage: z.literal("plan_ready"),
  planRejection: runPlanRejectionSchema,
});

/** Why the plan gate refused a draft, from a `stage_completed` event for stage `plan_ready`. */
export function readPlanRejection(event: unknown): RunPlanRejection | undefined {
  const parsed = planRejectionEventSchema.safeParse(event);
  return parsed.success ? parsed.data.planRejection : undefined;
}

/** Tool calls with the same tool and summary seen at least three times, most first. */
export function repeatedToolCalls(
  calls: readonly { toolName: string; summary: string; effect?: string }[],
): RunRepeatedToolCall[] {
  const counts = new Map<string, RunRepeatedToolCall>();
  for (const call of calls) {
    const summary = call.summary.trim().replace(/\s+/g, " ");
    const key = `${call.toolName}\u0000${summary}`;
    const existing = counts.get(key);
    if (existing) existing.count += 1;
    else {
      counts.set(key, {
        toolName: call.toolName,
        summary,
        count: 1,
        ...(call.effect ? { effect: call.effect } : {}),
      });
    }
  }
  return [...counts.values()]
    .filter((entry) => entry.count >= REPEATED_TOOL_CALL_MIN)
    .sort((a, b) => b.count - a.count)
    .slice(0, REPEATED_TOOL_CALLS_MAX);
}
