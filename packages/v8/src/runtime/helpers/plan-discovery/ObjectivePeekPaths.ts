import { extractExplicitFilePaths } from "../../../modules/decision-policy";
import { dependencyManifestsFor } from "./DependencyManifests";

function uniquePaths(paths: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const path of paths) {
    const key = path.replace(/\\/g, "/").toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(path);
  }
  return out;
}

/**
 * Paths named in the ask that discovery should actually read. A dependency
 * ask also peeks the root manifest of its ecosystem, ahead of config guesses.
 */
export function extractObjectivePeekPaths(
  objective: string,
  options: { primaryIntent?: string; knownPaths?: readonly string[] } = {},
): string[] {
  const explicit = extractExplicitFilePaths(objective);
  const manifests =
    options.primaryIntent === "dependency"
      ? dependencyManifestsFor(objective, options.knownPaths)
      : [];
  const extras: string[] = [];
  const lower = objective.toLowerCase();
  if (/\bpackage\.json\b|\bvitest\b|\bnpm\b|\bpnpm\b/.test(lower)) {
    extras.push("package.json");
  }
  if (/\bvitest\b|\btesting library\b|\btest(s)?\b/.test(lower)) {
    extras.push("vite.config.js", "vite.config.ts", "vitest.config.ts");
  }
  if (/\breadme\b/.test(lower)) {
    extras.push("README.md");
  }
  return uniquePaths([...explicit, ...manifests, ...extras]).slice(0, 8);
}
