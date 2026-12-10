import type {
  PlanArtifact,
  PlanClarifyDraft,
  PlanStrategyDecision,
  PlanningReasonCode,
} from "../contracts";
import {
  DEFAULT_MAX_PLAN_PHASES,
  DEFAULT_MAX_STEPS_PER_PHASE,
  DEFAULT_PLAN_CHARACTERS_PER_TOKEN,
} from "../defaults";
import { PLANNING_WORKING_SET_POLICY } from "../rules";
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
  verificationConcernLabel,
} from "./planMarkdownFormat";

export interface CompactPlanResult {
  plan: PlanArtifact;
  usedTokens: number;
  compacted: boolean;
  reasonCodes: PlanningReasonCode[];
}

/**
 * Compact a plan to fit a soft token budget while preserving structure.
 */
export function compactPlan(params: {
  plan: PlanArtifact;
  budgetTokens: number;
  charactersPerToken?: number;
}): CompactPlanResult {
  const charactersPerToken =
    params.charactersPerToken ?? DEFAULT_PLAN_CHARACTERS_PER_TOKEN;
  const reasonCodes: PlanningReasonCode[] = [];

  let plan = params.plan;
  let serialized = serializePlanText(plan);
  let usedTokens = estimateTokens(serialized, charactersPerToken);
  let compacted = false;

  if (usedTokens <= params.budgetTokens) {
    return { plan, usedTokens, compacted, reasonCodes };
  }

  // Drop recoverable prose first so step targetRefs still fit the budget.
  plan = dropPlanProse(plan);
  compacted = true;
  serialized = serializePlanText(plan);
  usedTokens = estimateTokens(serialized, charactersPerToken);
  if (usedTokens <= params.budgetTokens) {
    reasonCodes.push("plan_compacted");
    return { plan, usedTokens, compacted, reasonCodes };
  }

  if (plan.phases.length > DEFAULT_MAX_PLAN_PHASES) {
    plan = {
      ...plan,
      phases: plan.phases.slice(0, DEFAULT_MAX_PLAN_PHASES),
    };
  }

  plan = {
    ...plan,
    phases: plan.phases.map((phase) => ({
      ...phase,
      steps: capCompactedPhaseSteps(phase.steps).map((step) => {
        const diagnostic = isDiagnosticBatchStep(step.id);
        return {
          ...step,
          actionSummary: truncate(step.actionSummary, diagnostic ? 80 : 240),
          expectedOutcome: truncate(step.expectedOutcome, diagnostic ? 80 : 160),
          intent: truncate(step.intent, 160),
        };
      }),
      purpose: truncate(phase.purpose, 200),
      successCriteria: phase.successCriteria.slice(0, 2),
    })),
  };

  serialized = serializePlanText(plan);
  usedTokens = estimateTokens(serialized, charactersPerToken);
  reasonCodes.push("plan_compacted");

  return { plan, usedTokens, compacted, reasonCodes };
}

function dropPlanProse(plan: PlanArtifact): PlanArtifact {
  return {
    ...plan,
    alternatives: [],
    rollback: undefined,
    assumptions: plan.assumptions.slice(0, 2).map((item) => truncate(item, 160)),
    openQuestions: plan.openQuestions.slice(0, 2).map((item) => truncate(item, 160)),
    risks: plan.risks.slice(0, 2).map((risk) => ({
      ...risk,
      summary: truncate(risk.summary, 160),
      mitigation: risk.mitigation ? truncate(risk.mitigation, 120) : undefined,
    })),
  };
}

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

  if (plan.proposedStructure?.trim()) {
    lines.push("## Proposed target structure");
    lines.push("");
    lines.push("```text");
    lines.push(stripCodeFence(plan.proposedStructure.trim()));
    lines.push("```");
    lines.push("");
  }

  if (
    plan.discoveryReadiness &&
    plan.discoveryReadiness.status !== "ready"
  ) {
    lines.push("## Discovery readiness");
    lines.push(`- Progress: ${plan.discoveryReadiness.progressPct}%`);
    lines.push(`- Status: ${plan.discoveryReadiness.status}`);
    if (plan.discoveryReadiness.gaps.length > 0) {
      lines.push("- Assessor gaps:");
      for (const gap of plan.discoveryReadiness.gaps) {
        lines.push(`  - ${gap}`);
      }
    } else {
      lines.push("- Assessor gaps:");
      lines.push("  - Discovery stopped before full coverage.");
    }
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
  if (plan.constraints.length > 0) {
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
      const title = stripPhaseIntentPrefix(step.intent);
      lines.push(`#### ${phaseIndex + 1}.${stepIndex + 1} ${title}`);
      lines.push("");
      lines.push(step.actionSummary);
      lines.push("");
      if (!verifyPhase && step.targetRefs.length > 0) {
        lines.push(
          `- **Files:** ${step.targetRefs.slice(0, 12).join(", ")}`,
        );
      }
      if (step.mustRead && step.mustRead.length > 0) {
        lines.push(`- **Read:** ${step.mustRead.join(", ")}`);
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
  // Chat stays scannable — PlanFollow / approval card own the full plan.
  return formatPlanSummaryAnswer(plan);
}

/** Short user-facing plan summary (not the full serializePlanText dump). */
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
    merged
      ? "Type changes in chat, or Switch to Agent to build."
      : "Type changes in chat, or Switch to Agent to build.",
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

/**
 * Recover a conservative strategy when a host-carried or resumed plan has
 * no persisted PlanStrategyDecision. Prefers follow_evidence only when
 * Discover is absent and Change steps look file-scoped.
 */
export function inferPlanStrategyFromArtifact(
  plan: PlanArtifact,
): PlanStrategyDecision {
  const phaseNames = plan.phases.map((phase) => phase.name.toLowerCase());
  const hasDiscover = phaseNames.some((name) =>
    /discover|inspect|explore|investigate/.test(name),
  );
  const changeSteps = plan.phases
    .filter((phase) => /change|implement|fix|build|apply/.test(phase.name.toLowerCase()))
    .flatMap((phase) => phase.steps);
  const hasConcreteChange = changeSteps.some((step) =>
    /\.\w{1,16}\b|:\d{1,6}\b/.test(
      `${step.intent} ${step.targetRefs.join(" ")}`,
    ),
  );
  const looksLikeDiagnosticRepair = changeSteps.some((step) =>
    /\bTS\d+\b|:\d{1,6}\b/.test(`${step.intent} ${step.actionSummary}`),
  );
  const reviewedFiles = plan.contextReviewed.some(
    (ref) => ref.kind === "file" && /\.\w{1,16}$/.test(ref.ref),
  );

  if (hasDiscover) {
    return {
      schemaVersion: 1,
      strategy: "discover_and_plan",
      rationale: "Inferred from a Discover phase on the carried plan.",
      skipDiscover: false,
      useBuildEvidence: false,
    };
  }
  if (looksLikeDiagnosticRepair) {
    return {
      schemaVersion: 1,
      strategy: "follow_evidence",
      rationale: "Inferred from Change steps that cite diagnostic locations.",
      skipDiscover: true,
      useBuildEvidence: true,
    };
  }
  if (hasConcreteChange && reviewedFiles) {
    return {
      schemaVersion: 1,
      strategy: "discover_and_plan",
      rationale:
        "Inferred from a Change-only plan whose reviewed files show discovery already ran.",
      skipDiscover: true,
      useBuildEvidence: false,
    };
  }
  if (hasConcreteChange) {
    return {
      schemaVersion: 1,
      strategy: "plan_from_ask",
      rationale: "Inferred from file-scoped Change steps without diagnostic evidence.",
      skipDiscover: true,
      useBuildEvidence: false,
    };
  }
  return {
    schemaVersion: 1,
    strategy: "plan_from_ask",
    rationale: "Inferred from a plan without discovery or concrete diagnostic steps.",
    skipDiscover: true,
    useBuildEvidence: false,
  };
}

function collectVerificationMatrixRows(plan: PlanArtifact): Array<{
  concern: string;
  command: string;
}> {
  const rows: Array<{ concern: string; command: string }> = [];
  const seen = new Set<string>();
  const push = (concern: string, command: string) => {
    const cmd = command.trim();
    if (!cmd || seen.has(cmd.toLowerCase())) return;
    seen.add(cmd.toLowerCase());
    rows.push({ concern: concern.trim() || "Verify", command: cmd });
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
          stripPhaseIntentPrefix(step.intent).slice(0, 48) ||
            verificationConcernLabel(command),
          command,
        );
      }
    }
  }
  // Generic lint/typecheck/tests alone are not a matrix — only emit when we
  // have real commands (or keep empty so callers fall back).
  if (rows.length === 0) {
    for (const check of plan.verification.checks) {
      if (/^(lint|typecheck|tests)$/i.test(check.trim())) continue;
      push("Check", check);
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
    .replace(/^```(?:text|txt|markdown)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function escapeTableCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\n/g, " ");
}

function estimateTokens(text: string, charactersPerToken: number): number {
  return Math.max(1, Math.ceil(text.length / charactersPerToken));
}

function isDiagnosticBatchStep(id: string): boolean {
  return id.startsWith("step-fix-diagnostic-");
}

function capCompactedPhaseSteps<T extends { id: string }>(steps: readonly T[]): T[] {
  const diagnostic = steps.filter((step) => isDiagnosticBatchStep(step.id));
  const other = steps.filter((step) => !isDiagnosticBatchStep(step.id));
  const keptDiagnostic = diagnostic.slice(
    0,
    PLANNING_WORKING_SET_POLICY.maxBatchesOnPlan,
  );
  const remaining = Math.max(0, 20 - keptDiagnostic.length);
  return [
    ...keptDiagnostic,
    ...other.slice(0, Math.min(DEFAULT_MAX_STEPS_PER_PHASE, remaining)),
  ];
}

function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(0, max - 1))}…`;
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
