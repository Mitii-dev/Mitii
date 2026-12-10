/**
 * W10 host surface — read-only converge vs plan (no auto Steer / mutate).
 */

export type ConvergeOfferStatus = 'converged' | 'gaps';

export type ConvergeGapTask = {
  title: string;
  sourceRef?: string;
  write?: string[];
  detail?: string;
};

export type ConvergeOfferView = {
  status: ConvergeOfferStatus;
  summaryMarkdown: string;
  gapCount: number;
  scopeCreepPaths: string[];
  untouchedPlanTargets: string[];
  openQuestions: string[];
  gapTasks: ConvergeGapTask[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function asStringArray(value: unknown, max = 32): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim())
    .slice(0, max);
}

function parseGapTasks(value: unknown): ConvergeGapTask[] {
  if (!Array.isArray(value)) return [];
  const out: ConvergeGapTask[] = [];
  for (const raw of value) {
    if (!isRecord(raw) || typeof raw.title !== 'string' || !raw.title.trim()) {
      continue;
    }
    out.push({
      title: raw.title.trim(),
      ...(typeof raw.sourceRef === 'string' && raw.sourceRef.trim()
        ? { sourceRef: raw.sourceRef.trim() }
        : {}),
      ...(Array.isArray(raw.write)
        ? { write: asStringArray(raw.write, 16) }
        : {}),
      ...(typeof raw.detail === 'string' && raw.detail.trim()
        ? { detail: raw.detail.trim() }
        : {}),
    });
    if (out.length >= 16) break;
  }
  return out;
}

/**
 * Pull a host-visible converge offer from an AgentRunResult-shaped object.
 * Skipped / malformed reports return null (no banner noise).
 */
export function extractConvergeOffer(result: unknown): ConvergeOfferView | null {
  if (!isRecord(result)) return null;
  const converge = isRecord(result.converge) ? result.converge : null;
  if (!converge) return null;
  const status = converge.status;
  if (status !== 'converged' && status !== 'gaps') return null;
  const summary =
    typeof converge.summaryMarkdown === 'string'
      ? converge.summaryMarkdown.trim()
      : '';
  if (!summary) return null;
  const gaps = Array.isArray(converge.gaps) ? converge.gaps : [];
  const suggested = isRecord(converge.suggestedPatches)
    ? converge.suggestedPatches
    : {};
  return {
    status,
    summaryMarkdown: summary.slice(0, 2_000),
    gapCount: gaps.length,
    scopeCreepPaths: asStringArray(converge.scopeCreepPaths),
    untouchedPlanTargets: asStringArray(converge.untouchedPlanTargets),
    openQuestions: asStringArray(suggested.openQuestions, 12),
    gapTasks: parseGapTasks(suggested.gapTasks),
  };
}

function appendConvergeEvidence(
  lines: string[],
  offer: ConvergeOfferView,
): void {
  if (offer.gapTasks.length > 0) {
    lines.push('', 'Gap tasks:');
    for (const task of offer.gapTasks.slice(0, 12)) {
      const write =
        task.write && task.write.length > 0
          ? ` (${task.write.slice(0, 4).join(', ')})`
          : '';
      lines.push(`- ${task.title}${write}`);
    }
  }
  if (offer.openQuestions.length > 0) {
    lines.push('', 'Open questions:');
    for (const q of offer.openQuestions.slice(0, 8)) {
      lines.push(`- ${q}`);
    }
  }
  if (offer.untouchedPlanTargets.length > 0) {
    lines.push(
      '',
      `Untouched plan targets: ${offer.untouchedPlanTargets.slice(0, 8).join(', ')}`,
    );
  }
  if (offer.scopeCreepPaths.length > 0) {
    lines.push(
      '',
      `Scope creep paths (review, do not expand further): ${offer.scopeCreepPaths
        .slice(0, 8)
        .join(', ')}`,
    );
  }
}

/** Fixed Agent continue prompt from converge gaps (host CTA; never auto-fired). */
export function buildContinueFromConvergeGapsPrompt(
  offer: ConvergeOfferView,
): string {
  const lines: string[] = [
    'Continue from the converge report vs the approved plan. Close the gaps below; do not expand scope.',
    '',
    offer.summaryMarkdown.trim(),
  ];
  appendConvergeEvidence(lines, offer);
  return lines.join('\n');
}

/**
 * Multi-agent todo split — Agent prompt scoped to selected plan steps.
 * Host CTA; never auto-fired. Caller owns new-thread vs same-thread.
 */
export function buildSendSelectedTodosPrompt(input: {
  objective?: string;
  steps: readonly { title: string; detail?: string }[];
}): string {
  const focus = input.objective?.trim()
    ? `Parent plan objective: ${input.objective.trim()}\n\n`
    : '';
  const steps = input.steps
    .map((step) => {
      const title = step.title.trim();
      if (!title) return null;
      const detail = step.detail?.trim();
      return detail ? `- ${title}: ${detail}` : `- ${title}`;
    })
    .filter((line): line is string => Boolean(line))
    .slice(0, 16);
  const list =
    steps.length > 0
      ? steps.join('\n')
      : '- (selected plan steps — see approved plan pack)';
  return (
    `${focus}` +
    'Implement only the selected plan steps below in this Agent chat. ' +
    'Do not expand into other phases/steps unless blocked by a hard dependency. ' +
    'Prefer getPhase / approved plan targets for the selected work.\n\n' +
    `Selected steps:\n${list}`
  );
}

/**
 * G11 — fresh-context adversarial review after Build (host CTA; never auto-fired).
 * Uses converge evidence + plan objective only — no dig transcript dump.
 */
export function buildFreshContextVerifierPrompt(input: {
  offer: ConvergeOfferView;
  objective?: string;
}): string {
  const focus = input.objective?.trim()
    ? `Plan objective: ${input.objective.trim()}\n\n`
    : '';
  const lines: string[] = [
    `${focus}` +
      'Fresh-context adversarial review of the Build vs the approved plan. ' +
      'Ignore prior dig chat; use the plan twin and the converge evidence below.',
    '',
    '1. What claimed work is unsupported by changed files / converge gaps?',
    '2. Where did implementation expand past plan targetRefs (scope creep)?',
    '3. What verification from the plan was skipped or weak?',
    '4. Name the single highest-risk remaining defect before calling this done.',
    '',
    'Report findings only; do not patch unless the user asks next.',
    '',
    input.offer.summaryMarkdown.trim(),
  ];
  appendConvergeEvidence(lines, input.offer);
  return lines.join('\n');
}
