import type { ZodIssue } from "zod";

/**
 * Returns a copy of `value` without the keys a strict schema reported as
 * unrecognized (at any depth), plus how many keys were dropped. Other
 * issues are left for the next parse to report.
 */
export function dropUnrecognizedKeys(
  value: unknown,
  issues: readonly ZodIssue[],
): { value: unknown; dropped: number } {
  const copy: unknown = structuredClone(value);
  let dropped = 0;
  for (const issue of issues) {
    if (issue.code !== "unrecognized_keys") continue;
    const owner = resolvePath(copy, issue.path);
    if (!owner) continue;
    for (const key of issue.keys) {
      if (Object.prototype.hasOwnProperty.call(owner, key)) {
        delete owner[key];
        dropped += 1;
      }
    }
  }
  return { value: copy, dropped };
}

function resolvePath(
  root: unknown,
  path: ReadonlyArray<string | number>,
): Record<string, unknown> | null {
  let node: unknown = root;
  for (const segment of path) {
    if (!node || typeof node !== "object") return null;
    node = (node as Record<string | number, unknown>)[segment];
  }
  return node && typeof node === "object" && !Array.isArray(node)
    ? (node as Record<string, unknown>)
    : null;
}
