/**
 * Paths this run created — files from patches and entries (files or
 * directories) that appeared while a tool or program ran. A later delete of
 * such a path, or of anything inside a created directory, is scratch cleanup
 * of the agent's own work, not a destructive act on pre-existing user data.
 */

export const RUN_CREATED_PATHS_SLICE = "runCreatedPaths" as const;
const MAX_TRACKED_PATHS = 256;

type StoreLike = {
  getSlice: <T>(key: string) => T | undefined;
  setSlice: (key: string, value: unknown) => void;
};

function normalizePath(value: string): string {
  return value.trim().replace(/\\/g, "/").replace(/^\.\//, "").toLowerCase();
}

/** Record paths a successful mutation reports as newly created. */
export function recordRunCreatedPaths(store: StoreLike, output: unknown): void {
  if (!output || typeof output !== "object") return;
  const applied = (output as { applied?: unknown }).applied;
  if (!Array.isArray(applied)) return;
  const created = applied
    .filter(
      (entry): entry is { path: string; created: boolean } =>
        !!entry &&
        typeof entry === "object" &&
        (entry as { created?: unknown }).created === true &&
        typeof (entry as { path?: unknown }).path === "string",
    )
    .map((entry) => normalizePath(entry.path));
  if (created.length === 0) return;
  const prior = store.getSlice<string[]>(RUN_CREATED_PATHS_SLICE) ?? [];
  store.setSlice(
    RUN_CREATED_PATHS_SLICE,
    [...new Set([...prior, ...created])].slice(-MAX_TRACKED_PATHS),
  );
}

/** Record workspace-relative entries observed to appear during this run. */
export function recordRunCreatedEntries(
  store: StoreLike,
  entries: readonly string[],
): void {
  const created = entries
    .map((entry) => normalizePath(entry))
    .filter((entry) => entry.length > 0);
  if (created.length === 0) return;
  const prior = store.getSlice<string[]>(RUN_CREATED_PATHS_SLICE) ?? [];
  store.setSlice(
    RUN_CREATED_PATHS_SLICE,
    [...new Set([...prior, ...created])].slice(-MAX_TRACKED_PATHS),
  );
}

const DELETE_TOOLS = new Set(["delete_file", "delete_directory"]);

/** True when the call deletes only a path this run itself created. */
export function targetsRunCreatedPath(
  store: StoreLike,
  toolId: string,
  args: unknown,
): boolean {
  if (!DELETE_TOOLS.has(toolId)) return false;
  const path = (args as { path?: unknown } | null | undefined)?.path;
  if (typeof path !== "string" || path.trim().length === 0) return false;
  const created = store.getSlice<string[]>(RUN_CREATED_PATHS_SLICE) ?? [];
  const target = normalizePath(path).replace(/\/+$/, "");
  if (target.length === 0 || target === "." || target.startsWith("..")) {
    return false;
  }
  return created.some(
    (entry) => target === entry || target.startsWith(`${entry}/`),
  );
}
