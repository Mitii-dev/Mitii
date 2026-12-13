import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { hashFocusFiles } from "../../helpers/memory/HashFocusFiles";
import { recallTurnMemory } from "../../helpers/memory/RecallTurnMemory";

describe("turn memory recall", () => {
  it("tags the selected slice and hashes live files", async () => {
    expect(
      recallTurnMemory([{ content: "logs live in .mitii/logs", lane: "procedural" }]),
    ).toEqual([
      "Index:\n- logs live in .mitii/logs",
      "[procedural] logs live in .mitii/logs",
    ]);
    expect(
      recallTurnMemory(
        [
          {
            content: "Moved the entrypoint.\nThen rewired imports and verified the package.",
            lane: "episodic",
          },
        ],
        "edit the entrypoint",
      )[1],
    ).toBe("[episodic] Moved the entrypoint.");
    expect(
      recallTurnMemory(
        [
          {
            content: "Moved the entrypoint.\nThen rewired imports and verified the package.",
            lane: "episodic",
          },
        ],
        "what did we do last run",
      )[1],
    ).toContain("rewired imports");

    const root = await mkdtemp(join(tmpdir(), "mitii-memory-"));
    await writeFile(join(root, "note.ts"), "export const n = 1;\n");
    const hashes = await hashFocusFiles(root, ["note.ts", "missing.ts"]);
    expect(hashes?.["note.ts"]).toMatch(/^[a-f0-9]{64}$/);
    expect(hashes?.["missing.ts"]).toBeUndefined();
  });
});
