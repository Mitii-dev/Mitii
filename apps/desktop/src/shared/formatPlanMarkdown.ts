/**
 * Render a PlanArtifact as markdown suitable for MarkdownBody.
 * Kept separate from plan parsing so each file stays within the size cap.
 */

import { buildDesktopPlanPhaseMermaid } from './buildPlanPhaseMermaid.js';
import type { PlanArtifact } from './planFormat.js';

function desktopVerificationConcern(command: string): string {
  const cmd = command.trim().toLowerCase();
  if (/\binstall\b/.test(cmd)) return 'Install';
  if (/\b(tsc|typecheck)\b/.test(cmd)) return 'Typecheck';
  if (/\bdry-?run\b/.test(cmd)) return 'Dry run';
  if (/\b(vitest|jest|pytest|test)\b/.test(cmd)) return 'Tests';
  if (/\bvalidate\b/.test(cmd)) return 'Schema validation';
  if (/\bcatalog\b/.test(cmd)) return 'Catalog records';
  if (/\binventory\b/.test(cmd) || /--json\b/.test(cmd)) return 'JSON inventory';
  if (/\blist\b/.test(cmd)) return 'Case listing';
  if (/\bgrep\b/.test(cmd)) return 'Docs';
  if (/\blint\b/.test(cmd)) return 'Lint';
  if (/\bbuild\b/.test(cmd)) return 'Build';
  return command.trim().split(/\s+/).slice(0, 2).join(' ').slice(0, 32) || 'Check';
}

export function formatPlanAsMarkdown(plan: PlanArtifact): string {
  const lines: string[] = [`# ${plan.objective}`, ''];

  lines.push(
    `**Scope:** ${plan.dimensions.scope} · **Risk:** ${plan.dimensions.risk} · **Clarity:** ${plan.dimensions.clarity} · **Complexity:** ${plan.dimensions.complexity}`,
  );
  if (plan.dimensions.changeImpact.length > 0) {
    lines.push(
      `**Change impact:** ${plan.dimensions.changeImpact.join(', ')}`,
    );
  }
  lines.push('');

  if ((plan.findings?.length ?? 0) > 0) {
    lines.push('## Current-state findings', '');
    for (const item of plan.findings!) lines.push(`- ${item}`);
    lines.push('');
  }

  const rules = (plan.rules?.length ? plan.rules : plan.constraints).filter(
    (item) => item.trim().length > 0,
  );
  if (rules.length > 0) {
    lines.push('## Rules', '');
    for (const item of rules) lines.push(`- ${item}`);
    lines.push('');
  }

  if (plan.proposedStructure?.trim()) {
    lines.push(
      '## Proposed target structure',
      '',
      '```text',
      plan.proposedStructure.trim(),
      '```',
      '',
    );
  }

  if (plan.outputShape?.trim()) {
    lines.push(
      '## Output shape',
      '',
      '```text',
      plan.outputShape.trim(),
      '```',
      '',
    );
  }

  if (plan.assumptions.length > 0) {
    lines.push('## Assumptions', '');
    for (const item of plan.assumptions) lines.push(`- ${item}`);
    lines.push('');
  }
  if (plan.openQuestions.length > 0) {
    lines.push('## Open questions', '');
    for (const item of plan.openQuestions) lines.push(`- ${item}`);
    lines.push('');
  }
  if ((plan.rules?.length ?? 0) > 0 && plan.constraints.length > 0) {
    lines.push('## Constraints', '');
    for (const item of plan.constraints) lines.push(`- ${item}`);
    lines.push('');
  }

  const mermaid = buildDesktopPlanPhaseMermaid(plan);
  if (mermaid) {
    lines.push('## Flow', '', mermaid, '');
  }

  lines.push('## Phases', '');
  for (const [phaseIndex, phase] of plan.phases.entries()) {
    lines.push(`### Phase ${phaseIndex + 1} — ${phase.name}`, '');
    if (phase.purpose.trim() && phase.purpose.trim() !== phase.name.trim()) {
      lines.push(phase.purpose, '');
    }
    if (phase.successCriteria.length > 0) {
      lines.push('**Acceptance**', '');
      for (const criterion of phase.successCriteria.slice(0, 4)) {
        lines.push(`- ${criterion}`);
      }
      lines.push('');
    }
    for (const [stepIndex, step] of phase.steps.entries()) {
      const stepTitle = step.intent
        .replace(/^phase\s*\d+(?:\s+verif(?:y|ication))?\s*[—:\-–]\s*/i, '')
        .trim();
      lines.push(
        `#### ${phaseIndex + 1}.${stepIndex + 1} ${stepTitle || step.intent}`,
        '',
      );
      lines.push(step.actionSummary, '');
      const verifyPhase = /verify|test|check/i.test(phase.name);
      if (!verifyPhase && step.targetRefs.length > 0) {
        lines.push(
          `- **Files:** ${step.targetRefs
            .slice(0, 8)
            .map((ref: string) => `\`${ref}\``)
            .join(', ')}`,
        );
      }
      if (step.mustRead && step.mustRead.length > 0) {
        lines.push(
          `- **Need:** ${step.mustRead
            .map((ref: string) => `\`${ref}\``)
            .join(', ')}`,
        );
      }
      if (step.affected && step.affected.length > 0) {
        lines.push(
          `- **Affected:** ${step.affected
            .map((ref: string) => `\`${ref}\``)
            .join(', ')}`,
        );
      }
      if (step.expectedOutcome) {
        lines.push(`- **Done when:** ${step.expectedOutcome}`);
      }
      lines.push('');
    }
  }

  if ((plan.outOfScope?.length ?? 0) > 0) {
    lines.push('## Out of scope', '');
    for (const item of plan.outOfScope!) lines.push(`- ${item}`);
    lines.push('');
  }

  const alternatives = plan.alternatives.filter(
    (alternative) =>
      !/ship a narrower change limited to the highest-confidence targets first/i.test(
        alternative.summary,
      ),
  );
  if (alternatives.length > 0) {
    lines.push('## Alternatives / tradeoffs', '');
    for (const alternative of alternatives) {
      lines.push(`- ${alternative.summary}`);
      if (alternative.tradeoff) {
        lines.push(`  - *But:* ${alternative.tradeoff}`);
      }
    }
    lines.push('');
  }

  const risks = plan.risks.filter(
    (risk) => !/changes may expand beyond intended targets/i.test(risk.summary),
  );
  if (risks.length > 0) {
    lines.push('## Risks', '');
    for (const risk of risks) {
      const mitigation = risk.mitigation ? ` — *If so:* ${risk.mitigation}` : '';
      lines.push(`- **[${risk.severity}]** ${risk.summary}${mitigation}`);
    }
    lines.push('');
  }

  if (plan.verification.commands.length > 0) {
    lines.push('## Verification matrix', '', '| Concern | Command |', '|---|---|');
    const seen = new Map<string, number>();
    for (const command of plan.verification.commands) {
      const label = desktopVerificationConcern(command);
      const count = seen.get(label) ?? 0;
      seen.set(label, count + 1);
      const concern = count === 0 ? label : `${label} ${count + 1}`;
      lines.push(`| ${concern} | \`${command.replace(/\|/g, '\\|')}\` |`);
    }
    lines.push('');
  } else {
    const verification = [
      ...plan.verification.checks,
      ...plan.verification.manualQa,
    ].filter((part) => part.trim().length > 0);
    if (verification.length > 0) {
      lines.push('## Verification', '');
      for (const item of verification) lines.push(`- ${item}`);
      lines.push('');
    }
  }

  if (
    plan.rollback &&
    !/revert code\/config changes, restore prior data\/schema if touched/i.test(
      plan.rollback,
    )
  ) {
    lines.push('## Rollback', '', plan.rollback, '');
  }
  if (plan.approvalRequired) {
    lines.push('> Approval required before mutation.', '');
  }

  return lines.join('\n').trimEnd() + '\n';
}

/**
 * Prefer structured plan markdown; otherwise lightly promote plain plan text
 * (Objective:/Plan: labels) so MarkdownBody renders headings.
 */
export function resolvePlanDisplayText(options: {
  answer: string;
  plan?: PlanArtifact;
}): string {
  if (options.plan) return formatPlanAsMarkdown(options.plan);
  return promotePlainPlanText(options.answer);
}

/** Heuristic: turn serializePlanText labels into markdown headings. */
export function promotePlainPlanText(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return text;
  if (/^#\s/m.test(trimmed)) return text;

  const lines = trimmed.split('\n');
  const out: string[] = [];
  let sawPlan = false;

  for (const line of lines) {
    if (/^Objective:\s*/i.test(line)) {
      out.push(`# ${line.replace(/^Objective:\s*/i, '').trim()}`, '');
      continue;
    }
    if (/^Scope:\s*/i.test(line)) {
      out.push(`**${line.trim()}**`, '');
      continue;
    }
    if (/^Change impact:\s*/i.test(line)) {
      out.push(`**${line.trim()}**`, '');
      continue;
    }
    if (/^Assumptions:\s*$/i.test(line)) {
      out.push('## Assumptions', '');
      continue;
    }
    if (/^Open questions:\s*$/i.test(line)) {
      out.push('## Open questions', '');
      continue;
    }
    if (/^Constraints:\s*$/i.test(line)) {
      out.push('## Constraints', '');
      continue;
    }
    if (/^Plan:\s*$/i.test(line)) {
      out.push('## Plan', '');
      sawPlan = true;
      continue;
    }
    if (/^Alternatives \/ tradeoffs:\s*$/i.test(line)) {
      out.push('## Alternatives / tradeoffs', '');
      continue;
    }
    if (/^Risks \/ ifs:\s*$/i.test(line)) {
      out.push('## Risks', '');
      continue;
    }
    if (/^Verification:\s*/i.test(line)) {
      out.push('## Verification', '', line.replace(/^Verification:\s*/i, ''));
      continue;
    }
    if (/^Rollback:\s*/i.test(line)) {
      out.push('## Rollback', '', line.replace(/^Rollback:\s*/i, ''));
      continue;
    }
    if (sawPlan && /^\d+\.\s+\S/.test(line)) {
      out.push(`### ${line.trim()}`, '');
      continue;
    }
    if (sawPlan && /^\s+\d+\.\d+\.\s+/.test(line)) {
      out.push(`#### ${line.trim()}`, '');
      continue;
    }
    out.push(line);
  }

  return out.join('\n').trimEnd() + '\n';
}
