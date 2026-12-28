import { describe, expect, it } from "vitest";

import { StoreManager } from "../../helpers/store";
import { ToolCallCache } from "../../helpers/store/ToolCallCache";
import { TOOL_REPEAT_IDENTICAL_FAILURE } from "../../helpers/tool-recovery";
import { withRejectionIssues } from "../../helpers/turn/SettleToolCallWithCache";
import { runTurnLoopToolCalls } from "../../helpers/turn/RunTurnLoopToolCalls";
import type { RuntimeToolCall } from "../../ports/RuntimeModelPort";

type Executed = { ok: boolean; output?: unknown; reasonCode?: string; warnings?: string[] };

async function runBatch(calls: RuntimeToolCall[], respond: (toolId: string, index: number) => Executed) {
  const store = StoreManager.create("repeated-failures");
  const events: Array<Record<string, unknown>> = [];
  const executed: string[] = [];
  const batch = await runTurnLoopToolCalls({
    toolCalls: calls,
    grant: {
      allowedTools: ["run_command", "apply_patch", "read_file"],
      maximumWorkspaceEffect: "write",
      approvalMode: "never",
    },
    runId: "run-1",
    route: "execute",
    store,
    journal: [],
    messages: [],
    toolSummaries: [],
    denials: [],
    reasonCodes: [],
    toolCache: new ToolCallCache(),
    tools: {
      execute: async (input) => {
        if (input.toolId === "list_directory") return { ok: true, output: { entries: [] } };
        executed.push(input.toolId);
        return respond(input.toolId, executed.length);
      },
    },
    enableExtendedGates: false,
    sink: { push: (event: Record<string, unknown>) => events.push(event) } as never,
  });
  const contents = batch.messages
    .filter((message) => message.role === "tool")
    .map((message) => JSON.parse(String(message.content)) as Record<string, unknown>);
  const completed = events.filter((event) => event.type === "tool_completed");
  return { executed, contents, completed };
}

const patchCall = (id: string): RuntimeToolCall => ({
  callId: id,
  toolId: "apply_patch",
  args: { patches: [{ path: "src/a.ts", oldText: "f(a);", newText: "f(a;" }] },
});
const command = (id: string, argv = ["npm", "test"]): RuntimeToolCall => ({
  callId: id,
  toolId: "run_command",
  args: { argv },
});
const bracketRejection: Executed = {
  ok: false,
  reasonCode: "patch_syntax_invalid",
  warnings: ['Bracket imbalance after patch for "src/a.ts" (braces 0→0, parens 0→1). [line 3] This hunk\'s newText, compared with its oldText, has 1 unclosed "(" (or dropped ")").'],
  output: {
    rejectedPatch: { index: 1, of: 1, path: "src/a.ts", line: 3, oldTextHead: "f(a);", newTextHead: "f(a;" },
    path: "src/a.ts",
    currentContent: "x\ny\nf(a);\n",
  },
};
const failing = (stderr = "1 failing"): Executed => ({
  ok: true,
  output: { argv: ["npm", "test"], exitCode: 1, stdout: "", stderr, truncated: false },
});

describe("repeated tool failures", () => {
  it("two invalid patches then a valid one completes, with the reason and re-read guidance shown", async () => {
    const { executed, contents, completed } = await runBatch(
      [patchCall("p1"), patchCall("p2"), patchCall("p3")],
      (_tool, index) => (index < 3 ? bracketRejection : { ok: true, output: { changedFiles: ["src/a.ts"] } }),
    );
    expect(executed).toEqual(["apply_patch", "apply_patch", "apply_patch"]);
    const firstOutput = contents[0]?.output as { issues?: string[] };
    expect(firstOutput.issues?.[0]).toContain('1 unclosed "("');
    expect(contents[0]?.note).toBeUndefined();
    expect(String(contents[1]?.note)).toContain("2 rejected edits on src/a.ts. Re-read src/a.ts");
    expect(contents[2]).toMatchObject({ ok: true });
    expect(completed[0]?.outputPreview).toContain("patch_syntax_invalid: Bracket imbalance");
    expect(completed[0]?.outputPreview).toContain('patch 1/1 src/a.ts:3 old="f(a);" new="f(a;"');
    expect(completed[2]?.status).toBe("succeeded");
  });

  it("notes the second identical failure and refuses the third before it runs", async () => {
    const { executed, contents, completed } = await runBatch(
      [command("c1"), command("c2"), command("c3")],
      () => failing(),
    );
    expect(executed).toEqual(["run_command", "run_command"]);
    expect(contents[0]?.note).toBeUndefined();
    expect(String(contents[1]?.note)).toContain("identical to call #1");
    expect(contents[2]).toMatchObject({ ok: false, reason: TOOL_REPEAT_IDENTICAL_FAILURE });
    expect(String(contents[2]?.detail)).toContain("`npm test` already failed 2 times");
    expect(completed[2]).toMatchObject({ status: "failed", reasonCode: TOOL_REPEAT_IDENTICAL_FAILURE });
  });

  it("allows the retry once the tree changed", async () => {
    const { executed, contents } = await runBatch(
      [command("c1"), command("c2"), { ...patchCall("p1"), args: { patches: [{ path: "src/a.ts", oldText: "a", newText: "b" }] } }, command("c3")],
      (tool) => (tool === "apply_patch" ? { ok: true, output: { changedFiles: ["src/a.ts"] } } : failing()),
    );
    expect(executed).toEqual(["run_command", "run_command", "apply_patch", "run_command"]);
    expect(contents[3]?.reason).toBeUndefined();
  });

  it("never refuses polling: changed output or a timed-out run passes through", async () => {
    const changing = await runBatch(
      [command("c1"), command("c2"), command("c3"), command("c4")],
      (_tool, index) => failing(`waiting ${index}`),
    );
    expect(changing.executed).toHaveLength(4);
    expect(changing.contents.every((content) => content.note === undefined)).toBe(true);

    const timedOut = await runBatch(
      [command("c1"), command("c2"), command("c3")],
      () => ({ ok: true, output: { argv: ["npm", "test"], exitCode: null, stdout: "", stderr: "", truncated: false } }),
    );
    expect(timedOut.executed).toHaveLength(3);
  });

  it("does not carry a streak across a different command", async () => {
    const { executed } = await runBatch(
      [command("c1"), command("c2"), command("b1", ["npm", "run", "build"]), command("c3")],
      () => failing(),
    );
    expect(executed).toHaveLength(4);
  });

  it("keeps the rejection message next to attached content, issues first", () => {
    const merged = withRejectionIssues({ path: "a", currentContent: "x" }, ["why"]) as Record<string, unknown>;
    expect(Object.keys(merged)).toEqual(["issues", "path", "currentContent"]);
    expect(withRejectionIssues(undefined, ["why"])).toEqual({ issues: ["why"] });
    expect(withRejectionIssues({ a: 1 }, [" "])).toEqual({ a: 1 });
  });
});
