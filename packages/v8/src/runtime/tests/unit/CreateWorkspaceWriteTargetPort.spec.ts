import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { createWorkspaceWriteTargetPort } from "../../adapters/plan/CreateWorkspaceWriteTargetPort";

const roots: string[] = [];

async function workspace(gitignore: string): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "mitii-write-targets-"));
  roots.push(root);
  await writeFile(join(root, ".gitignore"), gitignore, "utf8");
  await mkdir(join(root, ".generated", "catalog"), { recursive: true });
  return root;
}

afterEach(async () => {
  while (roots.length > 0) {
    const root = roots.pop();
    if (root) await rm(root, { recursive: true, force: true });
  }
});

describe("createWorkspaceWriteTargetPort", () => {
  it("marks repo-ignored output generated and keeps source writable", async () => {
    const root = await workspace(".generated/\nreports/\n");
    const port = createWorkspaceWriteTargetPort(root);
    const result = await port.partitionWritable([
      "packages/runner/src/paths.js",
      ".generated/catalog/catalog.json",
      "reports/latest.json",
      "cases/js/README.md",
    ]);
    expect(result.generated).toEqual([
      ".generated/catalog/catalog.json",
      "reports/latest.json",
    ]);
    expect(result.writable).toEqual([
      "packages/runner/src/paths.js",
      "cases/js/README.md",
    ]);
  });

  it("does not treat scan-default ignores as generated without a repo rule", async () => {
    const root = await workspace("node_modules/\n");
    const port = createWorkspaceWriteTargetPort(root);
    const result = await port.partitionWritable([
      "assets/logo.svg",
      "data/seed.csv",
      "package-lock.lock",
    ]);
    expect(result.generated).toEqual([]);
    expect(result.writable).toHaveLength(3);
  });

  it("keeps paths outside the workspace writable", async () => {
    const root = await workspace(".generated/\n");
    const port = createWorkspaceWriteTargetPort(root);
    const result = await port.partitionWritable(["../elsewhere/file.txt"]);
    expect(result.writable).toEqual(["../elsewhere/file.txt"]);
    expect(result.generated).toEqual([]);
  });
});
