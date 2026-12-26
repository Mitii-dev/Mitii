/**
 * Copy optional declared verify fields from a discovered draft step onto a
 * plan step. Omitted fields stay omitted so old drafts keep today's exit-0
 * settle behavior.
 */
export function draftDeclaredVerifyFields(entry: {
  verification?: string;
  expectedExit?: number;
  expectOutput?: string;
}): {
  verification?: string;
  expectedExit?: number;
  expectOutput?: string;
} {
  const verification = entry.verification?.trim();
  const expectOutput = entry.expectOutput?.trim();
  return {
    ...(verification
      ? { verification: verification.slice(0, 1_000) }
      : {}),
    ...(typeof entry.expectedExit === "number"
      ? { expectedExit: entry.expectedExit }
      : {}),
    ...(expectOutput ? { expectOutput: expectOutput.slice(0, 300) } : {}),
  };
}
