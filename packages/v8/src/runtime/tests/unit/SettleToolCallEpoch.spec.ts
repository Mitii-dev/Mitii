import { describe, expect, it } from "vitest";

import { StoreManager } from "../../helpers/store";
import { ToolCallCache } from "../../helpers/store/ToolCallCache";
import { settleToolCallWithCache } from "../../helpers/turn/SettleToolCallWithCache";
import { buildIdempotencyKey } from "../../helpers/tool-journal/BuildIdempotencyKey";

function harness() {
  const store = StoreManager.create("epoch-1");
  const toolCache = new ToolCallCache();
  let journal: Awaited<ReturnType<typeof settleToolCallWithCache>>["journal"] =
    [];
  let n = 0;
  const run = async (
    toolId: string,
    args: unknown,
    effect: "read" | "mutate",
    execs: { count: number },
  ) => {
    n += 1;
    const result = await settleToolCallWithCache({
      journal,
      toolCache,
      store,
      toolId,
      args,
      effect,
      invocationId: `inv-${n}`,
      execute: async () => {
        execs.count += 1;
        return { ok: true, output: { n: execs.count } };
      },
    });
    journal = result.journal;
    return result;
  };
  return { run };
}

describe("workspace-epoch idempotency", () => {
  it("keys the same call differently across epochs", () => {
    const a = buildIdempotencyKey({ toolId: "t", args: { x: 1 }, epoch: 0 });
    const b = buildIdempotencyKey({ toolId: "t", args: { x: 1 }, epoch: 1 });
    expect(a).not.toBe(b);
  });

  it("re-runs a command after a successful mutation instead of replaying", async () => {
    const { run } = harness();
    const cmd = { argv: ["pnpm", "test"] };
    const execs = { count: 0 };
    const first = await run("run_readonly_command", cmd, "read", execs);
    expect(first.status).toBe("succeeded");
    const repeat = await run("run_readonly_command", cmd, "read", execs);
    expect(repeat.status).toBe("skipped_cache");
    await run("apply_patch", { path: "a.js" }, "mutate", { count: 0 });
    const afterEdit = await run("run_readonly_command", cmd, "read", execs);
    expect(afterEdit.status).toBe("succeeded");
    expect(execs.count).toBe(2);
  });

  it("treats an identical mutation after a prior mutation as a new call", async () => {
    const { run } = harness();
    const args = { path: "a.js", patches: [] };
    const execs = { count: 0 };
    const first = await run("apply_patch", args, "mutate", execs);
    expect(first.status).toBe("succeeded");
    // Another mutation moves the epoch, so the same args are a new call.
    const second = await run("apply_patch", args, "mutate", execs);
    expect(second.status).toBe("succeeded");
    expect(execs.count).toBe(2);
  });
});

describe("rejected tool detail", () => {
  it("keeps rejection warnings as output.issues for the model", async () => {
    const store = StoreManager.create("issues-1");
    const toolCache = new ToolCallCache();
    const result = await settleToolCallWithCache({
      journal: [],
      toolCache,
      store,
      toolId: "apply_patch",
      args: { patches: [{ oldText: "a", newText: "b" }] },
      effect: "mutate",
      invocationId: "inv-x",
      execute: async () => ({
        ok: false,
        reasonCode: "invalid_arguments",
        warnings: ["patches.0.path: path is required"],
      }),
    });
    expect(result.status).toBe("failed");
    expect(toolCache.get("inv-x")?.output).toEqual({
      issues: ["patches.0.path: path is required"],
    });
  });
});
