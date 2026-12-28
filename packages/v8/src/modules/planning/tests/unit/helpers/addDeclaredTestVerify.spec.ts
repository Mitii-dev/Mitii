import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION } from "../../../constants";
import type {
  PlanArtifact,
  PlanningParsedInput,
  PlanningWorkspaceProject,
} from "../../../contracts";
import { addDeclaredTestVerify } from "../../../helpers/addDeclaredTestVerify";
import { validatePlan } from "../../../helpers/ValidatePlan";

const REACT_APP: PlanningWorkspaceProject = {
  id: ".",
  packageManager: "npm",
  scripts: { dev: "vite", build: "vite build", test: "vitest run" },
  testRoots: ["tests"],
};

function input(
  overrides: Partial<PlanningParsedInput> = {},
): PlanningParsedInput {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    query: "Show the logged-in user's cart",
    mode: "agent",
    route: "plan",
    planningDepth: "visible",
    explorationDepth: "auto",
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
      changeImpact: ["code"],
    },
    budgetTokens: 1_200,
    workspaceProjects: [REACT_APP],
    ...overrides,
  } as PlanningParsedInput;
}

/** Shape of the step-04 plan: code changes verified only by a build. */
function plan(params: { write?: string[]; verify?: string } = {}): PlanArtifact {
  const verify = params.verify ?? "npm run build";
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Show the logged-in user's cart",
    assumptions: [],
    openQuestions: [],
    contextReviewed: [],
    constraints: [],
    dimensions: {
      scope: "module",
      risk: "medium",
      clarity: "clear",
      complexity: "moderate",
      changeImpact: ["code"],
    },
    phases: [
      {
        id: "phase-1",
        name: "Phase 1 — Cart state",
        purpose: "Load the cart",
        steps: [
          {
            id: "change-1",
            intent: "Load the cart at app level",
            targetRefs: params.write ?? ["src/api/cart.js", "src/auth/AuthContext.jsx"],
            write: params.write ?? ["src/api/cart.js", "src/auth/AuthContext.jsx"],
            actionSummary: "Add cart API and load it after login or restore",
            expectedOutcome: "Cart loads once per session",
            riskLevel: "low",
          },
        ],
        dependencies: [],
        successCriteria: [],
      },
      {
        id: "phase-verify",
        name: "Verify",
        purpose: "Prove",
        steps: [
          {
            id: "verify-build",
            intent: "Build the app",
            targetRefs: [],
            actionSummary: `Run \`${verify}\``,
            expectedOutcome: "Build passes",
            verification: verify,
            riskLevel: "low",
          },
        ],
        dependencies: ["phase-1"],
        successCriteria: [],
      },
    ],
    risks: [],
    alternatives: [],
    verification: { checks: [], manualQa: [], commands: [verify] },
    approvalRequired: false,
    processHintsApplied: [],
  };
}

function verifyCommands(result: PlanArtifact): string[] {
  return result.phases
    .find((phase) => phase.id === "phase-verify")!
    .steps.map((step) => step.verification ?? "");
}

describe("addDeclaredTestVerify", () => {
  it("adds the declared test script to a build-only Verify when the project has tests", () => {
    const result = addDeclaredTestVerify(plan(), input());
    expect(result.added).toBe("npm test");
    expect(verifyCommands(result.plan)).toEqual(["npm run build", "npm test"]);
    expect(result.plan.verification.commands).toEqual(["npm run build", "npm test"]);
  });

  it("validatePlan adds it with a reason code", () => {
    const result = validatePlan({ plan: plan(), input: input() });
    expect(result.ok).toBe(true);
    expect(result.reasonCodes).toContain("plan_verify_declared_tests_added");
    expect(verifyCommands(result.plan)).toContain("npm test");
  });

  it("adds nothing when the project has no tests on disk", () => {
    const result = addDeclaredTestVerify(
      plan(),
      input({ workspaceProjects: [{ ...REACT_APP, testRoots: [] }] }),
    );
    expect(result.added).toBeUndefined();
    expect(verifyCommands(result.plan)).toEqual(["npm run build"]);
  });

  it("counts tests discovery listed beside the sources", () => {
    const result = addDeclaredTestVerify(
      plan(),
      input({
        workspaceProjects: [{ ...REACT_APP, testRoots: [] }],
        discoveryBrief: {
          schemaVersion: 1,
          objective: "cart",
          filesRead: [],
          listings: [{ path: "src/api", entries: ["cart.js", "cart.test.js"] }],
          targets: [],
          proposedChangeSurfaces: [],
          discoveredConstraints: [],
          verificationHints: [],
          openQuestions: [],
          confidence: "medium",
        } as unknown as PlanningParsedInput["discoveryBrief"],
      }),
    );
    expect(result.added).toBe("npm test");
  });

  it("keeps a plan that already runs a test command", () => {
    const result = addDeclaredTestVerify(
      plan({ verify: "npm test -- tests/cart.test.jsx" }),
      input(),
    );
    expect(result.added).toBeUndefined();
  });

  it("keeps a documentation-only plan", () => {
    const result = addDeclaredTestVerify(plan({ write: ["README.md", "PRODUCT.md"] }), input());
    expect(result.added).toBeUndefined();
  });

  it("adds nothing without catalog projects", () => {
    const result = addDeclaredTestVerify(plan(), input({ workspaceProjects: undefined }));
    expect(result.added).toBeUndefined();
  });

  it.each([
    ["placeholder", 'echo "Error: no test specified" && exit 1'],
    ["watch mode", "vitest --watch"],
    ["browser suite", "wdio run wdio.conf.ts"],
  ])("skips a %s test script", (_label, command) => {
    const result = addDeclaredTestVerify(
      plan(),
      input({ workspaceProjects: [{ ...REACT_APP, scripts: { test: command } }] }),
    );
    expect(result.added).toBeUndefined();
  });

  it("falls back to another runnable test script", () => {
    const result = addDeclaredTestVerify(
      plan(),
      input({
        workspaceProjects: [
          {
            ...REACT_APP,
            scripts: { test: "wdio run wdio.conf.ts", "test:unit": "vitest run" },
          },
        ],
      }),
    );
    expect(result.added).toBe("npm run test:unit");
  });

  it("runs the owning workspace member's script from its folder", () => {
    const result = addDeclaredTestVerify(
      plan({ write: ["packages/lib/src/index.ts"] }),
      input({
        workspaceProjects: [
          { id: ".", packageManager: "pnpm", scripts: { build: "pnpm -r build" } },
          {
            id: "packages/lib",
            packageManager: "pnpm",
            scripts: { test: "vitest run" },
            testRoots: ["packages/lib/test"],
          },
        ],
      }),
    );
    expect(result.added).toBe("pnpm --dir packages/lib test");
  });

  it("uses `bun run test` so bun's own runner is not invoked", () => {
    const result = addDeclaredTestVerify(
      plan(),
      input({ workspaceProjects: [{ ...REACT_APP, packageManager: "bun" }] }),
    );
    expect(result.added).toBe("bun run test");
  });

  it("adds the command once across repeated validation", () => {
    const first = addDeclaredTestVerify(plan(), input());
    const second = addDeclaredTestVerify(first.plan, input());
    expect(second.added).toBeUndefined();
    expect(verifyCommands(second.plan)).toEqual(["npm run build", "npm test"]);
  });
});
