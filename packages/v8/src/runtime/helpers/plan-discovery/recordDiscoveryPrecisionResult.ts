import type { DiscoveryObservation } from "../../../modules/planning";

const NAVIGATION = new Set([
  "document_symbol",
  "workspace_symbol",
  "goto_definition",
  "find_type_definition",
  "find_references",
  "hover_symbol",
  "find_implementation",
  "call_hierarchy",
]);

/**
 * Keep navigation, impact, and script results on the discovery observation.
 */
export function recordDiscoveryPrecisionResult(
  observation: DiscoveryObservation,
  toolId: string,
  path: string | undefined,
  outputText: string,
): void {
  if (NAVIGATION.has(toolId) && path) {
    const names = extractNames(outputText);
    if (names.length > 0) {
      observation.filesRead = (observation.filesRead ?? []).map((file) =>
        file.path === path
          ? {
              ...file,
              symbols: [...new Set([...(file.symbols ?? []), ...names])].slice(
                0,
                16,
              ),
            }
          : file,
      );
    }
  }

  const paths = extractPaths(outputText);
  if (paths.length > 0) {
    const hits = [...(observation.searchHits ?? [])];
    for (const hit of paths) {
      if (hits.some((item) => item.path === hit)) continue;
      hits.push({ path: hit, reason: `discovery_${toolId}` });
    }
    observation.searchHits = hits.slice(0, 40);
  }

  const note = `${toolId}:${(path ?? paths[0] ?? "result").slice(0, 80)}`;
  observation.notes = [...(observation.notes ?? []), note].slice(0, 16);
}

function extractNames(outputText: string): string[] {
  try {
    return walkNames(JSON.parse(outputText)).slice(0, 16);
  } catch {
    return [];
  }
}

function walkNames(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap((item) => walkNames(item));
  if (!value || typeof value !== "object") return [];
  const record = value as Record<string, unknown>;
  const found =
    typeof record.name === "string" && record.name.length >= 3
      ? [record.name]
      : [];
  return [...found, ...Object.values(record).flatMap((item) => walkNames(item))];
}

function extractPaths(outputText: string): string[] {
  try {
    return [...new Set(walkPaths(JSON.parse(outputText)))].slice(0, 16);
  } catch {
    return [];
  }
}

function walkPaths(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap((item) => walkPaths(item));
  if (!value || typeof value !== "object") return [];
  const record = value as Record<string, unknown>;
  const found: string[] = [];
  for (const key of ["path", "relativePath", "file"]) {
    if (typeof record[key] === "string" && String(record[key]).includes("/")) {
      found.push(record[key] as string);
    }
  }
  return [...found, ...Object.values(record).flatMap((item) => walkPaths(item))];
}
