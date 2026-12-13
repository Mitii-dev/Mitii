import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION, type PlanArtifact } from "../../../../modules/planning";
import { getPhase, serializePlanExecutionPack } from "../../../helpers/campaign/GetPhase";
import { recallPlanMemoryFacts } from "../../../helpers/plan/recallPlanMemoryFacts";
import { commitPlanMemoryFacts } from "../../../helpers/plan/commitPlanMemoryFacts";
import { extractImportPaths } from "../../../../modules/planning";
import { completeDiscoverySamples } from "../../../helpers/plan-discovery/completeDiscoverySamples";

describe("plan memory and execution handoff", () => {
  it("recalls typed plan facts", async () => {
    const facts = await recallPlanMemoryFacts(
      {
        enrich: {
          memory: {
            retrieve: async () => ({
              facts: [
                "[architecture] plan: catalog emits id",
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
    expect(facts).toEqual(["[architecture] plan: catalog emits id"]);
  });

  it("clips recalled plan facts that exceed the planning input limit", async () => {
    const longFact = `[repository] plan: ${"cases layout ".repeat(50)} Files: cases. Live repository context stays current for these files.`;
    expect(longFact.length).toBeGreaterThan(500);
    const facts = await recallPlanMemoryFacts(
      {
        enrich: {
          memory: {
            retrieve: async () => ({
              facts: [longFact],
              reasonCodes: [],
            }),
          },
        },
      },
      "draft the layout plan",
      ["cases"],
    );
    expect(facts).toHaveLength(1);
    expect(facts[0]?.length).toBeLessThanOrEqual(500);
    expect(facts[0]?.startsWith("[repository] plan:")).toBe(true);
  });

  it("recalls typed plan facts by lane when the stored note is a plan fact", async () => {
    const facts = await recallPlanMemoryFacts(
      {
        enrich: {
          memory: {
            retrieve: async () => ({
              facts: [
                "[repository] plan: Cases live under cases/. Files: cases",
                "[episodic] route=execute | outcome: previous run",
                "plan: package.json declares script case:new",
              ],
              reasonCodes: [],
            }),
          },
        },
      },
      "draft the layout plan",
      ["cases"],
    );
    expect(facts).toEqual([
      "[repository] plan: Cases live under cases/. Files: cases",
    ]);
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
    expect(written.some((item) => item.startsWith("plan:"))).toBe(true);
  });

  it("stores architecture plan facts as repository notes", async () => {
    const tags: string[][] = [];
    await commitPlanMemoryFacts({
      deps: {
        memoryCommit: {
          commit: async (input) => {
            tags.push([...(input.tags ?? [])]);
            return { ok: true, reasonCodes: [] };
          },
        },
      },
      plan: samplePlan(),
      brief: undefined,
    });
    expect(tags.some((row) => row.includes("repository_note"))).toBe(true);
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
