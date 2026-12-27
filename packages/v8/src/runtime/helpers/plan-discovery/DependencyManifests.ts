/**
 * Root dependency manifests discovery peeks for a dependency ask. A manifest
 * is chosen when the ask names its ecosystem or the workspace is known to
 * hold it. Add an entry to support another package manager.
 */
export const DEPENDENCY_MANIFESTS: ReadonlyArray<{ manifest: string; cue: RegExp }> = [
  { manifest: "package.json", cue: /\b(?:npm|pnpm|yarn|bun|node(?:\.js)?|javascript|typescript)\b/i },
  { manifest: "pyproject.toml", cue: /\b(?:pip|poetry|uv|python|pypi)\b/i },
  { manifest: "requirements.txt", cue: /\b(?:pip|requirements|python)\b/i },
  { manifest: "Cargo.toml", cue: /\b(?:cargo|crates?|rust)\b/i },
  { manifest: "go.mod", cue: /\bgo (?:get|mod)\b|\bgolang\b|\bgo modules?\b/i },
  { manifest: "Gemfile", cue: /\b(?:gems?|bundler?|ruby)\b/i },
  { manifest: "composer.json", cue: /\b(?:composer|php)\b/i },
];

/** Manifests to peek for a dependency ask, in registry order. */
export function dependencyManifestsFor(
  objective: string,
  knownPaths: readonly string[] = [],
): string[] {
  const known = new Set(knownPaths.map((path) => path.replace(/\\/g, "/").replace(/^\.\//, "")));
  return DEPENDENCY_MANIFESTS.filter(
    (entry) => entry.cue.test(objective) || known.has(entry.manifest),
  ).map((entry) => entry.manifest);
}

/** True when the path is a registered dependency manifest at any depth. */
export function isDependencyManifestPath(path: string): boolean {
  const name = path.replace(/\\/g, "/").split("/").pop() ?? "";
  return DEPENDENCY_MANIFESTS.some((entry) => entry.manifest === name);
}
