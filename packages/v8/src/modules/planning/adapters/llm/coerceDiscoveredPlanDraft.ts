/**
 * Normalize common free-form draft JSON shapes into DiscoveredPlanDraft.
 * Providers without structured-output often emit kind/title/detail instead of
 * phaseHint/intent/actionSummary — without coercion Plan hollow-clarifies.
 */

import {
  discoveredPlanDraftSchema,
  type DiscoveredPlanDraft,
} from "../../contracts";
import { DISCOVERED_PLAN_POLICY, PLAN_STEP_PATH_LIMITS } from "../../rules";

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const out: string[] = [];
  for (const item of value) {
    const direct = asString(item);
    if (direct) {
      out.push(direct);
      continue;
    }
    const record = asRecord(item);
    const nested =
      asString(record?.question) ??
      asString(record?.text) ??
      asString(record?.prompt);
    if (nested) {
      out.push(nested);
    }
  }
  return out;
}

function phaseHintFrom(value: unknown): "change" | "verify" | undefined {
  const raw = asString(value)?.toLowerCase();
  if (!raw) {
    return undefined;
  }
  if (
    raw === "change" ||
    raw === "implement" ||
    raw === "edit" ||
    raw === "build"
  ) {
    return "change";
  }
  if (raw === "verify" || raw === "test" || raw === "check" || raw === "qa") {
    return "verify";
  }
  if (/verify|test|check|qa/.test(raw)) {
    return "verify";
  }
  if (/change|implement|edit|build|fix|phase\s*\d/.test(raw)) {
    return "change";
  }
  // Free-form phaseHint like "multi-phase implementation plan" → change.
  if (raw.length > 0) {
    return "change";
  }
  return undefined;
}

function looksLikeStep(record: Record<string, unknown>): boolean {
  return Boolean(
    asString(record.intent) ||
      asString(record.title) ||
      asString(record.description) ||
      asString(record.detail) ||
      asString(record.actionSummary) ||
      asString(record.kind) ||
      asString(record.type) ||
      asString(record.phaseHint) ||
      asString(record.phase) ||
      (typeof record.phase === "number" && Number.isFinite(record.phase)),
  );
}

function coerceStep(raw: unknown): Record<string, unknown> | undefined {
  const step = asRecord(raw);
  if (!step) {
    return undefined;
  }

  const phaseHint =
    phaseHintFrom(step.kind) ??
    phaseHintFrom(step.type) ??
    phaseHintFrom(step.phaseHint) ??
    phaseHintFrom(step.phase) ??
    (Array.isArray(step.commands) && step.commands.length > 0
      ? "verify"
      : "change");

  const description =
    asString(step.actionSummary) ??
    asString(step.detail) ??
    asString(step.description) ??
    asString(step.rationale);

  const phaseLabel =
    asString(step.phase) ??
    (typeof step.phase === "number" ? `Phase ${step.phase}` : undefined);

  const intent =
    asString(step.intent) ??
    asString(step.title) ??
    asString(step.name) ??
    asString(step.summary) ??
    phaseLabel ??
    (description ? description.slice(0, 120) : undefined);

  const actionSummary = description ?? intent;
  const expectedOutcome =
    asString(step.expectedOutcome) ??
    asString(step.outcome) ??
    asString(step.rationale) ??
    actionSummary;
  const targetRefs = asStringArray(step.targetRefs).slice(
    0,
    PLAN_STEP_PATH_LIMITS.draftPaths,
  );
  const write = Array.isArray(step.write)
    ? asStringArray(step.write).slice(0, PLAN_STEP_PATH_LIMITS.draftPaths)
    : undefined;
  const mustRead = asStringArray(step.mustRead).slice(
    0,
    PLAN_STEP_PATH_LIMITS.mustRead,
  );
  const verification = asString(step.verification);
  const expectedExit =
    typeof step.expectedExit === "number" &&
    Number.isInteger(step.expectedExit) &&
    step.expectedExit >= 0 &&
    step.expectedExit <= 255
      ? step.expectedExit
      : undefined;
  const expectOutput = asString(step.expectOutput);

  if (!intent || !actionSummary || !expectedOutcome) {
    return undefined;
  }
  return {
    phaseHint,
    intent: intent.slice(0, 1_000),
    actionSummary: actionSummary.slice(0, 4_000),
    targetRefs,
    ...(write !== undefined ? { write } : {}),
    ...(mustRead.length > 0 ? { mustRead } : {}),
    expectedOutcome: expectedOutcome.slice(0, 2_000),
    ...(verification ? { verification: verification.slice(0, 1_000) } : {}),
    ...(expectedExit !== undefined ? { expectedExit } : {}),
    ...(expectOutput ? { expectOutput: expectOutput.slice(0, 300) } : {}),
  };
}

function stepLikeArray(value: unknown): unknown[] {
  if (!Array.isArray(value) || value.length === 0) {
    return [];
  }
  return value.filter((item) => {
    const record = asRecord(item);
    return Boolean(record && looksLikeStep(record));
  });
}

/**
 * Split a prose actionSummary that embeds "Change N — … Verify N: …" rows.
 */
function splitProseActionSummary(
  prose: string,
  fallbackRefs: string[],
): unknown[] {
  // Prefer Change/Verify markers only — splitting on "Phase N" eats the
  // "Change N — Phase N …" prefix common in discovery prose.
  const parts = prose
    .split(/(?=\b(?:Change|Verify)\s+\d+\s*[—\-:.]|\b(?:Change|Verify)\s*[—\-:.])/i)
    .map((part) => part.trim())
    .filter((part) => part.length >= 12);
  if (parts.length < 2) {
    return [];
  }
  return parts.map((part) => {
    const isVerify = /^\s*verify\b/i.test(part);
    return {
      type: isVerify ? "verify" : "change",
      intent: part.slice(0, 120),
      description: part,
      targetRefs: fallbackRefs,
      expectedOutcome: part.slice(0, 200),
    };
  });
}

/** Candidate step lists in preference order (first non-empty wins when coercible). */
function candidateStepLists(root: Record<string, unknown>): unknown[][] {
  const lists: unknown[][] = [];
  const push = (value: unknown) => {
    const list = stepLikeArray(value);
    if (list.length > 0) {
      lists.push(list);
    } else if (Array.isArray(value) && value.length > 0) {
      // Keep raw arrays (e.g. description-only rows) for coerceStep fallbacks.
      lists.push(value);
    }
  };

  push(root.steps);
  const nestedPlan = asRecord(root.plan);
  if (nestedPlan) {
    push(nestedPlan.steps);
  }
  for (const key of [
    "actionSummary",
    "actions",
    "tasks",
    "items",
    "phases",
  ] as const) {
    push(root[key]);
  }

  const prose = asString(root.actionSummary);
  if (prose) {
    const split = splitProseActionSummary(
      prose,
      asStringArray(root.targetRefs),
    );
    if (split.length > 0) {
      lists.push(split);
    }
  }

  if (looksLikeStep(root)) {
    lists.push([root]);
  }
  return lists;
}

/**
 * Best-effort coerce of model JSON into a schema-valid DiscoveredPlanDraft.
 * Accepts `{ steps:[...] }` or a top-level step array (common free-form shape).
 */
export function coerceDiscoveredPlanDraft(
  value: unknown,
): DiscoveredPlanDraft | undefined {
  // Providers often emit a raw step array; object-only parse used to keep the
  // last `{...}` only and collapse multi-phase plans into a single Verify.
  if (Array.isArray(value)) {
    return coerceDiscoveredPlanDraft({ steps: value });
  }

  const root = asRecord(value);
  if (!root) {
    return undefined;
  }

  let steps: Record<string, unknown>[] = [];
  for (const rawSteps of candidateStepLists(root)) {
    const coerced = rawSteps
      .map(coerceStep)
      .filter((step): step is Record<string, unknown> => Boolean(step));
    if (coerced.length > 0) {
      steps = coerced;
      break;
    }
  }

  // Last resort: root prose with a non-string actionSummary stripped.
  if (steps.length === 0 && looksLikeStep(root)) {
    const asOne = coerceStep({
      ...root,
      actionSummary: asString(root.actionSummary),
    });
    if (asOne) {
      steps = [asOne];
    }
  }

  // Schema + policy share the same cap; slice before parse so 11-row
  // actionSummary arrays (common DeepSeek shape) still coerce.
  steps = steps.slice(0, DISCOVERED_PLAN_POLICY.maxSteps);
  if (steps.length === 0) {
    return undefined;
  }

  const objective =
    asString(root.objective) ??
    asString(root.summary) ??
    asString(root.intent);
  const openQuestions = asStringArray(root.openQuestions).slice(0, 12);
  const findings = asStringArray(root.findings).slice(0, 16);
  const proposedStructure =
    asString(root.proposedStructure) ??
    asString(root.targetStructure) ??
    asString(root.structure);
  const rules = asStringArray(root.rules).slice(0, 16);
  const outputShape =
    asString(root.outputShape) ??
    asString(root.jsonShape) ??
    asString(root.contract);
  const outOfScope = asStringArray(root.outOfScope ?? root.out_of_scope).slice(
    0,
    12,
  );
  const flowMermaid =
    asString(root.flowMermaid) ??
    asString(root.mermaid) ??
    asString(root.flow);
  const verificationBlock = asRecord(root.verification);
  const verificationCommands = asStringArray(
    root.verificationCommands ??
      verificationBlock?.commands ??
      root.commands,
  ).slice(0, 12);

  try {
    return discoveredPlanDraftSchema.parse({
      ...(objective ? { objective: objective.slice(0, 2_000) } : {}),
      ...(findings.length > 0 ? { findings } : {}),
      ...(proposedStructure
        ? { proposedStructure: proposedStructure.slice(0, 4_000) }
        : {}),
      ...(rules.length > 0 ? { rules } : {}),
      ...(outputShape ? { outputShape: outputShape.slice(0, 4_000) } : {}),
      ...(outOfScope.length > 0 ? { outOfScope } : {}),
      ...(flowMermaid ? { flowMermaid: flowMermaid.slice(0, 4_000) } : {}),
      ...(verificationCommands.length > 0 ? { verificationCommands } : {}),
      ...(openQuestions.length > 0 ? { openQuestions } : {}),
      steps,
    });
  } catch {
    return undefined;
  }
}
