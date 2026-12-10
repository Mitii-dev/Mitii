import { sampleRecordValues } from "./sampleRecordValues";

const IDENTITY = ["id", "runId", "name", "slug", "key"] as const;

export type BoundIdentity = {
  path: string;
  field: string;
  value: string;
};

/**
 * Bind identity field names to values the records already store.
 */
export function bindIdentityValues(
  filesRead: readonly { path: string; excerpt?: string }[],
): BoundIdentity[] {
  const bound: BoundIdentity[] = [];
  for (const record of sampleRecordValues(filesRead)) {
    for (const field of IDENTITY) {
      const value = record.fields[field];
      if (!value) continue;
      bound.push({ path: record.path, field, value });
      if (bound.length >= 24) return bound;
    }
  }
  return bound;
}
