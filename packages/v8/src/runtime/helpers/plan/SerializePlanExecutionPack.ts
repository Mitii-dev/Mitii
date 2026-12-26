import type { PlanExecutionPack } from "./GetPhase";
import { resolvePlanBriefPath } from "./ResolvePlanBriefPath";
import { phaseWorkingMethodLines } from "./PhaseWorkingMethod";

/** Prompt-safe pack text: active phase body full; other phases titles only. */
export function serializePlanExecutionPack(
  pack: PlanExecutionPack,
  planPath?: string,
): string {
  const lines: string[] = [
    `## Execute pack — phase ${pack.phaseIndex}: ${pack.phase.name}`,
    "Build authorizes implementation of the approved plan. Carry out the active phase.",
    `Objective: ${pack.common.objective}`,
    `Plan: ${resolvePlanBriefPath(planPath)}`,
  ];
  if (pack.common.constraints.length > 0) {
    lines.push(`Constraints: ${pack.common.constraints.join("; ")}`);
  }
  if (pack.common.risks.length > 0) {
    lines.push(`Risks: ${pack.common.risks.join("; ")}`);
  }
  if (pack.common.findings && pack.common.findings.length > 0) {
    lines.push("Findings:");
    for (const finding of pack.common.findings) lines.push(`- ${finding}`);
  }
  if (pack.common.rules && pack.common.rules.length > 0) {
    lines.push("Rules:");
    for (const rule of pack.common.rules) lines.push(`- ${rule}`);
  }
  if (pack.common.proposedStructure) {
    lines.push("Proposed structure:");
    lines.push(pack.common.proposedStructure);
  }
  if (pack.common.outputShape) {
    lines.push("Output shape:");
    lines.push(pack.common.outputShape);
  }
  if (pack.common.outOfScope && pack.common.outOfScope.length > 0) {
    lines.push(`Out of scope: ${pack.common.outOfScope.join("; ")}`);
  }
  if (pack.common.rollback) {
    lines.push(`Rollback: ${pack.common.rollback}`);
  }

  lines.push("Phase index:");
  for (const entry of pack.fullPhaseIndex) {
    const mark =
      entry.status === "active"
        ? "*"
        : entry.status === "completed"
          ? "x"
          : " ";
    lines.push(`- [${mark}] ${entry.name}`);
  }

  if (pack.previousContext.keyOutcomes.length > 0) {
    lines.push("Previous outcomes:");
    for (const outcome of pack.previousContext.keyOutcomes) {
      lines.push(`- ${outcome}`);
    }
  }
  if (pack.previousContext.notes.length > 0) {
    lines.push("Previous notes:");
    for (const note of pack.previousContext.notes) {
      lines.push(`- ${note}`);
    }
  }

  lines.push(`### Active: ${pack.phase.name}`);
  lines.push(pack.phase.purpose);
  if (pack.phase.successCriteria.length > 0) {
    lines.push(`Success: ${pack.phase.successCriteria.join("; ")}`);
  }
  for (const [index, step] of pack.phase.steps.entries()) {
    lines.push(
      `${index + 1}. ${step.intent}: ${step.actionSummary}`,
    );
    const write =
      step.write !== undefined ? step.write : step.targetRefs;
    if (write.length > 0) {
      lines.push(`   write: ${write.join(", ")}`);
    }
    if (step.mustRead && step.mustRead.length > 0) {
      lines.push(`   read: ${step.mustRead.join(", ")}`);
    }
    if (step.symbols && step.symbols.length > 0) {
      lines.push(`   symbols: ${step.symbols.join(", ")}`);
    }
    if (step.likelyModify && step.likelyModify.length > 0) {
      lines.push(`   likely modify: ${step.likelyModify.join(", ")}`);
    }
    if (step.affected && step.affected.length > 0) {
      lines.push(`   affected: ${step.affected.join(", ")}`);
    }
    if (step.verification) {
      lines.push(`   verify: ${step.verification}`);
    }
    if (step.retrySafe !== undefined) {
      lines.push(`   retry safe: ${step.retrySafe ? "yes" : "no"}`);
    }
    lines.push(`   Done when: ${step.expectedOutcome}`);
  }
  if (pack.phase.verify.length > 0) {
    lines.push(`Verify: ${pack.phase.verify.join("; ")}`);
  }
  if (pack.skillIds.length > 0 || pack.mcpIds.length > 0) {
    lines.push(
      `Capabilities: skills=${pack.skillIds.join(",") || "—"}; mcp=${pack.mcpIds.join(",") || "—"}`,
    );
  }
  if (pack.helpers.length > 0) {
    lines.push(`Helpers: ${pack.helpers.join("; ")}`);
  }
  lines.push(...phaseWorkingMethodLines(pack));
  return lines.join("\n");
}

