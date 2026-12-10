import {
  classifyPathsAgainstPlanTargets,
  type PlanPathAudit,
} from '@mitii/ui-core';

/**
 * G9 — Ask-mode prompt to audit a working tree / PR against plan targets.
 */

export function collectPlanWriteTargets(plan: {
  phases?: readonly {
    steps?: readonly { targetRefs?: readonly string[] }[];
  }[];
  steps?: readonly { targetRefs?: readonly string[] }[];
}): string[] {
  const out: string[] = [];
  for (const phase of plan.phases ?? []) {
    for (const step of phase.steps ?? []) {
      for (const ref of step.targetRefs ?? []) {
        if (ref.trim()) out.push(ref.trim());
      }
    }
  }
  for (const step of plan.steps ?? []) {
    for (const ref of step.targetRefs ?? []) {
      if (ref.trim()) out.push(ref.trim());
    }
  }
  return [...new Set(out)];
}

export function buildAuditDiffAgainstPlanPrompt(options: {
  objective?: string;
  savedPlanPath?: string;
  planTargets?: readonly string[];
  changedPaths?: readonly string[];
  audit?: PlanPathAudit;
}): string {
  const objective = options.objective?.trim();
  const savedPath = options.savedPlanPath?.trim();
  const targets = options.planTargets ?? [];
  const changed = options.changedPaths ?? [];
  const audit =
    options.audit ??
    (targets.length > 0 || changed.length > 0
      ? classifyPathsAgainstPlanTargets({
          planTargets: targets,
          changedPaths: changed,
        })
      : undefined);

  const lines: string[] = [];
  if (objective) lines.push(`Plan objective: ${objective}`, '');
  if (savedPath) {
    lines.push(`Saved plan: \`${savedPath}\``, '');
  } else {
    lines.push('Read the latest plan under `.mitii/plans/`.', '');
  }
  lines.push(
    'Audit the current working tree (or open PR diff) against the plan write targets.',
    'Do not implement. Report:',
    '1. Files changed that match plan targets',
    '2. Scope creep (changed outside plan)',
    '3. Plan targets still untouched',
    '4. Go / no-go for merge with the top fixes',
    '',
  );
  if (audit) {
    lines.push('Deterministic pre-check:');
    lines.push(
      `- Planned touched (${audit.plannedTouched.length}): ${
        audit.plannedTouched.slice(0, 24).join(', ') || '—'
      }`,
    );
    lines.push(
      `- Scope creep (${audit.scopeCreep.length}): ${
        audit.scopeCreep.slice(0, 24).join(', ') || '—'
      }`,
    );
    lines.push(
      `- Untouched targets (${audit.untouchedTargets.length}): ${
        audit.untouchedTargets.slice(0, 24).join(', ') || '—'
      }`,
    );
    lines.push('');
  }
  lines.push('Stay in Ask mode. Output an audit only.');
  return lines.join('\n');
}
