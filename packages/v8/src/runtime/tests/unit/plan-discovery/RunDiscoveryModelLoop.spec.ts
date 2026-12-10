import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION } from "../../../../modules/planning";
import { resolvePlanModeDiscoveryBudget } from "../../../../modules/window-budget";
import { buildReadonlyDiscoveryGrant } from "../../../helpers/plan-discovery/BuildReadonlyDiscoveryGrant";
import { runDiscoveryModelLoop } from "../../../helpers/plan-discovery/RunDiscoveryModelLoop";
import { runDiscoveryPass } from "../../../helpers/plan-discovery/RunDiscoveryPass";

describe("runDiscoveryModelLoop", () => {
  it("runs multi-turn tool research before drafting evidence", async () => {
    const calls: string[] = [];
    const llm = {
      capabilities: {},
      async *complete() {
        const turn = calls.length;
        if (turn === 0) {
          yield {
            type: "tool_call_delta" as const,
            toolCalls: [
              {
                index: 0,
                id: "c1",
                name: "read_file",
                arguments: '{"path":"src/App.jsx"}',
              },
            ],
          };
          yield { type: "completed" as const, finishReason: "tool_calls" as const };
          return;
        }
        yield { type: "content_delta" as const, content: "Enough evidence." };
        yield { type: "completed" as const, finishReason: "stop" as const };
      },
    };

    const tools = {
      execute: async (input: { toolId: string; args: unknown }) => {
        calls.push(input.toolId);
        return {
          ok: true,
          output: "export default function App(){ return null }",
        };
      },
    };

    const result = await runDiscoveryModelLoop({
      objective: "Plan notes UI in src/App.jsx",
      observation: {
        schemaVersion: PLANNING_SCHEMA_VERSION,
        objective: "Plan notes UI in src/App.jsx",
        filesRead: [],
        searchHits: [],
        explicitTargets: [],
        constraints: [],
        verificationHints: [],
        notes: [],
      },
      budget: resolvePlanModeDiscoveryBudget("medium", "standard"),
      llm: llm as never,
      tools,
      grant: buildReadonlyDiscoveryGrant({ readPaths: ["."] }),
      toolCalls: 0,
      fileReads: 0,
      searches: 0,
      requireToolsFirst: true,
    });

    expect(result.modelTurns).toBeGreaterThanOrEqual(1);
    expect(result.fileReads).toBeGreaterThanOrEqual(1);
    expect(result.observation.filesRead.some((f) => f.path === "src/App.jsx")).toBe(
      true,
    );
    expect(result.reasonCodes).toContain("discovery_model_loop_finished");
  });

  it("keeps digging past early natural stop until LLM progress is ready", async () => {
    let modelTurns = 0;
    const llm = {
      capabilities: {},
      async *complete() {
        modelTurns += 1;
        if (modelTurns === 1) {
          yield {
            type: "tool_call_delta" as const,
            toolCalls: [
              {
                index: 0,
                id: "c1",
                name: "read_file",
                arguments: '{"path":"src/App.jsx"}',
              },
            ],
          };
          yield { type: "completed" as const, finishReason: "tool_calls" as const };
          return;
        }
        if (modelTurns === 2) {
          // Early stop — progress scorer still incomplete → nudge.
          yield { type: "content_delta" as const, content: "I am done." };
          yield { type: "completed" as const, finishReason: "stop" as const };
          return;
        }
        if (modelTurns === 3) {
          yield {
            type: "tool_call_delta" as const,
            toolCalls: [
              {
                index: 0,
                id: "c2",
                name: "glob_files",
                arguments: '{"pattern":"src/**/*.jsx"}',
              },
              {
                index: 1,
                id: "c3",
                name: "read_file",
                arguments: '{"path":"src/NotesList.jsx"}',
              },
              {
                index: 2,
                id: "c4",
                name: "read_file",
                arguments: '{"path":"src/notes.test.jsx"}',
              },
            ],
          };
          yield { type: "completed" as const, finishReason: "tool_calls" as const };
          return;
        }
        yield { type: "content_delta" as const, content: "Floor met." };
        yield { type: "completed" as const, finishReason: "stop" as const };
      },
    };
    const tools = {
      execute: async (input: { toolId: string; args: unknown }) => {
        const args = input.args as { path?: string };
        return {
          ok: true,
          output: `body:${args.path ?? input.toolId}`,
        };
      },
    };

    const result = await runDiscoveryModelLoop({
      objective: "Plan notes UI across src/",
      observation: {
        schemaVersion: PLANNING_SCHEMA_VERSION,
        objective: "Plan notes UI across src/",
        filesRead: [],
        searchHits: [],
        explicitTargets: [],
        constraints: [],
        verificationHints: [],
        notes: [],
      },
      budget: resolvePlanModeDiscoveryBudget("medium", "standard"),
      llm: llm as never,
      tools,
      grant: buildReadonlyDiscoveryGrant({ readPaths: ["."] }),
      toolCalls: 0,
      fileReads: 0,
      searches: 0,
      requireToolsFirst: true,
      keepDiggingUntilFloor: true,
      taskSize: "medium",
      assessProgress: async ({ filesRead, searchHits }) => {
        const ready = filesRead.length >= 3 && searchHits.length >= 1;
        return {
          progressPct: ready ? 88 : 35,
          readyToDraft: ready,
          gaps: ready ? [] : ["more src components", "tests"],
          reasonCodes: ["discovery_progress_assess_ok"],
        };
      },
    });

    expect(result.reasonCodes).toContain("discovery_dig_until_floor");
    expect(
      result.reasonCodes.some((code) =>
        [
          "discovery_dig_nudge_continue",
          "discovery_dig_idle_need_reads",
        ].includes(code),
      ),
    ).toBe(true);
    expect(result.searches).toBeGreaterThanOrEqual(1);
    expect(result.fileReads).toBeGreaterThanOrEqual(3);
    expect(result.reasonCodes).toContain("discovery_dig_llm_ready");
    expect(result.progressPct).toBeGreaterThanOrEqual(75);
  });

  it("records dry-run soft-fail as verificationHints without dig hard-fail (W8b)", async () => {
    let modelTurns = 0;
    const llm = {
      capabilities: {},
      async *complete() {
        modelTurns += 1;
        if (modelTurns === 1) {
          yield {
            type: "tool_call_delta" as const,
            toolCalls: [
              {
                index: 0,
                id: "c1",
                name: "read_file",
                arguments: '{"path":"src/App.jsx"}',
              },
              {
                index: 1,
                id: "c2",
                name: "run_readonly_command",
                arguments: '{"command":"pnpm test"}',
              },
            ],
          };
          yield { type: "completed" as const, finishReason: "tool_calls" as const };
          return;
        }
        yield { type: "content_delta" as const, content: "Enough with soft-fail note." };
        yield { type: "completed" as const, finishReason: "stop" as const };
      },
    };
    const tools = {
      execute: async (input: { toolId: string }) => {
        if (input.toolId === "run_readonly_command") {
          return {
            ok: false,
            reasonCode: "command_exited_nonzero",
            output: "1 failing test",
          };
        }
        return { ok: true, output: "export default function App(){}" };
      },
    };

    const result = await runDiscoveryModelLoop({
      objective: "Plan notes UI in src/App.jsx",
      observation: {
        schemaVersion: PLANNING_SCHEMA_VERSION,
        objective: "Plan notes UI in src/App.jsx",
        filesRead: [],
        searchHits: [],
        explicitTargets: [],
        constraints: [],
        verificationHints: [],
        notes: [],
      },
      budget: resolvePlanModeDiscoveryBudget("medium", "standard"),
      llm: llm as never,
      tools,
      grant: buildReadonlyDiscoveryGrant({
        readPaths: ["."],
        taskSize: "medium",
      }),
      toolCalls: 0,
      fileReads: 0,
      searches: 0,
      requireToolsFirst: true,
      taskSize: "medium",
    });

    expect(result.reasonCodes).toContain("discovery_dry_run_checks_enabled");
    expect(result.reasonCodes).toContain("discovery_dry_run_check_soft_fail");
    expect(result.reasonCodes).toContain("discovery_model_loop_finished");
    expect(result.reasonCodes).not.toContain("discovery_model_loop_model_error");
    expect(
      result.observation.verificationHints.some(
        (hint) =>
          hint.kind === "test" &&
          hint.command === "pnpm test" &&
          hint.reason.includes("dry_run_soft_fail"),
      ),
    ).toBe(true);
    expect(result.observation.filesRead.some((f) => f.path === "src/App.jsx")).toBe(
      true,
    );
  });

  it("omits dry-run tool for small dig bands", async () => {
    const grant = buildReadonlyDiscoveryGrant({
      readPaths: ["."],
      taskSize: "small",
    });
    expect(grant.allowedTools).not.toContain("run_readonly_command");

    let sawReadonly = false;
    const llm = {
      capabilities: {},
      async *complete(req: { tools?: { name: string }[] }) {
        sawReadonly = (req.tools ?? []).some(
          (t) => t.name === "run_readonly_command",
        );
        yield { type: "content_delta" as const, content: "done" };
        yield { type: "completed" as const, finishReason: "stop" as const };
      },
    };
    const tools = {
      execute: async () => ({ ok: true, output: "ok" }),
    };

    const result = await runDiscoveryModelLoop({
      objective: "Tiny fix",
      observation: {
        schemaVersion: PLANNING_SCHEMA_VERSION,
        objective: "Tiny fix",
        filesRead: [],
        searchHits: [],
        explicitTargets: [],
        constraints: [],
        verificationHints: [],
        notes: [],
      },
      budget: resolvePlanModeDiscoveryBudget("small", "narrow"),
      llm: llm as never,
      tools,
      grant,
      toolCalls: 0,
      fileReads: 0,
      searches: 0,
      taskSize: "small",
    });

    expect(sawReadonly).toBe(false);
    expect(result.reasonCodes).not.toContain("discovery_dry_run_checks_enabled");
  });

  it("defers list-only idle and nudges read_file before stagnation", async () => {
    let modelTurns = 0;
    const toolChoiceByTurn: Array<"auto" | "required" | undefined> = [];
    const llm = {
      capabilities: {},
      async *complete(req: { toolChoice?: "auto" | "required" }) {
        modelTurns += 1;
        toolChoiceByTurn[modelTurns - 1] = req.toolChoice;
        // medium maxIdleTurns=3 — three list/tree turns before idle_need_reads.
        if (modelTurns <= 3) {
          yield {
            type: "tool_call_delta" as const,
            toolCalls: [
              {
                index: 0,
                id: `list_${modelTurns}`,
                name: "directory_tree",
                arguments: `{"path":"root_${modelTurns}"}`,
              },
            ],
          };
          yield { type: "completed" as const, finishReason: "tool_calls" as const };
          return;
        }
        if (modelTurns === 4) {
          yield {
            type: "tool_call_delta" as const,
            toolCalls: [
              {
                index: 0,
                id: "read_1",
                name: "read_file",
                arguments: '{"path":"packages/runner/src/loader.ts"}',
              },
              {
                index: 1,
                id: "read_2",
                name: "read_file",
                arguments: '{"path":"packages/schema/src/task.ts"}',
              },
              {
                index: 2,
                id: "read_3",
                name: "read_file",
                arguments: '{"path":"packages/checks/src/index.ts"}',
              },
            ],
          };
          yield { type: "completed" as const, finishReason: "tool_calls" as const };
          return;
        }
        yield { type: "content_delta" as const, content: "Ready after reads." };
        yield { type: "completed" as const, finishReason: "stop" as const };
      },
    };
    const tools = {
      execute: async (input: { toolId: string; args: unknown }) => {
        const args = input.args as { path?: string };
        if (input.toolId === "directory_tree") {
          return { ok: true, output: ".\n  src/\n  cases/" };
        }
        return { ok: true, output: `body:${args.path ?? input.toolId}` };
      },
    };

    const result = await runDiscoveryModelLoop({
      objective: "Plan mitii-bench loader/catalog migration",
      observation: {
        schemaVersion: PLANNING_SCHEMA_VERSION,
        objective: "Plan mitii-bench loader/catalog migration",
        filesRead: [],
        searchHits: [],
        explicitTargets: [],
        constraints: [],
        verificationHints: [],
        notes: [],
      },
      budget: resolvePlanModeDiscoveryBudget("medium", "standard"),
      llm: llm as never,
      tools,
      grant: buildReadonlyDiscoveryGrant({ readPaths: ["."] }),
      toolCalls: 0,
      fileReads: 0,
      searches: 0,
      requireToolsFirst: true,
      keepDiggingUntilFloor: true,
      taskSize: "medium",
      assessProgress: async ({ filesRead }) => {
        const ready = filesRead.length >= 3;
        return {
          progressPct: ready ? 82 : 25,
          readyToDraft: ready,
          gaps: ready
            ? []
            : ["packages/runner source", "packages/schema", "packages/checks"],
          reasonCodes: ["discovery_progress_assess_ok"],
        };
      },
    });

    expect(result.reasonCodes).toContain("discovery_dig_idle_need_reads");
    expect(result.reasonCodes).not.toContain("discovery_dig_stagnation_stop");
    expect(result.reasonCodes).toContain("discovery_dig_llm_ready");
    expect(result.fileReads).toBeGreaterThanOrEqual(3);
    expect(toolChoiceByTurn[3]).toBe("required");
  });

  it("keepDigging continues past soft turn budget until ready (not count-based draft)", async () => {
    let modelTurns = 0;
    const llm = {
      capabilities: {},
      async *complete() {
        modelTurns += 1;
        const path = `src/mod${modelTurns}.ts`;
        yield {
          type: "tool_call_delta" as const,
          toolCalls: [
            {
              index: 0,
              id: `c${modelTurns}`,
              name: "read_file",
              arguments: JSON.stringify({ path }),
            },
            {
              index: 1,
              id: `s${modelTurns}`,
              name: "search_files",
              arguments: JSON.stringify({ query: `mod${modelTurns}` }),
            },
          ],
        };
        yield { type: "completed" as const, finishReason: "tool_calls" as const };
      },
    };
    const tools = {
      execute: async () => ({ ok: true, output: "export const x = 1" }),
    };

    const softBudget = {
      maxModelTurns: 2,
      maxFileReads: 4,
      maxToolCalls: 8,
      maxSearches: 4,
    };

    const result = await runDiscoveryModelLoop({
      objective: "Plan a multi-file change across packages",
      observation: {
        schemaVersion: PLANNING_SCHEMA_VERSION,
        objective: "Plan a multi-file change across packages",
        filesRead: [],
        searchHits: [],
        explicitTargets: [],
        constraints: [],
        verificationHints: [],
        notes: [],
      },
      budget: softBudget,
      llm: llm as never,
      tools,
      grant: buildReadonlyDiscoveryGrant({ readPaths: ["."] }),
      toolCalls: 0,
      fileReads: 0,
      searches: 0,
      requireToolsFirst: true,
      keepDiggingUntilFloor: true,
      taskSize: "medium",
      assessProgress: async ({ filesRead, searchHits }) => {
        const ready = filesRead.length >= 3 && searchHits.length >= 1;
        return {
          progressPct: ready ? 85 : 40,
          readyToDraft: ready,
          gaps: ready ? [] : ["more modules"],
          reasonCodes: ["discovery_progress_assess_ok"],
        };
      },
    });

    expect(result.modelTurns).toBeGreaterThan(softBudget.maxModelTurns);
    expect(result.reasonCodes).toContain("discovery_dig_until_ready");
    expect(result.reasonCodes).toContain("discovery_dig_llm_ready");
    expect(result.reasonCodes).not.toContain("discovery_model_loop_turn_cap");
    expect(result.readyToDraft).toBe(true);
  });

  it("runDiscoveryPass invokes the model loop when llm+tools are provided", async () => {
    let modelTurns = 0;
    const llm = {
      capabilities: {},
      async *complete() {
        modelTurns += 1;
        if (modelTurns === 1) {
          yield {
            type: "tool_call_delta" as const,
            toolCalls: [
              {
                index: 0,
                id: "c1",
                name: "read_file",
                arguments: '{"path":"src/App.jsx"}',
              },
            ],
          };
          yield { type: "completed" as const, finishReason: "tool_calls" as const };
          return;
        }
        yield { type: "content_delta" as const, content: "done" };
        yield { type: "completed" as const, finishReason: "stop" as const };
      },
    };
    const tools = {
      execute: async () => ({ ok: true, output: "file body" }),
    };

    const result = await runDiscoveryPass({
      objective: "Notes app in src/App.jsx",
      budget: resolvePlanModeDiscoveryBudget("medium", "wide"),
      tools,
      llm: llm as never,
      preferLiveResearch: true,
      requireQualityFloor: false,
    });

    expect(result.modelTurns ?? 0).toBeGreaterThanOrEqual(1);
    expect(result.reasonCodes).toContain("discovery_model_loop_started");
    expect(result.brief.filesRead.some((f) => f.path === "src/App.jsx")).toBe(
      true,
    );
  });
});
