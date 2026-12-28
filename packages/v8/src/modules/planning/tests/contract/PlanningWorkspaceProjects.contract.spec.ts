import { describe, expect, it } from "vitest";

import { PLANNING_REASON_CODES, planningInputSchema } from "../../index";
import { PLANNING_SCHEMA_VERSION } from "../../constants";
import {
  DISCOVERED_PLAN_SYSTEM,
  renderDiscoveredPlanUserPrompt,
} from "../../adapters/llm/discoveredPlanPrompt";

const base = {
  schemaVersion: PLANNING_SCHEMA_VERSION,
  query: "Show the cart",
  mode: "agent",
  route: "plan",
  planningDepth: "visible",
  evidence: {
    primaryIntent: "feature",
    secondaryIntents: [],
    scope: "module",
    complexity: "moderate",
    risk: "medium",
    clarity: "clear",
    targets: [],
    constraints: [],
    requestedOutcomes: [],
    recommendsPlanning: true,
    recommendsVerification: true,
    changeImpact: [],
  },
};

const project = {
  id: ".",
  packageManager: "npm",
  scripts: { build: "vite build", test: "vitest run" },
  testRoots: ["tests"],
};

describe("planning input: workspaceProjects", () => {
  it("accepts catalog projects", () => {
    const parsed = planningInputSchema.parse({ ...base, workspaceProjects: [project] });
    expect(parsed.workspaceProjects).toEqual([project]);
  });

  it("stays optional", () => {
    expect(planningInputSchema.parse(base).workspaceProjects).toBeUndefined();
  });

  it("rejects unknown keys, more than 24 scripts, and more than 8 projects", () => {
    expect(() =>
      planningInputSchema.parse({ ...base, workspaceProjects: [{ ...project, root: "." }] }),
    ).toThrow();
    const scripts = Object.fromEntries(
      Array.from({ length: 25 }, (_, index) => [`s${index}`, "echo"]),
    );
    expect(() =>
      planningInputSchema.parse({ ...base, workspaceProjects: [{ ...project, scripts }] }),
    ).toThrow();
    expect(() =>
      planningInputSchema.parse({
        ...base,
        workspaceProjects: Array.from({ length: 9 }, (_, index) => ({ id: `p${index}` })),
      }),
    ).toThrow();
  });

  it("lists the declared-tests reason code", () => {
    expect(PLANNING_REASON_CODES).toContain("plan_verify_declared_tests_added");
  });
});

describe("planning input: observedCommandOutputs", () => {
  const run = { command: "npm run test", output: "ℹ fail 0", exitCode: 0 };

  it("accepts recorded runs and stays optional", () => {
    expect(planningInputSchema.parse({ ...base, observedCommandOutputs: [run] }).observedCommandOutputs).toEqual([run]);
    expect(planningInputSchema.parse(base).observedCommandOutputs).toBeUndefined();
  });

  it("rejects unknown keys, empty or oversized output, and more than 16 runs", () => {
    expect(() =>
      planningInputSchema.parse({ ...base, observedCommandOutputs: [{ ...run, cwd: "." }] }),
    ).toThrow();
    expect(() =>
      planningInputSchema.parse({ ...base, observedCommandOutputs: [{ ...run, output: "" }] }),
    ).toThrow();
    expect(() =>
      planningInputSchema.parse({
        ...base,
        observedCommandOutputs: [{ ...run, output: "x".repeat(4_001) }],
      }),
    ).toThrow();
    expect(() =>
      planningInputSchema.parse({
        ...base,
        observedCommandOutputs: Array.from({ length: 17 }, () => run),
      }),
    ).toThrow();
  });

  it("lists the unobserved-expectation reason code", () => {
    expect(PLANNING_REASON_CODES).toContain("plan_verify_expect_output_unobserved_dropped");
  });
});

describe("discovered plan prompt: workspace catalog", () => {
  const brief = {
    schemaVersion: 1,
    objective: "Show the cart",
    filesRead: [{ path: "src/App.jsx", reason: "read" }],
    targets: [],
    proposedChangeSurfaces: [],
    discoveredConstraints: [],
    verificationHints: [],
    openQuestions: [],
    confidence: "medium",
  };

  it("renders catalog projects as engine-trusted facts", () => {
    const input = planningInputSchema.parse({
      ...base,
      workspaceProjects: [project],
      discoveryBrief: brief,
    });
    const prompt = renderDiscoveredPlanUserPrompt({
      input,
      discoveryBrief: input.discoveryBrief!,
    });
    expect(prompt).toContain('<workspace_catalog trust="engine">');
    expect(prompt).toContain('"testRoots": [\n');
    expect(prompt).toContain('"test": "vitest run"');
  });

  it("omits the block without catalog projects", () => {
    const input = planningInputSchema.parse({ ...base, discoveryBrief: brief });
    const prompt = renderDiscoveredPlanUserPrompt({
      input,
      discoveryBrief: input.discoveryBrief!,
    });
    expect(prompt).not.toContain("workspace_catalog");
  });

  it("tells the planner a build does not prove behavior", () => {
    expect(DISCOVERED_PLAN_SYSTEM).toContain("Never state that the repository has no tests");
    expect(DISCOVERED_PLAN_SYSTEM).toContain("A build or typecheck proves the code compiles");
  });
});
