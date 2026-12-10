/**
 * Prefer repository evidence over package-script lines in plan findings.
 */
export function preferEvidenceFindings(
  evidence: readonly string[],
  findings: readonly string[],
): string[] {
  const useful = evidence.filter((fact) => !/declares script /i.test(fact));
  const preferred = useful.filter((fact) =>
    /sample:|identity|=|inventory|observed |behavior:|listed |tests:/i.test(fact),
  );
  return unique([...preferred, ...findings, ...useful]);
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
