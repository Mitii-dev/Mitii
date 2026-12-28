import { describe, expect, it } from "vitest";

import {
  WINDOW_BUDGET_SCHEMA_VERSION,
  deriveWindowPolicy,
} from "../../../modules/window-budget";
import { executeViaToolRuntime } from "../../adapters/tools/ExecuteViaToolRuntime";
import { StoreManager } from "../../helpers/store";
import { ToolCallCache } from "../../helpers/store/ToolCallCache";
import {
  DEFAULT_TOOL_RESULT_CONTENT_CHARS,
  toolResultContentChars,
} from "../../helpers/tool-serialize";
import { formatToolMessageContent } from "../../helpers/turn/TurnLoopToolEventHelpers";
import { runTurnLoopToolCalls } from "../../helpers/turn/RunTurnLoopToolCalls";

const policyStore = (contextWindowTokens: number) => {
  const store = StoreManager.create(`window-${contextWindowTokens}`);
  store.setSlice(
    "windowPolicy",
    deriveWindowPolicy({ schemaVersion: WINDOW_BUDGET_SCHEMA_VERSION, contextWindowTokens }),
  );
  return store;
};

const fileRead = (chars: number) => ({
  path: "src/big.ts",
  content: "x".repeat(chars),
  startLine: 1,
  endLine: 400,
  totalLines: 400,
});

describe("tool result size follows the window", () => {
  it("reads the budget from the window policy, with a named default", () => {
    const wide = toolResultContentChars(policyStore(200_000));
    const compact = toolResultContentChars(policyStore(32_000));
    expect(wide).toBeGreaterThan(20_000);
    expect(compact).toBeLessThan(wide);
    expect(compact).toBeLessThan(20_000);
    expect(compact).toBeGreaterThanOrEqual(DEFAULT_TOOL_RESULT_CONTENT_CHARS);
    expect(toolResultContentChars(StoreManager.create("no-policy"))).toBe(DEFAULT_TOOL_RESULT_CONTENT_CHARS);
  });

  it("passes a 20k-character read untruncated on a 200k window and windows it on a 32k window", () => {
    const meta = { ok: true, status: "succeeded" };
    const wide = JSON.parse(
      formatToolMessageContent(fileRead(20_000), meta, toolResultContentChars(policyStore(200_000))),
    ) as { output: { content: string }; outputTruncatedForModel?: boolean };
    expect(wide.output.content).toHaveLength(20_000);
    expect(wide.outputTruncatedForModel).toBeUndefined();

    const compactChars = toolResultContentChars(policyStore(32_000));
    const compact = JSON.parse(formatToolMessageContent(fileRead(20_000), meta, compactChars)) as {
      output: { content: string };
      outputTruncatedForModel?: boolean;
    };
    expect(compact.output.content.length).toBeLessThan(20_000);
    expect(compact.outputTruncatedForModel).toBe(true);
  });

  it("always returns valid JSON, even for nested output larger than the budget", () => {
    const nested = { result: { deep: { text: "y".repeat(50_000) } }, rows: [{ a: "z".repeat(30_000) }] };
    const message = formatToolMessageContent(nested, { ok: true, status: "succeeded", note: "n" }, 4_000);
    const parsed = JSON.parse(message) as Record<string, unknown>;
    expect(message.length).toBeLessThan(4_000 + 2_500);
    expect(parsed.outputTruncatedForModel).toBe(true);
    expect(parsed.note).toBe("n");
  });

  it("clips string output to the budget and keeps the note in front", () => {
    const message = formatToolMessageContent("a".repeat(10_000), { ok: true, status: "succeeded", note: "hi" }, 1_000);
    expect(message.startsWith("[hi]\n")).toBe(true);
    expect(message).toContain("…[truncated]");
    expect(message.length).toBeLessThan(1_100);
  });

  it("the turn loop hands the window budget to the tool runtime", async () => {
    const store = policyStore(200_000);
    const seen: Array<number | undefined> = [];
    await runTurnLoopToolCalls({
      toolCalls: [{ callId: "r1", toolId: "read_file", args: { path: "src/a.ts" } }],
      grant: { allowedTools: ["read_file"], maximumWorkspaceEffect: "read", approvalMode: "never" },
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
          seen.push(input.maxContentChars);
          return { ok: true, output: fileRead(10) };
        },
      },
      enableExtendedGates: false,
      sink: undefined,
    });
    expect(seen).toEqual([toolResultContentChars(store)]);
  });

  it("the tool-runtime adapter forwards the budget to the pipeline", async () => {
    const options: Array<Record<string, unknown>> = [];
    const port = executeViaToolRuntime({
      pipeline: {
        execute: async (_input: unknown, opts: Record<string, unknown>) => {
          options.push(opts);
          return { status: "succeeded", output: {}, warnings: [] };
        },
      } as never,
      workspaceRoot: "/repo",
    });
    await port.execute({
      toolId: "read_file",
      args: { path: "a" },
      grant: { allowedTools: ["read_file"], maximumWorkspaceEffect: "read", approvalMode: "never" },
      invocationId: "i1",
      maxContentChars: 12_345,
    });
    expect(options[0]?.maxContentChars).toBe(12_345);
  });
});
