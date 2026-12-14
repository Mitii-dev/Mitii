import { describe, expect, it } from "vitest";

import { StoreManager } from "../../helpers/store";
import {
  ensureWorkspaceRootBaseline,
  recordNewWorkspaceRootEntries,
} from "../../helpers/turn/ObserveWorkspaceRoot";
import { targetsRunCreatedPath } from "../../helpers/turn/RunCreatedPaths";

function lister(listings: Array<string[] | "fail" | "truncated">) {
  let call = 0;
  return {
    execute: async () => {
      const next = listings[Math.min(call++, listings.length - 1)]!;
      if (next === "fail") return { ok: false, reasonCode: "tool_failed" };
      return {
        ok: true,
        output: {
          entries: (next === "truncated" ? ["a"] : next).map((name) => ({ name })),
          truncated: next === "truncated",
        },
      };
    },
  } as never;
}

describe("workspace root observation", () => {
  it("marks entries that appeared during the run as run-created scratch", async () => {
    const store = StoreManager.create("root-observe");
    const tools = lister([["src", "package.json"], ["src", "package.json", "tmp-fixture"]]);
    await ensureWorkspaceRootBaseline({ store, tools, invocationId: "i1" });
    const appeared = await recordNewWorkspaceRootEntries({ store, tools, invocationId: "i1" });
    expect(appeared).toEqual(["tmp-fixture"]);
    expect(targetsRunCreatedPath(store, "delete_directory", { path: "tmp-fixture" })).toBe(true);
    expect(targetsRunCreatedPath(store, "delete_directory", { path: "src" })).toBe(false);
  });

  it("claims nothing when the listing fails or is truncated", async () => {
    for (const bad of ["fail", "truncated"] as const) {
      const store = StoreManager.create(`root-observe-${bad}`);
      const tools = lister([["src"], bad]);
      await ensureWorkspaceRootBaseline({ store, tools, invocationId: "i1" });
      expect(await recordNewWorkspaceRootEntries({ store, tools, invocationId: "i1" })).toEqual([]);
    }
  });

  it("does nothing without a tool executor", async () => {
    const store = StoreManager.create("root-observe-none");
    await ensureWorkspaceRootBaseline({ store, tools: undefined, invocationId: "i1" });
    expect(await recordNewWorkspaceRootEntries({ store, tools: undefined, invocationId: "i1" })).toEqual([]);
  });
});
