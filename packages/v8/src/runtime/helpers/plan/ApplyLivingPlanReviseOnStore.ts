/**
 * Store-facing living revise apply (W9). Keeps turn-loop wiring thin.
 */

import type { PlanArtifact } from "../../../modules/planning";
import { TaskListPipeline, type TaskList } from "../../../modules/task-list";
import {
  boundedLivingPlanRevise,
  type BoundedLivingPlanReviseResult,
} from "./BoundedLivingPlanRevise";
import { extractChangedPathsFromToolArgs } from "../task/ExtractChangedPathsFromToolArgs";
import { carryTaskBrief } from "../campaign/CarryTaskBrief";
import { nextPhaseTitle } from "../campaign/NextPhaseTitle";
import { resolvePlanBriefPath } from "./ResolvePlanBriefPath";

export type LivingPlanStorePort = {
  getSlice: <T>(key: string) => T | undefined;
  setSlice: (key: string, value: unknown) => void;
};

/**
 * On path_out_of_scope during execute, optionally soft-revise the plan twin once.
 */
export function applyLivingPlanReviseOnPathDeny(input: {
  store: LivingPlanStorePort;
  args: unknown;
  runId?: string;
  route?: string;
}): BoundedLivingPlanReviseResult | undefined {
  if (input.route !== "execute") return undefined;

  const enabled = input.store.getSlice<boolean>("livingPlanReviseEnabled") === true;
  const plan = input.store.getSlice<PlanArtifact>("planArtifact");
  if (!plan) return undefined;

  const paths = extractChangedPathsFromToolArgs(input.args);
  const path = paths[0];
  if (!path) return undefined;

  const reviseCount =
    typeof input.store.getSlice<number>("livingPlanReviseCount") === "number"
      ? (input.store.getSlice<number>("livingPlanReviseCount") as number)
      : 0;

  const campaign = input.store.getSlice<{ activePhaseId?: string }>("campaignState");
  const result = boundedLivingPlanRevise({
    enabled,
    plan,
    reviseCount,
    signal: { kind: "path_out_of_scope", path },
    activePhaseId: campaign?.activePhaseId,
    runId: input.runId,
    plateId: plan.phases[0]?.id,
  });

  if (result.action === "bounded_revise_applied") {
    input.store.setSlice("planArtifact", result.plan);
    input.store.setSlice("livingPlanReviseCount", result.reviseCount);
    if (result.planFingerprint) {
      input.store.setSlice("planFingerprint", result.planFingerprint);
    }
    if (result.contentFingerprint) {
      input.store.setSlice("planContentFingerprint", result.contentFingerprint);
    }
    const current = input.store.getSlice<TaskList>("taskList");
    const activePhaseId = campaign?.activePhaseId;
    let nextList = current;
    if (current?.source === "plan") {
      const steps = new Map<
        string,
        {
          targetRefs: readonly string[];
          write?: readonly string[];
          actionSummary: string;
          expectedOutcome: string;
          verification?: string;
          mustRead?: readonly string[];
          affected?: readonly string[];
          likelyModify?: readonly string[];
        }
      >();
      for (const phase of result.plan.phases) {
        if (activePhaseId && phase.id !== activePhaseId) continue;
        for (const step of phase.steps) steps.set(step.id, step);
      }
      const refreshed = current.items.map((item) => {
        const step = item.sourceRef ? steps.get(item.sourceRef) : undefined;
        if (!step) return item;
        return {
          ...item,
          ...((step.write !== undefined ? step.write : step.targetRefs).length >
          0
            ? {
                write: [...(step.write !== undefined ? step.write : step.targetRefs)].slice(
                  0,
                  8,
                ),
              }
            : {}),
          actionSummary: step.actionSummary,
          doneWhen: step.expectedOutcome,
          ...(step.verification ? { verify: step.verification } : {}),
          ...(step.mustRead && step.mustRead.length > 0
            ? { mustRead: step.mustRead.slice(0, 8) }
            : {}),
          ...(step.affected && step.affected.length > 0
            ? { affected: step.affected.slice(0, 8) }
            : {}),
          ...(step.likelyModify && step.likelyModify.length > 0
            ? { likelyModify: step.likelyModify.slice(0, 8) }
            : {}),
        };
      });
      nextList = { ...current, items: refreshed };
      if (refreshed.length === 0) {
        const derived = new TaskListPipeline().deriveFromPlan(result.plan);
        if (derived.taskList) {
          nextList = {
            ...derived.taskList,
            items: derived.taskList.items.filter(
              (item) => !activePhaseId || item.phaseId === activePhaseId,
            ),
          };
        }
      }
      input.store.setSlice("taskList", nextList);
    }
    const brief = carryTaskBrief(
      nextList,
      undefined,
      nextPhaseTitle(result.plan, campaign),
      {
        objective: result.plan.objective,
        ...(activePhaseId
          ? {
              phaseName: result.plan.phases.find((phase) => phase.id === activePhaseId)
                ?.name,
            }
          : {}),
        planPath: resolvePlanBriefPath(
          input.store.getSlice<string>("savedPlanPath"),
        ),
      },
    );
    if (brief) input.store.setSlice("activePlanBrief", brief);
  } else if (result.action === "hard_drift_suspend") {
    input.store.setSlice("livingPlanHardDrift", {
      path,
      reasonCodes: result.reasonCodes,
    });
  }

  return result;
}
