/**
 * Plan markdown presentation: drop duplicate headings, Phase-N prefixes,
 * generic boilerplate, and verify-step write dumps.
 */

const PHASE_PREFIX =
  /^phase\s*\d+(?:\s+verif(?:y|ication))?\s*[—:\-–]\s*/i;
const GENERIC_ACCEPTANCE = /^phase\s+\d+\s*\(.+\)\s+outcomes met$/i;
const GENERIC_ASSUMPTION =
  /existing behavior outside the stated targets|explicit targets in the request are the primary change surface/i;
const GENERIC_ALTERNATIVE =
  /ship a narrower change limited to the highest-confidence targets first/i;
const GENERIC_RISK = /changes may expand beyond intended targets/i;
const GENERIC_ROLLBACK =
  /revert code\/config changes, restore prior data\/schema if touched/i;

export function stripPhaseIntentPrefix(intent: string): string {
  const trimmed = intent.trim();
  const stripped = trimmed.replace(PHASE_PREFIX, "").trim();
  return stripped.length > 0 ? stripped : trimmed;
}

export function isRedundantPhasePurpose(
  phaseName: string,
  purpose: string,
): boolean {
  const name = phaseName.trim().toLowerCase();
  const text = purpose.trim();
  if (text.length === 0) return true;
  if (text.toLowerCase() === name) return true;
  const withoutPrefix = text.replace(PHASE_PREFIX, "").replace(/^phase\s+\d+:\s*/i, "").trim();
  if (withoutPrefix.toLowerCase() === name) return true;
  if (/^phase\s+\d+:/i.test(text) && withoutPrefix.toLowerCase() === name) {
    return true;
  }
  return false;
}

export function isGenericAcceptance(criterion: string): boolean {
  return GENERIC_ACCEPTANCE.test(criterion.trim());
}

export function isVerifyPhaseName(name: string): boolean {
  return /^(verify|test|check)\b/i.test(name.trim()) || /\bverify\b/i.test(name);
}

export function filterPlanAssumptions(items: readonly string[]): string[] {
  return items.filter((item) => !GENERIC_ASSUMPTION.test(item));
}

export function isGenericAlternative(summary: string): boolean {
  return GENERIC_ALTERNATIVE.test(summary);
}

export function isGenericRisk(summary: string): boolean {
  return GENERIC_RISK.test(summary);
}

export function isGenericRollback(text: string | undefined): boolean {
  return Boolean(text && GENERIC_ROLLBACK.test(text));
}

export function verificationConcernLabel(command: string): string {
  const cmd = command.trim().toLowerCase();
  if (/\binstall\b/.test(cmd)) return "Install";
  if (/\b(tsc|typecheck)\b/.test(cmd)) return "Typecheck";
  if (/\b(vitest|jest|pytest|test)\b/.test(cmd)) return "Tests";
  if (/\bcatalog\b/.test(cmd)) return "Catalog";
  if (/\bls-files\b/.test(cmd) || /\binventory\b/.test(cmd)) return "Inventory";
  if (/\bdoctor\b/.test(cmd)) return "Doctor";
  if (/\bmigrate\b/.test(cmd)) return "Migrate";
  if (/\b--help\b/.test(cmd)) return "CLI";
  if (/\bgit status\b/.test(cmd)) return "Working tree";
  if (/\blint\b/.test(cmd)) return "Lint";
  if (/\bbuild\b/.test(cmd)) return "Build";
  return "Check";
}
