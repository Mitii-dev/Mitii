import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";

/** Hash live workspace files so anchored notes can be checked. */
export async function hashFocusFiles(
  workspaceRoot: string | undefined,
  paths: readonly string[],
): Promise<Record<string, string> | undefined> {
  if (!workspaceRoot?.trim()) return undefined;
  const hashes: Record<string, string> = {};
  for (const path of paths.slice(0, 16)) {
    const relative = path.replace(/\\/g, "/").trim();
    if (!relative || relative.includes("..")) continue;
    const full = isAbsolute(relative) ? relative : join(workspaceRoot, relative);
    try {
      const content = await readFile(full);
      hashes[relative] = createHash("sha256").update(content).digest("hex");
    } catch {
      // Missing files stay unhashed.
    }
  }
  return Object.keys(hashes).length > 0 ? hashes : undefined;
}
