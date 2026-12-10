import type { DiscoveryObservation } from "../../../modules/planning";
import type { GrantSurface } from "../../tools/CheckToolAgainstGrant";
import type { RuntimeToolExecutorPort } from "../../ports/RuntimeToolExecutorPort";

const SOURCE = /\.(?:[cm]?[jt]sx?|py|go|rs|java|kt)$/i;

/**
 * Attach document symbols and impact neighbors for files discovery already read.
 */
export async function navigateDiscoverySymbols(params: {
  observation: DiscoveryObservation;
  tools: RuntimeToolExecutorPort;
  grant: GrantSurface;
  toolCalls: number;
  maxToolCalls: number;
}): Promise<{ toolCalls: number }> {
  let toolCalls = params.toolCalls;
  const allowed = new Set(params.grant.allowedTools ?? []);
  const files = (params.observation.filesRead ?? []).filter((file) =>
    SOURCE.test(file.path),
  );

  if (allowed.has("document_symbol")) {
    for (const file of files.slice(0, 8)) {
      if (toolCalls >= params.maxToolCalls) break;
      const result = await params.tools.execute({
        toolId: "document_symbol",
        args: { path: file.path },
        grant: params.grant,
        invocationId: `discovery_symbols_${toolCalls + 1}`,
      });
      toolCalls += 1;
      if (!result.ok) continue;
      const symbols = extractSymbolNames(result.output);
      if (symbols.length === 0) continue;
      file.symbols = [...new Set([...(file.symbols ?? []), ...symbols])].slice(
        0,
        16,
      );
    }
  }

  if (allowed.has("analyze_change_impact")) {
    for (const file of files.slice(0, 4)) {
      if (toolCalls >= params.maxToolCalls) break;
      const result = await params.tools.execute({
        toolId: "analyze_change_impact",
        args: { path: file.path, direction: "dependents" },
        grant: params.grant,
        invocationId: `discovery_impact_${toolCalls + 1}`,
      });
      toolCalls += 1;
      if (!result.ok) continue;
      const neighbors = extractSymbolNames(result.output, true);
      const hits = [...(params.observation.searchHits ?? [])];
      for (const path of neighbors) {
        if (hits.some((hit) => hit.path === path)) continue;
        hits.push({ path, reason: "discovery_change_impact" });
      }
      params.observation.searchHits = hits.slice(0, 40);
    }
  }

  return { toolCalls };
}

function extractSymbolNames(output: unknown, paths = false): string[] {
  const text = typeof output === "string" ? output : safeJson(output);
  try {
    return walk(JSON.parse(text), paths).slice(0, 16);
  } catch {
    return [];
  }
}

function walk(value: unknown, paths: boolean): string[] {
  if (Array.isArray(value)) return value.flatMap((item) => walk(item, paths));
  if (!value || typeof value !== "object") return [];
  const record = value as Record<string, unknown>;
  const found: string[] = [];
  if (paths) {
    for (const key of ["path", "relativePath", "file"]) {
      if (typeof record[key] === "string") found.push(record[key] as string);
    }
  } else if (typeof record.name === "string" && record.name.length >= 3) {
    found.push(record.name);
  }
  for (const nested of Object.values(record)) {
    if (nested && typeof nested === "object") found.push(...walk(nested, paths));
  }
  return found;
}

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return "";
  }
}
