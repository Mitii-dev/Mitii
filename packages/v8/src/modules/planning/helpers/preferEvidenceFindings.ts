import { dropIdentityAndSampleDumps } from "./userFacingFindings";

/**
 * Prefer repository evidence over package-script lines in plan findings.
 * Identity and sample dumps stay out of the user-facing list.
 */
export function preferEvidenceFindings(
  evidence: readonly string[],
  findings: readonly string[],
): string[] {
  const useful = dropIdentityAndSampleDumps(
    evidence.filter((fact) => !/declares script /i.test(fact)),
  );
  return unique([
    ...dropIdentityAndSampleDumps(findings),
    ...useful,
  ]);
}

function unique(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const text = value.trim();
    if (!text || seen.has(text)) continue;
    seen.add(text);
    result.push(text);
  }
  return result;
}
