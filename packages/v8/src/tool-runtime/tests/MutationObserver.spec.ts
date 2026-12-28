import { describe, expect, it } from "vitest";

import {
  InMemoryFileSystemAdapter,
  InMemoryProcessAdapter,
  MUTATION_TOOL_IDS,
  ToolRuntimePipeline,
  directory,
  file,
  type AppliedMutation,
} from "../index";
import { createReadOnlyGrant } from "./fixtures/grants";
import type { ToolGrant } from "../../modules/decision-policy";

const WORKSPACE = "/workspace";

const grant: ToolGrant = {
  maximumWorkspaceEffect: "write",
  allowedTools: [...createReadOnlyGrant().allowedTools, ...MUTATION_TOOL_IDS],
  allowedEffects: ["workspace_read", "workspace_write", "process_execute"],
  pathScopes: ["."],
  approvalMode: "never",
  limits: {
    maxToolCalls: 24,
    maxWallTimeMs: 90_000,
    maxOutputBytes: 256_000,
    maxConcurrentTools: 1,
  },
};

function createRuntime() {
  return new ToolRuntimePipeline({
    fileSystem: new InMemoryFileSystemAdapter(
      WORKSPACE,
      directory({ "a.ts": file("const x = 1;\n") }),
    ),
    process: new InMemoryProcessAdapter(async () => ({
      exitCode: 0,
      stdout: "",
      stderr: "",
      timedOut: false,
      cancelled: false,
      truncated: false,
    })),
  });
}

function call(runtime: ToolRuntimePipeline, toolName: string, args: unknown) {
  return runtime.execute({
    schemaVersion: 1,
    callId: "c1",
    toolName,
    arguments: args,
    grant,
    workspaceRoot: WORKSPACE,
  });
}

const edit = { path: "a.ts", oldText: "const x = 1;\n", newText: "const x = 2;\n" };

describe("ToolRuntimePipeline mutation observer", () => {
  it("reports before and after contents of an applied patch", async () => {
    const runtime = createRuntime();
    const seen: AppliedMutation[] = [];
    runtime.setMutationObserver((mutation) => seen.push(mutation));
    const result = await call(runtime, "apply_patch", {
      patches: [edit, { path: "b.ts", oldText: "", newText: "export {};\n" }],
    });
    expect(result.status).toBe("succeeded");
    expect(seen).toEqual([
      {
        callId: "c1",
        toolName: "apply_patch",
        files: [
          { path: "a.ts", before: "const x = 1;\n", after: "const x = 2;\n" },
          { path: "b.ts", before: null, after: "export {};\n" },
        ],
      },
    ]);
  });

  it("skips reads, dry runs, and failed patches", async () => {
    const runtime = createRuntime();
    const seen: AppliedMutation[] = [];
    runtime.setMutationObserver((mutation) => seen.push(mutation));
    await call(runtime, "read_file", { path: "a.ts" });
    await call(runtime, "apply_patch", { patches: [edit], dryRun: true });
    await call(runtime, "apply_patch", {
      patches: [{ ...edit, oldText: "missing" }],
    });
    expect(seen).toEqual([]);
  });

  it("keeps the tool result when the observer throws", async () => {
    const runtime = createRuntime();
    runtime.setMutationObserver(() => {
      throw new Error("observer failed");
    });
    const result = await call(runtime, "apply_patch", { patches: [edit] });
    expect(result.status).toBe("succeeded");
  });
});
