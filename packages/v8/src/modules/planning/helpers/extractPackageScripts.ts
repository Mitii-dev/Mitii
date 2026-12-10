export type ObservedPackageScript = {
  manifestPath: string;
  name: string;
  command: string;
};

/**
 * Read declared scripts from a package manifest excerpt.
 */
export function extractPackageScripts(
  manifestPath: string,
  excerpt: string,
): ObservedPackageScript[] {
  if (!/(^|\/)package\.json$/i.test(manifestPath.replace(/\\/g, "/"))) {
    return [];
  }
  const scripts = parseScriptsObject(excerpt);
  return Object.entries(scripts)
    .filter(([name, command]) => name.trim() && command.trim())
    .slice(0, 24)
    .map(([name, command]) => ({
      manifestPath,
      name: name.trim().slice(0, 80),
      command: command.trim().slice(0, 200),
    }));
}

function parseScriptsObject(excerpt: string): Record<string, string> {
  const marker = excerpt.search(/"scripts"\s*:/);
  if (marker < 0) return {};
  const brace = excerpt.indexOf("{", marker);
  if (brace < 0) return {};
  let depth = 0;
  let end = -1;
  for (let index = brace; index < excerpt.length; index += 1) {
    const char = excerpt[index];
    if (char === "{") depth += 1;
    if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        end = index;
        break;
      }
    }
  }
  if (end < 0) return {};
  try {
    const parsed = JSON.parse(`{${excerpt.slice(brace, end + 1)}}`) as unknown;
    void parsed;
  } catch {
    // Fall through to pair matching when the excerpt is clipped JSON.
  }
  const body = excerpt.slice(brace + 1, end);
  const scripts: Record<string, string> = {};
  const pair = /"([^"]+)"\s*:\s*"((?:\\.|[^"\\])*)"/g;
  for (const match of body.matchAll(pair)) {
    const name = match[1]?.trim();
    const command = match[2]?.replace(/\\"/g, '"').trim();
    if (name && command) scripts[name] = command;
  }
  return scripts;
}
