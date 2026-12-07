import type { PlanArtifact } from "../../../planning";

import { TASK_LIST_SCHEMA_VERSION,
  TASK_LIST_REASON,
} from "../../constants";
import {
  DEFAULT_MAX_TASK_DETAIL_CHARS,
  DEFAULT_MAX_TASK_PATHS,
  DEFAULT_MAX_TASK_TITLE_CHARS,
} from "../../defaults";
import { resolveMaxTasks, TASK_LIST_POLICY } from "../../rules";
import type { TaskItem, TaskListApplyResult } from "../../contracts";
import { taskListApplyResultSchema, taskListSchema } from "../../contracts";
import { clipTaskTitle } from "./1-apply-update";

/**
 * Compact a PlanArtifact into a live working list.
 * Prefers executable work phases; when those exist, discovery is omitted.
 * Falls back to discovery-only steps only when no preferred work exists.
 * Only concrete file-scoped steps become live checklist rows (empty is OK).
 * Does not execute or mark completion.
 */
export function deriveTaskListFromPlan(
  plan: PlanArtifact,
  maxTasks?: number,
): TaskListApplyResult {
  const liveMaxTasks = resolveMaxTasks(maxTasks);
  const selected = collectConcretePlanStepCandidates(plan).slice(0, liveMaxTasks);
  const items: TaskItem[] = [];
  for (const { phase, step } of selected) {
    const item = buildTaskItem({
      phaseName: phase.name,
      step,
      index: items.length,
      existing: items,
    });
    // Prefer an empty list over package-wide / objective-only placeholders.
    if (!isConcreteDisplayItem(item, step.targetRefs)) {
      continue;
    }
    items.push(item);
  }

  // Re-stamp active after filtering (first concrete item only).
  for (const [index, item] of items.entries()) {
    item.status = index === 0 ? "active" : "pending";
  }

  if (items.length === 0) {
    return taskListApplyResultSchema.parse({
      schemaVersion: TASK_LIST_SCHEMA_VERSION,
      status: "rejected",
      warnings: [
        "Plan did not contain concrete file-scoped tasks for the live checklist.",
      ],
      reasonCodes: [TASK_LIST_REASON.empty, TASK_LIST_REASON.invalid],
    });
  }

  const taskList = taskListSchema.parse({
    schemaVersion: TASK_LIST_SCHEMA_VERSION,
    source: "plan",
    purpose: "execution",
    title: plan.objective.slice(0, DEFAULT_MAX_TASK_TITLE_CHARS),
    items,
  });

  return taskListApplyResultSchema.parse({
    schemaVersion: TASK_LIST_SCHEMA_VERSION,
    status: "applied",
    taskList,
    warnings: [],
    reasonCodes: [TASK_LIST_REASON.derived, TASK_LIST_REASON.applied],
  });
}

/**
 * Skill playbook / when-to-use bullets are not executable work items.
 */
function isProcessMetaStep(intent: string, actionSummary?: string): boolean {
  const text = `${intent} ${actionSummary ?? ""}`.trim();
  return TASK_LIST_POLICY.processMetaStep.test(text);
}

function isConcreteDisplayItem(
  item: TaskItem,
  targetRefs: readonly string[],
): boolean {
  const hint = `${item.title} ${item.detail ?? ""} ${targetRefs.join(" ")}`;
  return TASK_LIST_POLICY.concreteDisplayHint.test(hint);
}

/**
 * Pick the active heavy unit (phase) for the live desk.
 * Prefers Change/Verify/Implement work phases; skips empty/meta-only phases.
 */
export function resolveActivePlanPhaseId(
  plan: PlanArtifact,
  options?: {
    /** Prefer this phase when it still has unused concrete steps. */
    preferredPhaseId?: string;
    /** Step ids already finished — used to advance to the next phase. */
    completedStepIds?: readonly string[];
  },
): string | undefined {
  const completed = new Set(
    (options?.completedStepIds ?? []).filter((id) => id.length > 0),
  );
  const phasesWithWork = plan.phases.filter((phase) =>
    phase.steps.some((step) => {
      if (completed.has(step.id)) return false;
      if (isProcessMetaStep(step.intent, step.actionSummary)) return false;
      const preview = buildTaskItem({
        phaseName: phase.name,
        step,
        index: 0,
        existing: [],
      });
      return isConcreteDisplayItem(preview, step.targetRefs);
    }),
  );
  if (phasesWithWork.length === 0) return undefined;
  if (options?.preferredPhaseId) {
    const hit = phasesWithWork.find(
      (phase) => phase.id === options.preferredPhaseId,
    );
    if (hit) return hit.id;
  }
  const preferred = phasesWithWork.find((phase) =>
    TASK_LIST_POLICY.preferredPhaseNames.test(phase.name.trim()),
  );
  return (preferred ?? phasesWithWork[0])?.id;
}

/**
 * Ordered concrete plan steps for the live checklist.
 * Default: **one active phase only** (heavy unit). Pass `phaseId: null` for
 * the legacy full-plan flatten (tests / refill overflow across phases).
 */
export function collectConcretePlanStepCandidates(
  plan: PlanArtifact,
  options?: {
    phaseId?: string | null;
    completedStepIds?: readonly string[];
  },
): PlanStepCandidate[] {
  const preferred: PlanStepCandidate[] = [];
  const deferred: PlanStepCandidate[] = [];

  const activePhaseId =
    options?.phaseId === null
      ? undefined
      : (options?.phaseId ??
        resolveActivePlanPhaseId(plan, {
          completedStepIds: options?.completedStepIds,
        }));

  for (const phase of plan.phases) {
    if (activePhaseId && phase.id !== activePhaseId) continue;
    for (const step of phase.steps) {
      if (isProcessMetaStep(step.intent, step.actionSummary)) {
        continue;
      }
      const candidate = { phase, step };
      const preview = buildTaskItem({
        phaseName: phase.name,
        step,
        index: 0,
        existing: [],
      });
      if (!isConcreteDisplayItem(preview, step.targetRefs)) {
        continue;
      }
      if (isPreferredStep(phase.name, step.intent)) {
        preferred.push(candidate);
      } else {
        deferred.push(candidate);
      }
    }
  }

  return preferred.length > 0 ? preferred : deferred;
}

export type PlanStepCandidate = {
  phase: PlanArtifact["phases"][number];
  step: PlanArtifact["phases"][number]["steps"][number];
};

function isPreferredStep(phaseName: string, intent: string): boolean {
  if (TASK_LIST_POLICY.preferredPhaseNames.test(phaseName.trim())) {
    return true;
  }
  return (
    !TASK_LIST_POLICY.deferredPhaseNames.test(phaseName.trim()) &&
    !TASK_LIST_POLICY.deferredIntent.test(intent.trim())
  );
}

export function buildTaskItem(params: {
  phaseName: string;
  step: PlanArtifact["phases"][number]["steps"][number];
  index: number;
  existing: readonly TaskItem[];
}): TaskItem {
  // Titles are intent-only — phase labels stay on the plan, not the live desk.
  const rawTitle = stripProcessPhasePrefix(
    params.step.intent.trim() || params.phaseName,
  );
  const pathHint = params.step.targetRefs[0];
  const withPath =
    pathHint &&
    /\.\w{1,16}$/.test(pathHint) &&
    !rawTitle.includes(pathHint) &&
    !rawTitle.includes(basename(pathHint))
      ? `${rawTitle} ${basename(pathHint)}`
      : rawTitle;
  const title = clipTaskTitle(withPath).title.slice(0, DEFAULT_MAX_TASK_TITLE_CHARS);
  const detailParts = [
    params.step.targetRefs.length > 0
      ? `Scope: ${params.step.targetRefs.slice(0, DEFAULT_MAX_TASK_PATHS).join(", ")}`
      : undefined,
    params.step.actionSummary,
  ].filter(Boolean);
  const write = uniquePaths(params.step.targetRefs).slice(0, DEFAULT_MAX_TASK_PATHS);
  const writeSet = new Set(write);
  const mustRead = uniquePaths(params.step.mustRead ?? [])
    .filter((path) => !writeSet.has(path))
    .slice(0, DEFAULT_MAX_TASK_PATHS);
  const affected = uniquePaths(params.step.affected ?? [])
    .filter((path) => !writeSet.has(path) && !mustRead.includes(path))
    .slice(0, DEFAULT_MAX_TASK_PATHS);
  return {
    id: uniqueId(params.step.id || `task-${params.index + 1}`, params.existing),
    title: title.trim() || `Step ${params.index + 1}`,
    // First derived item starts active so mutating tools can auto-advance.
    status: params.index === 0 ? "active" : "pending",
    ...(detailParts.length > 0
      ? {
          detail: detailParts
            .join(" - ")
            .slice(0, DEFAULT_MAX_TASK_DETAIL_CHARS),
        }
      : {}),
    sourceRef: params.step.id,
    ...(write.length > 0 ? { write } : {}),
    ...(mustRead.length > 0 ? { mustRead } : {}),
    ...(affected.length > 0 ? { affected } : {}),
  };
}

/**
 * Drop Discover/Change/Verify-style prefixes if a host or older derive path
 * still stamped them — live titles must name work, not process labels.
 */
function stripProcessPhasePrefix(intent: string): string {
  const stripped = intent.replace(
    /^(?:discover|change|verify|implement|fix|build|explore|investigate)\s*:\s*/i,
    "",
  );
  return stripped.trim().length > 0 ? stripped.trim() : intent;
}

function basename(path: string): string {
  const normalized = path.replace(/\\/g, "/");
  const parts = normalized.split("/");
  return parts[parts.length - 1] || path;
}

function uniquePaths(paths: readonly string[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const path of paths) {
    const normalized = path.trim();
    if (normalized.length === 0 || seen.has(normalized)) {
      continue;
    }
    seen.add(normalized);
    unique.push(normalized);
  }
  return unique;
}

function uniqueId(raw: string, existing: readonly TaskItem[]): string {
  const base = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56) || "task";
  if (!existing.some((item) => item.id === base)) {
    return base;
  }
  let suffix = 2;
  while (existing.some((item) => item.id === `${base}-${suffix}`)) {
    suffix += 1;
  }
  return `${base}-${suffix}`;
}
