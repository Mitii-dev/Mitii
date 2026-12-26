import type { PlanArtifact } from "../../../planning";

import { TASK_LIST_SCHEMA_VERSION,
  TASK_LIST_REASON,
} from "../../constants";
import { resolveMaxTasks } from "../../rules";
import type { TaskItem, TaskList, TaskListApplyResult } from "../../contracts";
import { taskListApplyResultSchema, taskListSchema } from "../../contracts";
import { isTerminalTaskStatus } from "./1-apply-update";
import {
  buildTaskItem,
  collectConcretePlanStepCandidates,
  resolveActivePlanPhaseId,
} from "./3-derive-from-plan";
import {
  isVerificationPhaseName,
  ownerPhaseIdForVerificationStep,
} from "../../helpers/PlanPhaseOrder";

/**
 * Stream unused plan steps onto the live list after earlier items complete.
 * Drops oldest done/skipped rows only when the list is at maxTasks and
 * overflow remains. Never re-adds step ids from `completedStepIds` (engine
 * notebook). Does not invent work for agent-replaced checklists.
 */
export function refillTaskListFromPlan(params: {
  current: TaskList;
  plan: PlanArtifact;
  maxTasks?: number;
  /** Durable finished plan step ids — never returned to the desk. */
  completedStepIds?: readonly string[];
}): TaskListApplyResult {
  const liveMaxTasks = resolveMaxTasks(params.maxTasks);
  if (params.current.purpose === "discovery") {
    return unchanged(params.current);
  }

  // Stay on the current phase window; advance to the next heavy unit when empty.
  const activePhaseId = resolveActivePhaseFromDesk(
    params.current,
    params.plan,
    params.completedStepIds,
  );
  let candidates = collectConcretePlanStepCandidates(params.plan, {
    phaseId: activePhaseId ?? undefined,
    completedStepIds: params.completedStepIds,
  });
  if (candidates.length === 0) {
    candidates = collectConcretePlanStepCandidates(params.plan, {
      completedStepIds: params.completedStepIds,
    });
  }
  if (candidates.length === 0) {
    return unchanged(params.current);
  }

  // Accept desks derived from any plan step (including a prior phase we just finished).
  const allPlanStepIds = new Set(
    collectConcretePlanStepCandidates(params.plan, { phaseId: null }).map(
      (candidate) => candidate.step.id,
    ),
  );
  const stillPlanDerived =
    params.current.source === "plan" ||
    params.current.items.some(
      (item) =>
        item.sourceRef !== undefined && allPlanStepIds.has(item.sourceRef),
    ) ||
    params.current.items.some(
      (item) =>
        item.phaseId !== undefined &&
        params.plan.phases.some((phase) => phase.id === item.phaseId),
    );
  if (!stillPlanDerived) {
    return unchanged(params.current);
  }

  const completed = new Set(
    (params.completedStepIds ?? []).filter((id) => id.length > 0),
  );
  const occupied = new Set(
    params.current.items
      .map((item) => item.sourceRef ?? item.id)
      .filter((id) => id.length > 0),
  );
  const unused = candidates.filter(
    (candidate) =>
      !occupied.has(candidate.step.id) && !completed.has(candidate.step.id),
  );
  if (unused.length === 0) {
    return unchanged(params.current);
  }

  const items = params.current.items.map((item) => ({ ...item }));
  let nextUnused = 0;
  while (nextUnused < unused.length) {
    if (items.length < liveMaxTasks) {
      items.push(
        buildIncomingItem(unused[nextUnused]!, items),
      );
      nextUnused += 1;
      continue;
    }
    const dropIndex = items.findIndex((item) =>
      isTerminalTaskStatus(item.status),
    );
    if (dropIndex < 0) {
      break;
    }
    items.splice(dropIndex, 1);
  }

  if (nextUnused === 0 && sameIds(params.current.items, items)) {
    return unchanged(params.current);
  }

  if (!items.some((item) => item.status === "active")) {
    const nextPending = items.find((item) => item.status === "pending");
    if (nextPending) {
      nextPending.status = "active";
    }
  }

  const taskList = taskListSchema.parse({
    schemaVersion: TASK_LIST_SCHEMA_VERSION,
    source: params.current.source,
    purpose: params.current.purpose ?? "execution",
    title: params.current.title,
    items,
  });

  return taskListApplyResultSchema.parse({
    schemaVersion: TASK_LIST_SCHEMA_VERSION,
    status: "applied",
    taskList,
    warnings: [],
    reasonCodes: [TASK_LIST_REASON.refilled, TASK_LIST_REASON.applied],
  });
}

function buildIncomingItem(
  candidate: ReturnType<typeof collectConcretePlanStepCandidates>[number],
  existing: readonly TaskItem[],
): TaskItem {
  return {
    ...buildTaskItem({
      phaseName: candidate.phase.name,
      phaseId: candidate.ownerPhaseId ?? candidate.phase.id,
      step: candidate.step,
      index: existing.length,
      existing,
    }),
    status: "pending",
  };
}

function sameIds(left: readonly TaskItem[], right: readonly TaskItem[]): boolean {
  if (left.length !== right.length) {
    return false;
  }
  return left.every((item, index) => item.id === right[index]?.id);
}

/** Infer the desk's current phase from sourceRefs still on the list. */
function resolveActivePhaseFromDesk(
  current: TaskList,
  plan: PlanArtifact,
  completedStepIds?: readonly string[],
): string | undefined {
  const openItems = current.items.filter(
    (item) => !isTerminalTaskStatus(item.status),
  );
  const openOwner = openItems.find((item) => item.phaseId)?.phaseId;
  if (openOwner) {
    const ownerPhase = plan.phases.find((phase) => phase.id === openOwner);
    if (ownerPhase && !isVerificationPhaseName(ownerPhase.name)) {
      return ownerPhase.id;
    }
  }
  const openRefs = new Set(
    openItems
      .map((item) => item.sourceRef)
      .filter((id): id is string => Boolean(id)),
  );
  if (openRefs.size > 0) {
    for (const phase of plan.phases) {
      const openSteps = phase.steps.filter((step) => openRefs.has(step.id));
      if (openSteps.length === 0) continue;
      if (isVerificationPhaseName(phase.name)) {
        const owner = ownerPhaseIdForVerificationStep(plan, openSteps[0]!);
        if (owner) return owner;
      }
      return phase.id;
    }
  }
  const doneRefs = current.items
    .filter((item) => isTerminalTaskStatus(item.status))
    .map((item) => item.sourceRef)
    .filter((id): id is string => Boolean(id));
  return resolveActivePlanPhaseId(plan, {
    completedStepIds: [...doneRefs, ...(completedStepIds ?? [])],
  });
}

function unchanged(current: TaskList): TaskListApplyResult {
  return taskListApplyResultSchema.parse({
    schemaVersion: TASK_LIST_SCHEMA_VERSION,
    status: "applied",
    taskList: current,
    warnings: [],
    reasonCodes: [TASK_LIST_REASON.unchanged],
  });
}
