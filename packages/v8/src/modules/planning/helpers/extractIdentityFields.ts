/**
 * Prefer identity fields the source already reads or emits.
 */
export function extractIdentityFields(fields: readonly string[]): string[] {
  const preferred = ["id", "runId", "name", "slug", "key"];
  return preferred.filter((name) => fields.includes(name));
}
