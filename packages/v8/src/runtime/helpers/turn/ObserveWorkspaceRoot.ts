/**
 * Entries that appear at the workspace root while the run acts are the run's
 * own work — scratch directories and files a program or patch created. Seeing
 * them lets cleanup of that scratch proceed without asking the user, whatever
 * tool created it (a patch, a script, a test runner).
 */

import type { RuntimeToolExecutorPort } from "../../ports/RuntimeToolExecutorPort";
import type { GrantSurface } from "../../tools/CheckToolAgainstGrant";
import { recordRunCreatedEntries } from "./RunCreatedPaths";

export const WORKSPACE_ROOT_LISTING_SLICE = "workspaceRootListing" as const;
const MAX_ENTRIES = 4_000;

type StoreLike = {
  getSlice: <T>(key: string) => T | undefined;
  setSlice: (key: string, value: unknown) => void;
};

const READ_ROOT_GRANT: GrantSurface = {
  allowedTools: ["list_directory"],
  maximumWorkspaceEffect: "read",
  allowedEffects: ["workspace_read"],
  approvalMode: "never",
  pathScopes: ["."],
};

async function listRoot(
  tools: RuntimeToolExecutorPort,
  invocationId: string,
): Promise<string[] | undefined> {
  try {
    const result = await tools.execute({
      toolId: "list_directory",
      args: { path: "." },
      grant: READ_ROOT_GRANT,
      invocationId,
    });
    if (!result.ok) return undefined;
    const output = result.output as
      | { entries?: Array<{ name?: unknown }>; truncated?: unknown }
      | undefined;
    if (!output || output.truncated === true) return undefined;
    const names = (output.entries ?? [])
      .map((entry) => entry.name)
      .filter((name): name is string => typeof name === "string");
    return names.length > MAX_ENTRIES ? undefined : names;
  } catch {
    return undefined;
  }
}

/** Capture the root listing once, before the run's first workspace change. */
export async function ensureWorkspaceRootBaseline(input: {
  store: StoreLike;
  tools: RuntimeToolExecutorPort | undefined;
  invocationId: string;
}): Promise<void> {
  if (!input.tools) return;
  if (input.store.getSlice<string[]>(WORKSPACE_ROOT_LISTING_SLICE)) return;
  const names = await listRoot(input.tools, `${input.invocationId}:root-before`);
  if (names) input.store.setSlice(WORKSPACE_ROOT_LISTING_SLICE, names);
}

/** Record root entries that appeared since the last listing as run-created. */
export async function recordNewWorkspaceRootEntries(input: {
  store: StoreLike;
  tools: RuntimeToolExecutorPort | undefined;
  invocationId: string;
}): Promise<string[]> {
  if (!input.tools) return [];
  const before = input.store.getSlice<string[]>(WORKSPACE_ROOT_LISTING_SLICE);
  if (!before) return [];
  const after = await listRoot(input.tools, `${input.invocationId}:root-after`);
  if (!after) return [];
  const known = new Set(before);
  const appeared = after.filter((name) => !known.has(name));
  input.store.setSlice(WORKSPACE_ROOT_LISTING_SLICE, after);
  if (appeared.length > 0) recordRunCreatedEntries(input.store, appeared);
  return appeared;
}
