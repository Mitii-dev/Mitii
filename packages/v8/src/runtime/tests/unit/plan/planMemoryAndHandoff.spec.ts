import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION, type PlanArtifact } from "../../../../modules/planning";
import { getPhase, serializePlanExecutionPack } from "../../../helpers/campaign/GetPhase";
import { recallPlanMemoryFacts } from "../../../helpers/plan/recallPlanMemoryFacts";
import { commitPlanMemoryFacts } from "../../../helpers/plan/commitPlanMemoryFacts";
import { extractImportPaths } from "../../../../modules/planning";
import { completeDiscoverySamples } from "../../../helpers/plan-discovery/completeDiscoverySamples";

describe("plan memory and execution handoff", () => {
  it("recalls only plan evidence facts", async () => {
    const facts = await recallPlanMemoryFacts(
      {
        enrich: {
          memory: {
            retrieve: async () => ({
              facts: [
                "plan_evidence: catalog emits id",
                "route=execute | outcome: previous run",
              ],
              reasonCodes: [],
            }),
          },
        },
      },
      "Add JSON inventory",
      ["packages/runner/src/catalog.js"],
    );
    expect(facts).toEqual(["plan_evidence: catalog emits id"]);
  });

  it("writes plan facts through the memory commit port", async () => {
    const written: string[] = [];
    const count = await commitPlanMemoryFacts({
      deps: {
        memoryCommit: {
          commit: async (input) => {
            written.push(input.content);
            return { ok: true, reasonCodes: [] };
          },
        },
      },
      plan: samplePlan(),
      brief: undefined,
    });
    expect(count).toBeGreaterThan(0);
    expect(written.some((item) => item.startsWith("plan_evidence:"))).toBe(true);
  });

  it("passes findings, rules, mustRead, and symbols to the execute pack", () => {
    const pack = getPhase({ plan: samplePlan(), n: 1 });
    expect(pack).toBeTruthy();
    const text = serializePlanExecutionPack(pack!);
    expect(text).toContain("catalog emits id");
    expect(text).toContain("Keep existing ids");
    expect(text).toContain("read: packages/runner/src/loader.js");
    expect(text).toContain("symbols: collectCatalog");
  });

  it("reads unread data samples listed during discovery", async () => {
    const observation = {
      filesRead: [],
      listings: [
        {
          path: "cases/js/tasks/fullstack/todo-board",
          entries: ["task.yaml", "README.md"],
        },
      ],
      searchHits: [],
    };
    const read: string[] = [];
    await completeDiscoverySamples({
      observation,
      tools: {
        execute: async (call) => {
          const path = String((call.args as { path?: string }).path ?? "");
          read.push(path);
          return {
            ok: true,
            output: 'id: "fullstack-todo-board"\ntitle: "Todo board"',
          };
        },
      } as never,
      grant: {} as never,
      toolCalls: 0,
      fileReads: 0,
      maxToolCalls: 8,
      maxFileReads: 8,
    });
    expect(read).toEqual([
      "cases/js/tasks/fullstack/todo-board/task.yaml",
    ]);
    expect(observation.filesRead[0]?.path).toBe(
      "cases/js/tasks/fullstack/todo-board/task.yaml",
    );
  });

  it("resolves relative imports for discovery follow-up", () => {
    expect(
      extractImportPaths(
        "packages/runner/src/catalog.js",
        'import { discoverTasks } from "./loader.js";',
      ),
    ).toEqual(["packages/runner/src/loader.js"]);
  });
});

function samplePlan(): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Add JSON inventory",
    findings: ["catalog emits id"],
    rules: ["Keep existing ids"],
    assumptions: [],
    openQuestions: [],
    contextReviewed: [],
    constraints: [],
    dimensions: {
      scope: "module",
      risk: "low",
      clarity: "clear",
      complexity: "simple",
      changeImpact: ["code"],
    },
    phases: [
      {
        id: "phase-1",
        name: "Change",
        purpose: "Ship",
        dependencies: [],
        successCriteria: [],
        steps: [
          {
            id: "step-1",
            intent: "Update the catalog",
            targetRefs: ["packages/runner/src/catalog.js"],
            actionSummary: "Extract collectCatalog",
            expectedOutcome: "Mapper exists",
            riskLevel: "low",
            mustRead: ["packages/runner/src/loader.js"],
            symbols: ["collectCatalog"],
          },
        ],
      },
    ],
    risks: [],
    alternatives: [],
    verification: { checks: [], manualQa: [], commands: ["pnpm test"] },
    approvalRequired: false,
    processHintsApplied: [],
  };
}
