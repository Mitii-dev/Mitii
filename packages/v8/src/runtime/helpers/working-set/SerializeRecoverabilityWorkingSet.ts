import type { MutationBudget } from "../../../modules/decision-policy";
import type { TaskList } from "../../../modules/task-list";
import {
  WORKING_SET_MARKER,
  serializeWorkingSetChecklistLines,
} from "../../../modules/task-list";

import type { EstablishedFact } from "../established-facts";
import { buildMutationBudgetWorkingSetLines } from "./MutationBudgetInstruction";

export interface RecoverabilityWorkingSetInput {
  taskList?: TaskList;
  mutationBudget?: MutationBudget;
  preflightDiagnostics?: string;
  establishedFacts?: readonly EstablishedFact[];
  maxEstablishedFactChars?: number;
  /** Continue / exhausted-evidence lock: demand apply_patch, not more reads. */
  mutationLocked?: boolean;
  /** Soft nudge when the checklist has gone stale without update_todos. */
  remindTodoUpdate?: boolean;
  /**
   * When false (plan mode), never instruct update_todos (W3b).
   * Defaults to true for agent execute.
   */
  allowTodoTool?: boolean;
  /** Soften empty-list guidance when a PlanArtifact is carried. */
  hasPlanArtifact?: boolean;
}

const COMPILER_QUEUE_FACT_ID = "error-queue:compiler";

/**
 * Unified trailing block for live checklist, mutation caps, preflight targets,
 * compiler queue, and established observations. Compaction may drop it; the
 * engine re-upserts before each model call.
 */
export function serializeRecoverabilityWorkingSet(
  params: RecoverabilityWorkingSetInput,
): string | undefined {
  const sections: string[] = [];

  const allowTodoTool = params.allowTodoTool !== false;
  const checklist = serializeWorkingSetChecklistLines(params.taskList);
  if (checklist.length > 0) {
    sections.push("## Checklist", ...checklist);
    if (params.remindTodoUpdate && allowTodoTool) {
      sections.push(
        "Checklist may be stale. Patch update_todos now: mark finished work done, keep exactly one item active, and add any missing concrete file-scoped rows.",
      );
    } else if (params.remindTodoUpdate && !allowTodoTool) {
      sections.push(
        "Checklist is display-only in plan mode. Do not call update_todos — finish the plan MD for host Build.",
      );
    }
  } else if (params.mutationLocked) {
    sections.push(
      "## Checklist",
      "Mutation required now. Prefer apply_patch/delete_file/move_file. Targeted read_file batches of write/mustRead paths are allowed while the evidence budget remains; then patch immediately. No list/glob/search.",
    );
  } else if (!allowTodoTool) {
    sections.push(
      "## Checklist",
      "Plan mode: no live execute desk yet. Do not call update_todos. Draft the plan, then stop for Build.",
    );
  } else if (params.hasPlanArtifact) {
    sections.push(
      "## Checklist",
      "No live desk yet. Follow approved plan Change/Verify steps; do not invent a parallel update_todos checklist.",
    );
  } else {
    sections.push(
      "## Checklist",
      "No live checklist yet. If this is a multi-step run, after the first read/diagnose tool turn call update_todos with type=replace. Each title must name a concrete file, failure, or user-visible behavior.",
    );
  }

  const mutationBudget = buildMutationBudgetWorkingSetLines(params.mutationBudget);
  if (mutationBudget) {
    sections.push("## Mutation budget", mutationBudget);
  }

  const preflight = params.preflightDiagnostics?.trim();
  if (preflight) {
    sections.push("## Preflight diagnostics", preflight);
  }

  const facts = params.establishedFacts ?? [];
  const compilerQueue = facts.find((fact) => fact.id === COMPILER_QUEUE_FACT_ID);
  if (compilerQueue) {
    sections.push("## Compiler queue", compilerQueue.content);
  }

  const observations = facts.filter((fact) => fact.id !== COMPILER_QUEUE_FACT_ID);
  const observationLines = formatEstablishedObservationLines(
    observations,
    params.maxEstablishedFactChars ?? 2_400,
  );
  if (observationLines.length > 0) {
    sections.push("## Established observations", ...observationLines);
  }

  if (sections.length === 0) {
    return undefined;
  }

  return [
    WORKING_SET_MARKER,
    "Live execution state for this turn. Prefer this over dropped tool history.",
    "",
    ...sections,
    "</working_set>",
  ].join("\n");
}

function formatEstablishedObservationLines(
  facts: readonly EstablishedFact[],
  maxChars: number,
): string[] {
  const lines: string[] = [];
  let used = 0;
  for (const fact of facts) {
    const line = `- (${fact.id}) ${fact.content}`;
    if (used + line.length + 1 > maxChars) {
      break;
    }
    lines.push(line);
    used += line.length + 1;
  }
  return lines;
}
