/**
 * Resolve relative imports from a source excerpt to workspace paths.
 */
export function extractImportPaths(path: string, excerpt: string): string[] {
  const dir = path.replace(/\\/g, "/").split("/").slice(0, -1).join("/");
  const found: string[] = [];
  const pattern =
    /(?:from\s+|import\s*\(|require\s*\()\s*["'](\.[^"']+)["']/g;
  for (const match of excerpt.matchAll(pattern)) {
    const spec = match[1];
    if (!spec) continue;
    const resolved = resolveRelative(dir, spec);
    if (resolved && !found.includes(resolved)) found.push(resolved);
    if (found.length >= 12) break;
  }
  return found;
}

function resolveRelative(dir: string, spec: string): string {
  const parts = [...(dir ? dir.split("/") : []), ...spec.split("/")];
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") {
      out.pop();
      continue;
    }
    out.push(part);
  }
  return out.join("/");
}
