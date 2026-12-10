/**
 * Durable campaign pointer: which plan phase owns the live desk.
 * Clubs plan + task-list without merging those modules.
 */

import { z } from "zod";
import type { PlanArtifact } from "../../../modules/planning";
import type { TaskList } from "../../../modules/task-list";
import { resolveActivePlanPhaseId } from "../../../modules/task-list";

export const CAMPAIGN_STATE_SCHEMA_VERSION = 1 as const;

export const campaignStateSchema = z
  .object({
    schemaVersion: z.literal(CAMPAIGN_STATE_SCHEMA_VERSION),
    /** Plan objective snapshot for host labels. */
    objective: z.string().min(1).max(500),
    /** Heavy unit currently on the desk. */
    activePhaseId: z.string().min(1).max(64),
    activePhaseName: z.string().min(1).max(120).optional(),
    completedPhaseIds: z.array(z.string().min(1).max(64)).max(24).default([]),
    /** True when live desk has open pending/active rows. */
    deskOpen: z.boolean(),
  })
  .strict();

export type CampaignState = z.infer<typeof campaignStateSchema>;

function phaseName(
  plan: PlanArtifact,
  phaseId: string,
): string | undefined {
  return plan.phases.find((phase) => phase.id === phaseId)?.name;
}

function completedPhaseIdsFromSteps(
  plan: PlanArtifact,
  completedStepIds: readonly string[],
): string[] {
  const done = new Set(completedStepIds.filter((id) => id.length > 0));
  const completed: string[] = [];
  for (const phase of plan.phases) {
    if (phase.steps.length === 0) continue;
    if (phase.steps.every((step) => done.has(step.id))) {
      completed.push(phase.id);
    }
  }
  return completed;
}

function deskHasOpenWork(taskList: TaskList | undefined): boolean {
  return Boolean(
    taskList?.items.some(
      (item) => item.status === "pending" || item.status === "active",
    ),
  );
}

/**
 * Build campaign state from plan + desk + completed step notebook.
 */
export function buildCampaignState(input: {
  plan: PlanArtifact;
  taskList?: TaskList | null;
  completedStepIds?: readonly string[];
  /** Prefer an explicit phase (e.g. after user Continue next phase). */
  preferredPhaseId?: string;
}): CampaignState | undefined {
  const completedStepIds = input.completedStepIds ?? [];
  const completedPhaseIds = completedPhaseIdsFromSteps(
    input.plan,
    completedStepIds,
  );
  const activePhaseId = resolveActivePlanPhaseId(input.plan, {
    preferredPhaseId: input.preferredPhaseId,
    completedStepIds,
  });
  if (!activePhaseId) return undefined;
  const name = phaseName(input.plan, activePhaseId);
  return campaignStateSchema.parse({
    schemaVersion: CAMPAIGN_STATE_SCHEMA_VERSION,
    objective: input.plan.objective.slice(0, 500),
    activePhaseId,
    ...(name ? { activePhaseName: name.slice(0, 120) } : {}),
    completedPhaseIds,
    deskOpen: deskHasOpenWork(input.taskList ?? undefined),
  });
}

/**
 * Advance to the next incomplete phase after the current desk drains.
 * Returns undefined when the campaign is finished.
 */
export function advanceCampaignPhase(input: {
  plan: PlanArtifact;
  current: CampaignState;
  completedStepIds?: readonly string[];
  taskList?: TaskList | null;
}): CampaignState | undefined {
  const stepIds = [
    ...new Set([
      ...(input.completedStepIds ?? []),
      ...phaseStepIds(input.plan, input.current.activePhaseId),
    ]),
  ];
  const completedPhaseIds = [
    ...new Set([
      ...input.current.completedPhaseIds,
      input.current.activePhaseId,
    ]),
  ];
  const nextId = resolveActivePlanPhaseId(input.plan, {
    completedStepIds: stepIds,
  });
  if (!nextId || nextId === input.current.activePhaseId) return undefined;
  const name = phaseName(input.plan, nextId);
  return campaignStateSchema.parse({
    schemaVersion: CAMPAIGN_STATE_SCHEMA_VERSION,
    objective: input.plan.objective.slice(0, 500),
    activePhaseId: nextId,
    ...(name ? { activePhaseName: name.slice(0, 120) } : {}),
    completedPhaseIds,
    deskOpen: deskHasOpenWork(input.taskList ?? undefined),
  });
}

function phaseStepIds(plan: PlanArtifact, phaseId: string): string[] {
  const phase = plan.phases.find((entry) => entry.id === phaseId);
  if (!phase) return [];
  return phase.steps.map((step) => step.id);
}

/** Narrow guard for store / result payloads. */
export function isCampaignState(value: unknown): value is CampaignState {
  return campaignStateSchema.safeParse(value).success;
}
