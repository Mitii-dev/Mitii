import type {
  PlanArtifact,
  PlanClarifyDraft,
  PlanStrategyDecision,
} from "../contracts";
import { buildPlanPhaseMermaid } from "./BuildPlanPhaseMermaid";
import { formatClarifyAsAnswer } from "./formatClarifyAsAnswer";
import {
  filterPlanAssumptions,
  isGenericAcceptance,
  isGenericAlternative,
  isGenericRisk,
  isGenericRollback,
  isRedundantPhasePurpose,
  isVerifyPhaseName,
  stripPhaseIntentPrefix,
  uniqueVerificationConcern,
  verificationConcernLabel,
} from "./planMarkdownFormat";

export function serializePlanText(plan: PlanArtifact): string {
  const lines: string[] = [];
  const title = shortPlanTitle(plan.objective);

  lines.push("## Overview");
  lines.push(`- **Objective:** ${title}`);
  lines.push(
    `- **Scope:** ${plan.dimensions.scope}; **Risk:** ${plan.dimensions.risk}; **Clarity:** ${plan.dimensions.clarity}; **Complexity:** ${plan.dimensions.complexity}`,
  );
  if (plan.dimensions.changeImpact.length > 0) {
    lines.push(`- **Change impact:** ${plan.dimensions.changeImpact.join(", ")}`);
  }
  lines.push("");

  if ((plan.findings?.length ?? 0) > 0) {
    lines.push("## Current-state findings");
    for (const item of plan.findings!) {
      lines.push(`- ${item}`);
    }
    lines.push("");
  }

  const rules = specificRules(plan);
  if (rules.length > 0) {
    lines.push("## Rules");
    for (const item of rules) lines.push(`- ${item}`);
    lines.push("");
  }

  if (plan.proposedStructure?.trim()) {
    lines.push("## Proposed target structure");
    lines.push("");
    lines.push("```text");
    lines.push(stripCodeFence(plan.proposedStructure.trim()));
    lines.push("```");
    lines.push("");
  }

  if (plan.outputShape?.trim()) {
    lines.push("## Output shape");
    lines.push("");
    lines.push("```text");
    lines.push(stripCodeFence(plan.outputShape.trim()));
    lines.push("```");
    lines.push("");
  }

  const assumptions = filterPlanAssumptions(plan.assumptions);
  if (assumptions.length > 0) {
    lines.push("## Assumptions");
    for (const item of assumptions) lines.push(`- ${item}`);
    lines.push("");
  }
  if (plan.openQuestions.length > 0) {
    lines.push("## Open questions");
    for (const item of plan.openQuestions) lines.push(`- ${item}`);
    lines.push("");
  }
  if (plan.constraints.length > 0 && rules.length === 0) {
    lines.push("## Constraints");
    for (const item of plan.constraints) lines.push(`- ${item}`);
    lines.push("");
  }

  if (plan.capabilities) {
    const skills = plan.capabilities.skillIds;
    const mcp = plan.capabilities.mcpIds;
    const helpers = plan.capabilities.helpers;
    if (skills.length > 0 || mcp.length > 0 || helpers.length > 0) {
      lines.push("## Capabilities");
      if (skills.length > 0) lines.push(`- Skills: ${skills.join(", ")}`);
      if (mcp.length > 0) lines.push(`- MCP: ${mcp.join(", ")}`);
      if (helpers.length > 0) {
        lines.push(`- Helpers / checkpoints: ${helpers.join(", ")}`);
      }
      lines.push("");
    }
  }

  const mermaid = buildPlanPhaseMermaid(plan);
  if (mermaid) {
    lines.push("## Flow");
    lines.push(mermaid);
    lines.push("");
  }

  lines.push("## Phases");
  for (const [phaseIndex, phase] of plan.phases.entries()) {
    lines.push(`### Phase ${phaseIndex + 1} — ${phase.name}`);
    lines.push("");
    if (!isRedundantPhasePurpose(phase.name, phase.purpose)) {
      lines.push(phase.purpose);
      lines.push("");
    }
    if (phase.parallelizable === true) {
      const group = phase.parallelGroup?.trim();
      lines.push(
        group
          ? `- Parallelizable: yes (group: ${group})`
          : "- Parallelizable: yes",
      );
      lines.push("");
    }
    if (phase.capabilities) {
      const phaseSkills = phase.capabilities.skillIds;
      const phaseMcp = phase.capabilities.mcpIds;
      if (phaseSkills.length > 0 || phaseMcp.length > 0) {
        lines.push(
          `- Capabilities: skills=${phaseSkills.join(",") || "—"}; mcp=${phaseMcp.join(",") || "—"}`,
        );
        lines.push("");
      }
    }
    const criteria = phase.successCriteria
      .slice(0, 6)
      .filter((criterion) => !isGenericAcceptance(criterion));
    if (criteria.length > 0) {
      lines.push("**Acceptance**");
      for (const criterion of criteria) {
        lines.push(`- ${criterion}`);
      }
      lines.push("");
    }
    const verifyPhase = isVerifyPhaseName(phase.name);
    for (const [stepIndex, step] of phase.steps.entries()) {
      const stepTitle = stripPhaseIntentPrefix(step.intent);
      lines.push(`#### ${phaseIndex + 1}.${stepIndex + 1} ${stepTitle}`);
      lines.push("");
      lines.push(step.actionSummary);
      lines.push("");
      if (!verifyPhase) {
        const write = step.write;
        if (write && write.length > 0) {
          lines.push(`- **Write:** ${write.slice(0, 12).join(", ")}`);
        }
        const writeSet = new Set(write ?? []);
        const files =
          write !== undefined
            ? step.targetRefs.filter((path) => !writeSet.has(path))
            : step.targetRefs;
        if (files.length > 0) {
          lines.push(`- **Files:** ${files.slice(0, 12).join(", ")}`);
        }
      }
      if (step.mustRead && step.mustRead.length > 0) {
        lines.push(`- **Read:** ${step.mustRead.join(", ")}`);
      }
      if (step.symbols && step.symbols.length > 0) {
        lines.push(`- **Symbols:** ${step.symbols.join(", ")}`);
      }
      if (step.likelyModify && step.likelyModify.length > 0) {
        lines.push(`- **Also edit:** ${step.likelyModify.join(", ")}`);
      }
      if (step.affected && step.affected.length > 0) {
        lines.push(`- **Affected:** ${step.affected.join(", ")}`);
      }
      if (step.expectedOutcome) {
        lines.push(`- **Done when:** ${step.expectedOutcome}`);
      }
      if (step.retrySafe === true) {
        lines.push("- **Retry-safe:** yes");
      } else if (step.retrySafe === false) {
        lines.push("- **Retry-safe:** no");
      }
      lines.push("");
    }
  }

  if ((plan.outOfScope?.length ?? 0) > 0) {
    lines.push("## Out of scope");
    for (const item of plan.outOfScope!) lines.push(`- ${item}`);
    lines.push("");
  }

  const alternatives = plan.alternatives.filter(
    (alternative) => !isGenericAlternative(alternative.summary),
  );
  if (alternatives.length > 0) {
    lines.push("## Alternatives / tradeoffs");
    for (const alternative of alternatives) {
      lines.push(`- ${alternative.summary}`);
      if (alternative.tradeoff) {
        lines.push(`  - Tradeoff: ${alternative.tradeoff}`);
      }
    }
    lines.push("");
  }

  const risks = plan.risks.filter((risk) => !isGenericRisk(risk.summary));
  if (risks.length > 0) {
    lines.push("## Risks");
    for (const risk of risks) {
      const mitigation = risk.mitigation ? ` If so: ${risk.mitigation}` : "";
      lines.push(`- [${risk.severity}] ${risk.summary}${mitigation}`);
    }
    lines.push("");
  }
  const verifyRows = collectVerificationMatrixRows(plan);
  if (verifyRows.length > 0) {
    lines.push("## Verification matrix");
    lines.push("");
    lines.push("| Concern | Command |");
    lines.push("|---|---|");
    for (const row of verifyRows) {
      lines.push(`| ${escapeTableCell(row.concern)} | \`${escapeTableCell(row.command)}\` |`);
    }
    lines.push("");
  } else if (
    plan.verification.checks.length > 0 ||
    plan.verification.manualQa.length > 0
  ) {
    lines.push("## Verification");
    lines.push(
      [...plan.verification.checks, ...plan.verification.manualQa]
        .map((item) => `- ${item}`)
        .join("\n"),
    );
    lines.push("");
  }
  if (plan.rollback && !isGenericRollback(plan.rollback)) {
    lines.push("## Rollback");
    lines.push(plan.rollback);
    lines.push("");
  }
  if (plan.approvalRequired) {
    lines.push("Approval: required before mutation.");
  }

  return lines.join("\n").trimEnd() + "\n";
}

function specificRules(plan: PlanArtifact): string[] {
  const fromPlan = (plan.rules ?? []).map((item) => item.trim()).filter(Boolean);
  if (fromPlan.length > 0) return fromPlan.slice(0, 16);
  return plan.constraints.map((item) => item.trim()).filter(Boolean).slice(0, 16);
}

/** Short MD/H1 title from plan objective (not the full research prompt). */
export function shortPlanTitle(objective: string, maxChars = 120): string {
  const text = objective.trim().replace(/\r\n/g, "\n");
  if (!text) return "Plan";
  const goalLine = text
    .split("\n")
    .map((line) => line.trim())
    .find((line) => /^goal\s*:/i.test(line));
  const seed = goalLine
    ? goalLine.replace(/^goal\s*:\s*/i, "").trim()
    : text.split("\n")[0]?.trim() || text;
  if (seed.length <= maxChars) return seed;
  return `${seed.slice(0, Math.max(0, maxChars - 1)).trimEnd()}…`;
}

export function serializePlanForPrompt(
  plan: PlanArtifact,
  strategy?: PlanStrategyDecision,
): string {
  return [
    '<approved_plan trust="instruction">',
    serializePlanText(plan),
    "</approved_plan>",
    executionContract(strategy),
    "When reporting progress, reference the current plan step and verification from this plan.",
  ].join("\n");
}

export function formatPlanAsAnswer(
  plan: PlanArtifact,
  strategy?: PlanStrategyDecision,
  clarifyDraft?: PlanClarifyDraft,
): string {
  if (strategy?.strategy === "clarify" && clarifyDraft) {
    return formatClarifyAsAnswer(clarifyDraft);
  }
  return formatPlanSummaryAnswer(plan);
}

export function formatPlanSummaryAnswer(plan: PlanArtifact): string {
  const stepCount = plan.phases.reduce(
    (sum, phase) => sum + phase.steps.length,
    0,
  );
  const shortObjective = shortPlanTitle(plan.objective, 160);
  const merged = plan.processHintsApplied.includes("plan_merged_from_prior");
  const phaseCount = plan.phases.length;
  const lines: string[] = [
    merged ? "Plan updated" : "Plan ready",
    shortObjective,
    "",
    `${phaseCount} phase${phaseCount === 1 ? "" : "s"} · ${stepCount} step${stepCount === 1 ? "" : "s"}`,
    "Type changes in chat, or Switch to Agent to build.",
  ];
  for (const [index, phase] of plan.phases.entries()) {
    if (index >= 6) break;
    lines.push(`- Phase ${index + 1} — ${phase.name}`);
  }
  if (phaseCount > 6) {
    lines.push(`- … +${phaseCount - 6} more phases`);
  }
  return lines.join("\n");
}

function collectVerificationMatrixRows(plan: PlanArtifact): Array<{
  concern: string;
  command: string;
}> {
  const rows: Array<{ concern: string; command: string }> = [];
  const seen = new Set<string>();
  const labels = new Map<string, number>();
  const push = (concern: string, command: string) => {
    const cmd = command.trim();
    if (!cmd || seen.has(cmd.toLowerCase())) return;
    seen.add(cmd.toLowerCase());
    rows.push({
      concern: uniqueVerificationConcern(concern.trim() || "Check", labels),
      command: cmd,
    });
  };

  for (const command of plan.verification.commands) {
    push(verificationConcernLabel(command), command);
  }
  for (const phase of plan.phases) {
    if (!/^verify$/i.test(phase.name)) continue;
    for (const step of phase.steps) {
      for (const command of extractShellCommands(
        `${step.actionSummary}\n${step.expectedOutcome}`,
      )) {
        push(
          verificationConcernLabel(command) ||
            stripPhaseIntentPrefix(step.intent).slice(0, 48),
          command,
        );
      }
    }
  }
  if (rows.length === 0) {
    for (const check of plan.verification.checks) {
      if (/^(lint|typecheck|tests)$/i.test(check.trim())) continue;
      push(verificationConcernLabel(check), check);
    }
  }
  return rows.slice(0, 12);
}

function extractShellCommands(text: string): string[] {
  const out: string[] = [];
  const fence = /`([^`\n]+)`/g;
  for (const match of text.matchAll(fence)) {
    const cmd = match[1]?.trim() ?? "";
    if (/^(pnpm|npm|yarn|node|bun)\b/i.test(cmd) || /\s--/.test(cmd)) {
      out.push(cmd);
    }
  }
  const lineRe =
    /(?:^|\n)\s*((?:pnpm|npm|yarn|node|bun)[^\n;]{2,160})/gi;
  for (const match of text.matchAll(lineRe)) {
    out.push(match[1]!.trim());
  }
  return out;
}

function stripCodeFence(value: string): string {
  return value
    .replace(/^```(?:text|txt|json|markdown)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function escapeTableCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\n/g, " ");
}

function executionContract(strategy?: PlanStrategyDecision): string {
  if (strategy?.strategy === "follow_evidence") {
    return [
      "Execution contract: when the ask is fix-build / cites these failures, bind to the listed evidence.",
      "Otherwise treat preflight as baseline inventory — do the user ask first; do not expand into unrelated pre-existing errors.",
      "Start at the first Change step or active checklist item.",
      "Load only files for the active todo; mark it done before moving on.",
      "Do not end after planning — call apply_patch (or other mutation tools) for Change steps now.",
      "Do not expand scope unless the user revises the plan.",
    ].join(" ");
  }
  if (strategy?.strategy === "discover_and_plan") {
    return "Execution contract: discovery already ran. Start at the first Change step — do not rediscover. Do not end after planning; mutate with apply_patch for Change steps. Complete each step before moving on, and do not expand scope unless the user revises the plan.";
  }
  if (strategy?.strategy === "plan_from_ask") {
    return "Execution contract: plan from the approved objective and listed targets. Do not end after planning; call apply_patch for Change steps now. Start with the first unfinished step, complete each step before moving on, and do not expand scope unless the user revises the plan.";
  }
  if (strategy?.strategy === "clarify") {
    return "Execution contract: resolve the plan open questions before mutating files. Do not expand scope unless the user revises the plan.";
  }
  return "Execution contract: follow the approved plan phase by phase. Do not end after planning — mutate with apply_patch for Change steps. Start with the first unfinished step, complete each step before moving on, and do not expand scope unless the user revises the plan.";
}
