import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";

import { describe, expect, it } from "vitest";

import { NodeWorkspaceFileSystemAdapter } from "../index";
import { executeSearchFiles } from "../actions/ExecuteSearchFiles";
import { canonicalizeHostProjectStoreRelativePath } from "../internal/HostProjectStorePath";
import { resolveContainedPath } from "../internal/PathContainment";
import { createReadOnlyGrant } from "./fixtures/grants";

describe("host project store paths", () => {
  it("keeps search hits under the .mitii symlink as .mitii/plans/...", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "mitii-store-search-"));
    const sidecar = await mkdtemp(path.join(tmpdir(), "mitii-store-real-"));
    try {
      await mkdir(path.join(sidecar, "plans"), { recursive: true });
      await writeFile(
        path.join(sidecar, "plans", "run.md"),
        "Suite Ops plan body\n",
      );
      await symlink(sidecar, path.join(root, ".mitii"), "dir");
      const fileSystem = new NodeWorkspaceFileSystemAdapter();
      const climbing = path
        .relative(root, path.join(sidecar, "plans", "run.md"))
        .replace(/\\/g, "/");
      const result = await executeSearchFiles({
        arguments: { query: "Suite Ops", path: ".mitii/plans" },
        grant: createReadOnlyGrant(),
        workspaceRoot: root,
        fileSystem,
        workspaceTextSearch: {
          search: async () => ({
            matches: [{ path: climbing, line: 1, text: "Suite Ops plan body" }],
            truncated: false,
            backend: "ripgrep",
          }),
        },
        maxOutputBytes: 32_000,
      });
      const matches = (result.output as { matches: Array<{ path: string }> })
        .matches;
      expect(matches.length).toBeGreaterThan(0);
      expect(matches[0]?.path).toBe(".mitii/plans/run.md");
      expect(matches[0]?.path.includes("..")).toBe(false);
    } finally {
      await rm(root, { recursive: true, force: true });
      await rm(sidecar, { recursive: true, force: true });
    }
  });

  it("admits a climbing path that realpaths into the sidecar as in-store", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "mitii-store-admit-"));
    const sidecar = await mkdtemp(path.join(tmpdir(), "mitii-store-real-"));
    try {
      await mkdir(path.join(sidecar, "plans"), { recursive: true });
      await writeFile(path.join(sidecar, "plans", "run.md"), "plan\n");
      await symlink(sidecar, path.join(root, ".mitii"), "dir");
      const fileSystem = new NodeWorkspaceFileSystemAdapter();
      const climbing = path.relative(
        root,
        path.join(sidecar, "plans", "run.md"),
      );
      const contained = await resolveContainedPath({
        fileSystem,
        workspaceRoot: root,
        requestedPath: climbing,
        pathScopes: ["."],
      });
      expect(contained.relativePath).toBe(".mitii/plans/run.md");
      expect(
        await canonicalizeHostProjectStoreRelativePath({
          fileSystem,
          workspaceRoot: root,
          candidatePath: climbing,
        }),
      ).toBe(".mitii/plans/run.md");
    } finally {
      await rm(root, { recursive: true, force: true });
      await rm(sidecar, { recursive: true, force: true });
    }
  });
});
