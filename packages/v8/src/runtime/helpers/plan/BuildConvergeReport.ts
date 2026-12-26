/**
 * W10 / D22 — deterministic read-only converge vs plan twin.
 * Appends suggested openQuestions / gapTasks for the host; never mutates code.
 */

import type { PlanArtifact } from "../../../modules/planning";
import type { TaskList } from "../../../modules/task-list";
import type { CampaignState } from "../campaign/CampaignState";
import { extractPlanWriteTargets } from "../replate/ExtractPlanWriteTargets";
import { buildPlanContentFingerprint } from "./BuildPlanContentFingerprint";
import {
  convergeReportSchema,
  type ConvergeGap,
  type ConvergeReport,
} from "../../contracts/output/ConvergeReport";
import type { RuntimeVerifySketch } from "../../contracts/output/RuntimeRunResult";

const SKIP_PHASE_NAME =
  /^(discover|explore|investigate|clarify|research)$/i;

function normalizePath(p: string): string {
  return p.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "");
}

function isUnder(path: string, root: string): boolean {
  const p = normalizePath(path);
  const r = normalizePath(root);
  return p === r || p.startsWith(`${r}/`);
}

function pathTouched(
  target: string,
  changedFiles: readonly string[],
): boolean {
  const t = normalizePath(target);
  return changedFiles.some((file) => {
    const f = normalizePath(file);
    return isUnder(f, t) || isUnder(t, f);
  });
}

function isSkipPhase(name: string): boolean {
  return SKIP_PHASE_NAME.test(name.trim());
}

export type BuildConvergeReportInput = {
  plan?: PlanArtifact;
  completedPlanStepIds?: readonly string[];
  campaign?: CampaignState | null;
  taskList?: TaskList;
  changedFiles?: readonly string[];
  verify?: RuntimeVerifySketch;
  /** When false (ask/plan), skip. Default true for agent finish. */
  enabled?: boolean;
  /** Open execution checklist still has work. */
  deskOpen?: boolean;
  /** Verify-repair desk sealed — skip. */
  verifyRepairDesk?: boolean;
  /** Campaign still has an active phase. */
  campaignActive?: boolean;
};

/**
 * Compare finished execute evidence against the plan twin.
 */
export function buildConvergeReport(
  input: BuildConvergeReportInput,
): ConvergeReport {
  const reasonCodes: string[] = [];

  if (input.enabled === false) {
    return convergeReportSchema.parse({
      schemaVersion: 1,
      status: "skipped",
      summaryMarkdown: "Converge skipped (not an agent execute finish).",
      phases: [],
      gaps: [],
      scopeCreepPaths: [],
      untouchedPlanTargets: [],
      suggestedPatches: { openQuestions: [], gapTasks: [] },
      reasonCodes: ["converge_report_skipped_not_agent"],
    });
  }

  if (!input.plan) {
    return convergeReportSchema.parse({
      schemaVersion: 1,
      status: "skipped",
      summaryMarkdown: "Converge skipped (no plan artifact).",
      phases: [],
      gaps: [],
      scopeCreepPaths: [],
      untouchedPlanTargets: [],
      suggestedPatches: { openQuestions: [], gapTasks: [] },
      reasonCodes: ["converge_report_skipped_no_plan"],
    });
  }

  if (input.verifyRepairDesk) {
    return convergeReportSchema.parse({
      schemaVersion: 1,
      status: "skipped",
      summaryMarkdown: "Converge skipped (verify-repair desk active).",
      phases: [],
      gaps: [],
      scopeCreepPaths: [],
      untouchedPlanTargets: [],
      suggestedPatches: { openQuestions: [], gapTasks: [] },
      reasonCodes: ["converge_report_skipped_verify_repair"],
    });
  }

  if (input.deskOpen) {
    return convergeReportSchema.parse({
      schemaVersion: 1,
      status: "skipped",
      summaryMarkdown: "Converge skipped (execution checklist still open).",
      phases: [],
      gaps: [],
      scopeCreepPaths: [],
      untouchedPlanTargets: [],
      suggestedPatches: { openQuestions: [], gapTasks: [] },
      reasonCodes: ["converge_report_skipped_open_desk"],
    });
  }

  if (input.campaignActive) {
    return convergeReportSchema.parse({
      schemaVersion: 1,
      status: "skipped",
      summaryMarkdown: "Converge skipped (campaign still active).",
      phases: [],
      gaps: [],
      scopeCreepPaths: [],
      untouchedPlanTargets: [],
      suggestedPatches: { openQuestions: [], gapTasks: [] },
      reasonCodes: ["converge_report_skipped_campaign_active"],
    });
  }

  reasonCodes.push("converge_report_built");

  const plan = input.plan;
  const completed = new Set(input.completedPlanStepIds ?? []);
  // Also treat done taskList items as completed when sourceRef matches.
  for (const item of input.taskList?.items ?? []) {
    if (item.status === "done" && item.sourceRef) {
      completed.add(item.sourceRef);
    }
  }

  const changedFiles = [...(input.changedFiles ?? [])];
  const gaps: ConvergeGap[] = [];
  const phases = [];

  for (const phase of plan.phases) {
    if (isSkipPhase(phase.name)) {
      phases.push({
        phaseId: phase.id,
        phaseName: phase.name,
        status: "skipped" as const,
        completedStepIds: [],
        missingStepIds: [],
      });
      continue;
    }

    const completedStepIds: string[] = [];
    const missingStepIds: string[] = [];
    for (const step of phase.steps) {
      if (completed.has(step.id)) {
        completedStepIds.push(step.id);
      } else {
        missingStepIds.push(step.id);
        gaps.push({
          kind: "incomplete_step",
          phaseId: phase.id,
          stepId: step.id,
          message: `Step incomplete: ${step.intent}`.slice(0, 500),
        });
      }

      const refs = step.targetRefs ?? [];
      if (refs.length === 0 && !isSkipPhase(phase.name)) {
        // Change-like phases should carry targets.
        if (/change|implement|mutate|edit|fix|build/i.test(phase.name)) {
          gaps.push({
            kind: "missing_target_refs",
            phaseId: phase.id,
            stepId: step.id,
            message: `Step ${step.id} has no targetRefs`.slice(0, 500),
          });
        }
      }
    }

    const status =
      missingStepIds.length === 0
        ? ("completed" as const)
        : completedStepIds.length === 0
          ? ("pending" as const)
          : ("partial" as const);

    phases.push({
      phaseId: phase.id,
      phaseName: phase.name,
      status,
      completedStepIds,
      missingStepIds,
    });
  }

  const planTargets = extractPlanWriteTargets(plan);
  const untouchedPlanTargets = planTargets.filter(
    (target) => !pathTouched(target, changedFiles),
  );
  for (const path of untouchedPlanTargets.slice(0, 16)) {
    gaps.push({
      kind: "untouched_target_ref",
      path,
      message: `Plan target never touched: ${path}`.slice(0, 500),
    });
  }
  if (untouchedPlanTargets.length > 0) {
    reasonCodes.push("converge_gap_untouched_targets");
  }

  const scopeCreepPaths = changedFiles.filter((file) => {
    const f = normalizePath(file);
    if (planTargets.length === 0) return false;
    return !planTargets.some(
      (target) => isUnder(f, target) || isUnder(target, f),
    );
  });
  for (const path of scopeCreepPaths.slice(0, 16)) {
    gaps.push({
      kind: "scope_creep_path",
      path,
      message: `Scope creep (not in plan fence): ${path}`.slice(0, 500),
    });
  }
  if (scopeCreepPaths.length > 0) {
    reasonCodes.push("converge_scope_creep_paths");
  }

  if (missingPhases(phases)) {
    reasonCodes.push("converge_gap_incomplete_phases");
  }

  const verify = input.verify;
  if (verify) {
    if (verify.ranVerify === false) {
      gaps.push({
        kind: "verify_not_run",
        message: "Plan verification did not run before finish.",
      });
    } else if (verify.runnerStatus === "failed") {
      gaps.push({
        kind: "verify_failed",
        message: "Verification runner reported failed.",
      });
    }
  }

  const openQuestions: string[] = [];
  const gapTasks: ConvergeReport["suggestedPatches"]["gapTasks"] = [];
  const existingQ = new Set(plan.openQuestions ?? []);

  for (const gap of gaps.slice(0, 12)) {
    if (gap.kind === "incomplete_step" && gap.stepId) {
      const step = plan.phases
        .flatMap((p) => p.steps.map((s) => ({ phase: p, step: s })))
        .find((row) => row.step.id === gap.stepId);
      if (step) {
        gapTasks.push({
          title: step.step.intent.slice(0, 200),
          sourceRef: step.step.id,
          write: [
            ...(step.step.write !== undefined
              ? step.step.write
              : (step.step.targetRefs ?? [])),
          ].slice(0, 16),
          detail: gap.message,
        });
      }
    }
    if (gap.kind === "scope_creep_path" && gap.path) {
      const q = `Scope creep: ${gap.path} not in plan — confirm or Steer.`.slice(
        0,
        500,
      );
      if (!existingQ.has(q)) openQuestions.push(q);
    }
    if (gap.kind === "untouched_target_ref" && gap.path) {
      const q =
        `No edits landed for plan target ${gap.path} — still needed?`.slice(
          0,
          500,
        );
      if (!existingQ.has(q)) openQuestions.push(q);
    }
  }

  if (openQuestions.length > 0) {
    reasonCodes.push("converge_patch_open_questions_suggested");
  }
  if (gapTasks.length > 0) {
    reasonCodes.push("converge_patch_gap_tasks_suggested");
  }

  const status = gaps.length === 0 ? "converged" : "gaps";
  reasonCodes.push(
    status === "converged"
      ? "converge_status_converged"
      : "converge_status_gaps",
  );

  const planFingerprint = buildPlanContentFingerprint(plan);
  const summaryMarkdown = renderSummary({
    status,
    phases,
    gaps,
    scopeCreepPaths,
    untouchedPlanTargets,
  });

  return convergeReportSchema.parse({
    schemaVersion: 1,
    status,
    planFingerprint,
    summaryMarkdown,
    phases,
    gaps: gaps.slice(0, 48),
    scopeCreepPaths: scopeCreepPaths.slice(0, 32),
    untouchedPlanTargets: untouchedPlanTargets.slice(0, 32),
    suggestedPatches: {
      openQuestions: openQuestions.slice(0, 12),
      gapTasks: gapTasks.slice(0, 16),
    },
    reasonCodes,
  });
}

function missingPhases(
  phases: readonly { status: string }[],
): boolean {
  return phases.some((p) => p.status === "partial" || p.status === "pending");
}

function renderSummary(input: {
  status: string;
  phases: readonly {
    phaseName: string;
    status: string;
    missingStepIds: readonly string[];
  }[];
  gaps: readonly ConvergeGap[];
  scopeCreepPaths: readonly string[];
  untouchedPlanTargets: readonly string[];
}): string {
  const lines = [
    `## Converge vs plan — ${input.status}`,
    "",
    ...input.phases
      .filter((p) => p.status !== "skipped")
      .map(
        (p) =>
          `- ${p.phaseName}: ${p.status}` +
          (p.missingStepIds.length > 0
            ? ` (missing ${p.missingStepIds.length} step(s))`
            : ""),
      ),
  ];
  if (input.untouchedPlanTargets.length > 0) {
    lines.push(
      "",
      `Untouched targets: ${input.untouchedPlanTargets.slice(0, 6).join(", ")}`,
    );
  }
  if (input.scopeCreepPaths.length > 0) {
    lines.push(
      "",
      `Scope creep: ${input.scopeCreepPaths.slice(0, 6).join(", ")}`,
    );
  }
  if (input.gaps.length > 0) {
    lines.push("", `Gaps: ${input.gaps.length}`);
  } else {
    lines.push("", "All tracked plan steps and targets look covered.");
  }
  return lines.join("\n").slice(0, 2_000);
}
