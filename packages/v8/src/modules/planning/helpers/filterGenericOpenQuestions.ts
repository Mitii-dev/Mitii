const GENERIC =
  /which outcome is in scope|which modules or packages are in scope/i;

/**
 * Drop scope templates once discovery already grounded the ask.
 */
export function filterGenericOpenQuestions(
  questions: readonly string[],
  grounded: boolean,
): string[] {
  if (!grounded) return [...questions];
  return questions.filter((question) => !GENERIC.test(question));
}

export function discoveryIsGrounded(brief: {
  confidence?: string;
  filesRead?: readonly unknown[];
  proposedChangeSurfaces?: readonly unknown[];
} | undefined): boolean {
  if (!brief) return false;
  return (
    brief.confidence !== "low" &&
    (brief.filesRead?.length ?? 0) > 0 &&
    (brief.proposedChangeSurfaces?.length ?? 0) > 0
  );
}
