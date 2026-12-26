import type { AgentRunResult } from '@mitii/sdk';

type ClarificationSuspension = NonNullable<AgentRunResult['suspension']>;

export function formatClarificationPrompt(
  suspension: ClarificationSuspension,
): string {
  const lines: string[] = [];
  for (const finding of suspension.clarificationContext ?? []) {
    if (finding.trim()) lines.push(finding.trim());
  }
  lines.push(
    (
      suspension.clarificationPrompt ??
      suspension.rationale ??
      'Clarification required'
    ).trim(),
  );
  const options = [...(suspension.clarificationOptions ?? [])].sort(
    (a, b) => Number(Boolean(b.recommended)) - Number(Boolean(a.recommended)),
  );
  options.forEach((option, index) => {
    const mark = option.recommended ? ' (recommended)' : '';
    const detail = option.reason ?? option.description;
    lines.push(
      `${index + 1}. ${option.label}${mark}${detail ? ` — ${detail}` : ''}`,
    );
  });
  if (options.length > 0) {
    lines.push('Enter a number, option label, or your own answer.');
  }
  return `${lines.join('\n')}\n> `;
}

export function resolveClarificationCliAnswer(
  raw: string,
  suspension: ClarificationSuspension,
): string {
  const trimmed = raw.trim();
  const options = [...(suspension.clarificationOptions ?? [])].sort(
    (a, b) => Number(Boolean(b.recommended)) - Number(Boolean(a.recommended)),
  );
  const asNumber = Number.parseInt(trimmed, 10);
  if (
    Number.isInteger(asNumber) &&
    asNumber >= 1 &&
    asNumber <= options.length &&
    String(asNumber) === trimmed
  ) {
    return options[asNumber - 1]!.id;
  }
  const byLabel = options.find(
    (option) => option.label.toLowerCase() === trimmed.toLowerCase(),
  );
  return byLabel?.id ?? trimmed;
}
