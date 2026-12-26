const LOCKFILE =
  /(?:^|\/)(?:package-lock\.json|pnpm-lock\.yaml|yarn\.lock|composer\.lock|Cargo\.lock)\b/i;
const IDENTITY_DUMP =
  /(?:^|\s)(?:id|runId|name|slug|key)=[^\s,]+/i;
const SAMPLE_DUMP = /(?:^|\s)sample:\s/i;
const TYPE_VALUE =
  /=(?:string|number|boolean|unknown|any|never|void|object|null|undefined)(?:\[\])?[;,]?$/i;

/**
 * Raw lockfile, identity, and type-annotation dumps are not plan findings.
 */
export function isIdentityOrSampleDump(finding: string): boolean {
  const text = finding.trim();
  if (!text) return false;
  if (LOCKFILE.test(text)) return true;
  if (SAMPLE_DUMP.test(text)) return true;
  if (IDENTITY_DUMP.test(text) && TYPE_VALUE.test(text)) return true;
  if (/^[^\s]+\s+(?:id|runId|name|slug|key)=/.test(text)) return true;
  return false;
}

const PATH_COUNT = /^(?:Observed \d+ paths under |Inventory\b)/i;
const TRUNCATED_BEHAVIOR = /behavior:\s+\S+\([^)]*$/;

/**
 * Inventory counts and cut-off behavior lines crowd out current-state findings.
 */
export function isNoisyPlanFinding(finding: string): boolean {
  const text = finding.trim();
  if (!text) return false;
  if (isIdentityOrSampleDump(text)) return true;
  if (PATH_COUNT.test(text)) return true;
  if (TRUNCATED_BEHAVIOR.test(text)) return true;
  return false;
}

export function dropIdentityAndSampleDumps(
  findings: readonly string[],
): string[] {
  return findings.filter((finding) => !isNoisyPlanFinding(finding));
}
