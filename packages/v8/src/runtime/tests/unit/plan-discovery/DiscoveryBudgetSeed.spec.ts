import { describe, expect, it } from "vitest";
import {
  countBudgetFileReads,
  countDigLoopReads,
  DISCOVERY_DIG_LOOP_READ_REASON,
  DISCOVERY_FOCUS_PEEK_REASON,
  DISCOVERY_ROOT_PEEK_REASON,
  resolvePlanDiscoveryTaskSize,
  runDiscoveryPass,
} from "../../../helpers/plan-discovery";
import { resolvePlanModeDiscoveryBudget } from "../../../../modules/window-budget";

describe("discovery budget vs situation_pack seeds", () => {
  it("only dig-loop provenance counts toward dig floors", () => {
    expect(
      countDigLoopReads([
        { path: "README.md", reason: DISCOVERY_FOCUS_PEEK_REASON },
        { path: "docs/AUTHORING.md", reason: DISCOVERY_ROOT_PEEK_REASON },
        { path: "packages/runner/src/loader.js", reason: DISCOVERY_FOCUS_PEEK_REASON },
        {
          path: "packages/runner/src/catalog.js",
          reason: DISCOVERY_DIG_LOOP_READ_REASON,
        },
      ]),
    ).toBe(1);
  });

  it("countBudgetFileReads ignores situation_pack_* labels", () => {
    expect(
      countBudgetFileReads([
        { path: "package.json", reason: "situation_pack_focus" },
        { path: "README.md", reason: "situation_pack_surroundings" },
        { path: "packages/runner/src/loader.js", reason: DISCOVERY_DIG_LOOP_READ_REASON },
        { path: "docs/AUTHORING.md", reason: DISCOVERY_ROOT_PEEK_REASON },
        { path: "CONTRIBUTING.md", reason: DISCOVERY_FOCUS_PEEK_REASON },
      ]),
    ).toBe(3);
  });

  it("treats a defaulted task band as medium discovery size", () => {
    expect(
      resolvePlanDiscoveryTaskSize({
        taskBand: "medium",
        taskBandSource: "default",
        difficulty: "simple",
        planningHint: "none",
        scope: "single_location",
      }),
    ).toBe("medium");
  });

  it("resolvePlanDiscoveryTaskSize upgrades migrate-scale ballots to large", () => {
    expect(
      resolvePlanDiscoveryTaskSize({
        taskBand: "large",
        difficulty: "very_complex",
        planningHint: "long",
        scope: "repository",
      }),
    ).toBe("large");
    expect(
      resolvePlanDiscoveryTaskSize({
        taskBand: "small",
        difficulty: "very_complex",
        planningHint: "long",
        scope: "repository",
      }),
    ).toBe("large");
    expect(
      resolvePlanDiscoveryTaskSize({
        taskBand: "small",
        difficulty: "simple",
        planningHint: "none",
        scope: "file",
      }),
    ).toBe("small");
  });

  it("focus peeks do not satisfy dig-loop floor provenance", async () => {
    let digTurns = 0;
    const llm = {
      capabilities: {},
      async *complete(request: { toolChoice?: unknown; tools?: unknown[] }) {
        const isDig =
          Array.isArray(request.tools) &&
          request.tools.length > 0 &&
          request.toolChoice !== "none";
        if (isDig) {
          digTurns += 1;
          // medium maxIdleTurns=3 — list-only until idle deferral, then dig-loop reads.
          if (digTurns <= 3) {
            yield {
              type: "tool_call_delta" as const,
              toolCalls: [
                {
                  index: 0,
                  id: `list${digTurns}`,
                  name: "list_directory",
                  arguments: JSON.stringify({ path: `root_${digTurns}` }),
                },
              ],
            };
            yield {
              type: "completed" as const,
              finishReason: "tool_calls" as const,
            };
            return;
          }
          yield {
            type: "tool_call_delta" as const,
            toolCalls: [
              {
                index: 0,
                id: `r${digTurns}`,
                name: "read_file",
                arguments: JSON.stringify({
                  path: `packages/runner/src/file${digTurns}.js`,
                }),
              },
            ],
          };
          yield {
            type: "completed" as const,
            finishReason: "tool_calls" as const,
          };
          return;
        }
        const ready = digTurns >= 6;
        yield {
          type: "content_delta" as const,
          content: JSON.stringify({
            progressPct: ready ? 80 : 25,
            readyToDraft: ready,
            gaps: ready ? [] : ["more dig-loop reads"],
          }),
        };
        yield { type: "completed" as const, finishReason: "stop" as const };
      },
    };
    const tools = {
      execute: async () => ({ ok: true, output: "ok" }),
    };

    const result = await runDiscoveryPass({
      objective: "Plan a package layout migration",
      pack: {
        schemaVersion: 1,
        request: { text: "migrate" },
        scope: {
          focusPaths: [
            "README.md",
            "CONTRIBUTING.md",
            "docs/AUTHORING.md",
            "package.json",
          ],
        },
        navigation: { surroundings: [] },
      } as never,
      budget: resolvePlanModeDiscoveryBudget("medium", "standard"),
      tools,
      llm: llm as never,
      preferLiveResearch: true,
      taskSize: "medium",
      requireQualityFloor: false,
    });

    expect(
      result.brief.filesRead.some((f) => f.reason === DISCOVERY_FOCUS_PEEK_REASON),
    ).toBe(true);
    expect(
      countDigLoopReads(
        result.brief.filesRead.map((f) => ({
          path: f.path,
          reason: f.reason,
        })),
      ),
    ).toBeGreaterThanOrEqual(3);
    expect(result.reasonCodes).toContain("discovery_dig_idle_need_reads");
    expect(result.reasonCodes).toContain("discovery_dig_need_tests");
    expect(result.reasonCodes).not.toContain("discovery_dig_llm_ready");
  });

  it("preferLiveResearch does not hard-cap dig when pack focus is large", async () => {
    let digTurns = 0;
    const llm = {
      capabilities: {},
      async *complete(request: { toolChoice?: unknown; tools?: unknown[] }) {
        const isDig =
          Array.isArray(request.tools) &&
          request.tools.length > 0 &&
          request.toolChoice !== "none";
        if (isDig) {
          digTurns += 1;
          const paths = [
            "packages/runner/src/loader.js",
            "packages/schema/src/task.js",
            "packages/checks/src/index.js",
            "packages/adapters/src/index.js",
          ];
          if (digTurns <= paths.length) {
            const path = paths[digTurns - 1]!;
            yield {
              type: "tool_call_delta" as const,
              toolCalls: [
                {
                  index: 0,
                  id: `c${digTurns}`,
                  name: "read_file",
                  arguments: JSON.stringify({ path }),
                },
              ],
            };
            yield {
              type: "completed" as const,
              finishReason: "tool_calls" as const,
            };
            return;
          }
          yield { type: "content_delta" as const, content: "enough" };
          yield { type: "completed" as const, finishReason: "stop" as const };
          return;
        }
        // progress assessor — ready only after dig-source floor for large (4).
        const ready = digTurns >= 4;
        yield {
          type: "content_delta" as const,
          content: JSON.stringify({
            progressPct: ready ? 80 : 35,
            readyToDraft: ready,
            gaps: ready ? [] : ["more packages source"],
          }),
        };
        yield { type: "completed" as const, finishReason: "stop" as const };
      },
    };

    const tools = {
      execute: async () => ({ ok: true, output: "ok" }),
    };

    const focusPaths = [
      "package.json",
      "pnpm-workspace.yaml",
      "README.md",
      "CONTRIBUTING.md",
      "packages/runner",
      "packages/schema",
      "packages/checks",
      "packages/adapters",
      "docs/AUTHORING.md",
      "docs/CHECKS.md",
      "cases/js/projects/.gitkeep",
      "cases/python/atomic/.gitkeep",
      "cases/python/projects/.gitkeep",
      "loader/CLI/catalog",
      "runner/schema/checks",
      "scripts",
      "catalog",
    ];

    const result = await runDiscoveryPass({
      objective:
        "Goal: rewrite mitii-bench’s older case / folder structure into one clear layout",
      pack: {
        schemaVersion: 1,
        request: { text: "migrate cases layout" },
        scope: { focusPaths },
        navigation: { surroundings: focusPaths },
      } as never,
      budget: resolvePlanModeDiscoveryBudget("large", "standard"),
      tools,
      llm: llm as never,
      preferLiveResearch: true,
      taskSize: "large",
      requireQualityFloor: false,
    });

    expect(digTurns).toBeGreaterThanOrEqual(1);
    expect(result.modelTurns ?? 0).toBeGreaterThanOrEqual(1);
    expect(result.reasonCodes).toContain("discovery_model_loop_started");
    expect(result.reasonCodes).not.toContain("discovery_model_loop_read_cap");
    expect(
      result.brief.filesRead.every((f) => f.reason !== "situation_pack_focus"),
    ).toBe(true);
  });
});
