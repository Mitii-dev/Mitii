import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

import {
  BoundedWalker,
  NodeFileSystemAdapter,
} from "../../../helpers/shared";
import { WorkspaceScanner } from "../../../helpers/workspace/WorkspaceScanner";
import { WorkspaceIgnorePolicy } from "../../../helpers/workspace/utils/ws-ignore-policy/WorkspaceIgnorePolicy";
import { createRemoveIndexedFiles } from "../../../adapters/removeIndexedFiles";

async function scanWith(root: string, includePaths?: readonly string[]) {
  const fileSystem = new NodeFileSystemAdapter();
  const scanner = new WorkspaceScanner(
    new BoundedWalker(fileSystem),
    new WorkspaceIgnorePolicy({ fileSystem }),
  );
  const snapshot = await scanner.scan({
    roots: [root],
    maximumFiles: 50,
    ...(includePaths ? { includePaths } : {}),
  });
  return snapshot.entries
    .filter((entry) => entry.kind === "file")
    .map((entry) => entry.relativePath)
    .sort();
}

describe("WorkspaceScanner includePaths", () => {
  it("walks only the included files and their ancestor directories", async () => {
    const root = await mkdtemp(join(tmpdir(), "mitii-scoped-scan-"));
    try {
      await mkdir(join(root, "src", "deep"), { recursive: true });
      await mkdir(join(root, "other"), { recursive: true });
      await writeFile(join(root, "src", "a.ts"), "export const a = 1;\n");
      await writeFile(join(root, "src", "b.ts"), "export const b = 1;\n");
      await writeFile(join(root, "src", "deep", "c.ts"), "export const c = 1;\n");
      await writeFile(join(root, "other", "d.ts"), "export const d = 1;\n");

      expect(await scanWith(root, ["src/deep/c.ts", "./src/a.ts"])).toEqual([
        "src/a.ts",
        "src/deep/c.ts",
      ]);
      expect(await scanWith(root)).toHaveLength(4);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("omits missing and ignored paths from a scoped snapshot", async () => {
    const root = await mkdtemp(join(tmpdir(), "mitii-scoped-scan-ignore-"));
    try {
      await mkdir(join(root, "tmp"), { recursive: true });
      await mkdir(join(root, "src"), { recursive: true });
      await writeFile(join(root, ".gitignore"), "tmp/\n");
      await writeFile(join(root, "tmp", "cache.ts"), "x\n");
      await writeFile(join(root, "src", "a.ts"), "export const a = 1;\n");

      expect(
        await scanWith(root, ["tmp/cache.ts", "src/gone.ts", "src/a.ts", "../x.ts"]),
      ).toEqual(["src/a.ts"]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("createRemoveIndexedFiles", () => {
  it("removes each path from code and text indexes and reports failures", async () => {
    const removeFile = vi.fn(async (locator: { relativePath: string }) => {
      if (locator.relativePath === "bad.ts") throw new Error("boom");
      return {} as never;
    });
    const removeDocument = vi.fn(async () => ({}) as never);
    const remove = createRemoveIndexedFiles({
      codeWriter: { removeFile },
      textWriter: { removeDocument },
    });

    const result = await remove({
      workspace: "w",
      rootId: "r",
      relativePaths: ["a.ts", "bad.ts", "a.ts"],
      workspaceSnapshotId: "s",
      changedAt: 1,
    });

    expect(result).toEqual({
      removedRelativePaths: ["a.ts"],
      failedRelativePaths: ["bad.ts"],
    });
    expect(removeFile).toHaveBeenCalledTimes(2);
    expect(removeDocument).toHaveBeenCalledWith(
      { workspace: "w", rootId: "r", relativePath: "a.ts" },
      "s",
      1,
    );
  });
});
