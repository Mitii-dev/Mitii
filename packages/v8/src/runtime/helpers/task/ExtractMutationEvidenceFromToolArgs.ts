import type { MutationEvidence } from "../../../modules/task-list";

/**
 * Typed mutation evidence from successful tool args.
 * move_file → move; delete_* → delete; everything else with paths → write.
 */
export function extractMutationEvidenceFromToolArgs(
  args: unknown,
  toolId?: string,
): MutationEvidence[] {
  if (!args || typeof args !== "object") return [];
  const record = args as Record<string, unknown>;
  const tool = (toolId ?? "").toLowerCase();

  const from =
    typeof record.from === "string" && record.from.trim()
      ? record.from.trim()
      : undefined;
  const to =
    typeof record.to === "string" && record.to.trim()
      ? record.to.trim()
      : undefined;
  if (
    from &&
    to &&
    (tool.includes("move") || (!("path" in record) && !("patches" in record)))
  ) {
    return [{ kind: "move", from, to }];
  }

  const paths = collectPathValues(record);
  if (paths.length === 0) return [];

  const kind: MutationEvidence["kind"] =
    tool.includes("delete") || tool.includes("remove") ? "delete" : "write";
  return paths.map((path) =>
    kind === "delete"
      ? { kind: "delete" as const, path }
      : { kind: "write" as const, path },
  );
}

function collectPathValues(record: Record<string, unknown>): string[] {
  const out: string[] = [];
  const push = (value: unknown) => {
    if (typeof value === "string" && value.trim()) {
      out.push(value.trim());
    } else if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === "string" && item.trim()) out.push(item.trim());
        else if (item && typeof item === "object" && "path" in item) {
          const path = (item as { path?: unknown }).path;
          if (typeof path === "string" && path.trim()) out.push(path.trim());
        }
      }
    }
  };

  for (const key of [
    "path",
    "filePath",
    "file",
    "target",
    "paths",
    "files",
    "writePaths",
    "changedPaths",
  ]) {
    if (key in record) push(record[key]);
  }

  if ("patches" in record && Array.isArray(record.patches)) {
    for (const patch of record.patches) {
      if (patch && typeof patch === "object" && "path" in patch) {
        push((patch as { path?: unknown }).path);
      }
    }
  }

  // Standalone from/to without a paired move still count as touched paths.
  if (typeof record.from === "string") push(record.from);
  if (typeof record.to === "string") push(record.to);

  return [...new Set(out)].slice(0, 64);
}
