import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  ensureRunStartedAt,
  recordBornThisRunDeleteTarget,
  targetsRunCreatedPath,
} from "../../helpers/turn/RunCreatedPaths";

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

function makeStore() {
  const slices = new Map<string, unknown>();
  return {
    getSlice: <T>(key: string) => slices.get(key) as T | undefined,
    setSlice: (key: string, value: unknown) => void slices.set(key, value),
  };
}

describe("nested run-created deletes", () => {
  it("records a nested file born during this run so guided cleanup needs no approval", () => {
    const root = mkdtempSync(join(tmpdir(), "mitii-born-"));
    roots.push(root);
    mkdirSync(join(root, "reports", "run-summaries"), { recursive: true });
    const store = makeStore();
    ensureRunStartedAt(store, Date.now() - 1_000);
    const relative = "reports/run-summaries/smoke-desktop.md";
    writeFileSync(join(root, relative), "# summary\n");
    recordBornThisRunDeleteTarget(store, root, "delete_file", { path: relative });
    expect(targetsRunCreatedPath(store, "delete_file", { path: relative })).toBe(
      true,
    );
  });

  it("does not treat a pre-existing nested file as run-created scratch", () => {
    const root = mkdtempSync(join(tmpdir(), "mitii-born-old-"));
    roots.push(root);
    mkdirSync(join(root, "reports"), { recursive: true });
    const relative = "reports/existing.md";
    writeFileSync(join(root, relative), "old\n");
    const store = makeStore();
    ensureRunStartedAt(store, Date.now() + 60_000);
    recordBornThisRunDeleteTarget(store, root, "delete_file", { path: relative });
    expect(targetsRunCreatedPath(store, "delete_file", { path: relative })).toBe(
      false,
    );
  });
});
