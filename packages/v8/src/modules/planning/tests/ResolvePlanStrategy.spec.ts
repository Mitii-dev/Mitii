import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION } from "../constants";
import type { PlanningParsedInput } from "../contracts";
import { resolvePlanStrategyRules } from "../helpers/ResolvePlanStrategy";

/**
 * Regression coverage for a real logged run: "@packages/mui-builder please
 * fix all ts issues in this package" spent a wasted discovery pass because
 * diagnostic paths arrived unprefixed relative to the package, so scope
 * matching against the explicit "packages/mui-builder" target never
 * overlapped. Verification now normalizes those paths (see
 * NormalizeDiagnostics.spec.ts); this confirms Planning correctly resolves
 * to follow_evidence once the diagnostics are workspace-relative.
 */
function input(
  overrides: Partial<PlanningParsedInput> = {},
): PlanningParsedInput {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    query: "@packages/mui-builder \nplease fix all ts issues in this package",
    mode: "agent",
    route: "execute",
    planningDepth: "visible",
    explorationDepth: "auto",
    evidence: {
      primaryIntent: "bugfix",
      secondaryIntents: [],
      scope: "package",
      complexity: "moderate",
      risk: "low",
      clarity: "clear",
      targets: [
        { kind: "folder", value: "packages/mui-builder", explicit: true },
      ],
      constraints: [],
      requestedOutcomes: ["Fix all TypeScript errors"],
      recommendsPlanning: true,
      recommendsVerification: true,
      changeImpact: ["code"],
    },
    buildEvidence: {
      phase: "before",
      summary: "2 error(s); failed checks: typecheck",
      failedChecks: ["typecheck"],
      diagnostics: [
        {
          path: "packages/mui-builder/src/fields/field-radio/field-radio.tsx",
          severity: "error",
          message:
            "Type '{ children: Element[] | undefined; }' is not assignable to type 'RadioGroupProps'.",
          startLine: 24,
          source: "compiler",
          code: "TS2322",
        },
        {
          path: "packages/mui-builder/src/FormBuilder.tsx",
          severity: "error",
          message: "Module \"./types\" has no exported member 'FormBuilderProps'.",
          startLine: 7,
          source: "compiler",
          code: "TS2305",
        },
      ],
    },
    budgetTokens: 1_600,
    ...overrides,
  };
}

describe("resolvePlanStrategyRules", () => {
  it("resolves to follow_evidence, skipping discovery, for a package-scoped repair with correctly-prefixed diagnostics", () => {
    const decision = resolvePlanStrategyRules(input());

    expect(decision.strategy).toBe("follow_evidence");
    expect(decision.skipDiscover).toBe(true);
    expect(decision.useBuildEvidence).toBe(true);
  });

  it("treats project-relative diagnostic paths as in-scope under an explicit package target", () => {
    const decision = resolvePlanStrategyRules(
      input({
        buildEvidence: {
          phase: "before",
          summary: "2 error(s); failed checks: typecheck",
          failedChecks: ["typecheck"],
          diagnostics: [
            {
              path: "src/fields/field-radio/field-radio.tsx",
              severity: "error",
              message: "project-relative path from a package typecheck",
              startLine: 24,
              source: "compiler",
              code: "TS2322",
            },
          ],
        },
      }),
    );

    expect(decision.strategy).toBe("follow_evidence");
    expect(decision.skipDiscover).toBe(true);
    expect(decision.useBuildEvidence).toBe(true);
  });

  it("uses follow_evidence for a broad package repair even when the snapshot has no diagnostics", () => {
    const decision = resolvePlanStrategyRules(
      input({
        query: "@packages/mui-builder\nPlease fix all the ts erros in this package",
        buildEvidence: undefined,
      }),
    );

    expect(decision.strategy).toBe("follow_evidence");
    expect(decision.skipDiscover).toBe(true);
  });

  it("resolves to clarify when clarity is unclear, even with in-scope repair evidence", () => {
    const decision = resolvePlanStrategyRules(
      input({ evidence: { ...input().evidence, clarity: "unclear" } }),
    );

    expect(decision.strategy).toBe("clarify");
    expect(decision.skipDiscover).toBe(true);
  });

  it("plan mode defers soft unclear to discover_and_plan instead of clarify", () => {
    const decision = resolvePlanStrategyRules(
      input({
        mode: "plan",
        route: "plan",
        query:
          "Can you plan more test cases to test the agent, unique cases users mostly use especially react",
        evidence: {
          ...input().evidence,
          primaryIntent: "feature",
          clarity: "unclear",
          scope: "repository",
          complexity: "complex",
          recommendsPlanning: true,
          targets: [],
        },
        buildEvidence: undefined,
      }),
    );

    expect(decision.strategy).not.toBe("clarify");
    expect(decision.skipDiscover).toBe(false);
    expect(decision.strategy).toBe("discover_and_plan");
  });

  it("resolves to plan_from_ask for a Quick exploration depth even with wide scope", () => {
    const decision = resolvePlanStrategyRules(
      input({
        mode: "agent",
        explorationDepth: "quick",
        evidence: { ...input().evidence, primaryIntent: "feature" },
        buildEvidence: undefined,
      }),
    );

    expect(decision.strategy).toBe("plan_from_ask");
    expect(decision.skipDiscover).toBe(true);
  });

  it("plan mode never plan_from_ask on known small surfaces", () => {
    const decision = resolvePlanStrategyRules(
      input({
        mode: "plan",
        route: "plan",
        explorationDepth: "auto",
        evidence: {
          ...input().evidence,
          primaryIntent: "feature",
          clarity: "clear",
          taskSize: "small",
          targets: [
            { kind: "file", value: "src/App.jsx", explicit: true },
          ],
        },
        knownPathHints: ["src/App.jsx"],
        buildEvidence: undefined,
      }),
    );
    expect(decision.strategy).toBe("discover_and_plan");
    expect(decision.skipDiscover).toBe(false);
  });

  it("resolves to discover_and_plan for a Deep/Auto wide-scope feature ask with no repair evidence", () => {
    const decision = resolvePlanStrategyRules(
      input({
        explorationDepth: "deep",
        evidence: {
          ...input().evidence,
          primaryIntent: "feature",
          scope: "repository",
        },
        buildEvidence: undefined,
      }),
    );

    expect(decision.strategy).toBe("discover_and_plan");
  });

  it("resolves to plan_from_ask for a narrow feature ask with unrelated out-of-scope errors", () => {
    const decision = resolvePlanStrategyRules(
      input({
        query: "add a loading spinner to LoginForm.tsx",
        evidence: {
          ...input().evidence,
          primaryIntent: "feature",
          scope: "single_location",
          complexity: "simple",
          recommendsPlanning: false,
          targets: [
            { kind: "file", value: "src/LoginForm.tsx", explicit: true },
          ],
        },
      }),
    );

    expect(decision.strategy).toBe("plan_from_ask");
    expect(decision.useBuildEvidence).toBe(false);
  });

  it("skips rediscovery when knownPathHints already name file surfaces", () => {
    const decision = resolvePlanStrategyRules(
      input({
        explorationDepth: "auto",
        query: "can you plan the above for implementation",
        evidence: {
          ...input().evidence,
          primaryIntent: "feature",
          scope: "multi_file",
          complexity: "simple",
          recommendsPlanning: true,
          targets: [],
        },
        buildEvidence: undefined,
        knownPathHints: ["test/shared/config/testConfig.ts"],
      }),
    );

    expect(decision.strategy).toBe("plan_from_ask");
    expect(decision.skipDiscover).toBe(true);
  });

  it("forces bounded discover_and_plan for medium even with knownPathHints", () => {
    const decision = resolvePlanStrategyRules(
      input({
        explorationDepth: "auto",
        query: "Add retry support to the API client and update tests",
        evidence: {
          ...input().evidence,
          primaryIntent: "feature",
          scope: "multi_file",
          complexity: "moderate",
          taskSize: "medium",
          recommendsPlanning: true,
          targets: [
            { kind: "file", value: "src/api/client.ts", explicit: true },
          ],
        },
        buildEvidence: undefined,
        knownPathHints: ["src/api/client.ts", "src/api/client.test.ts"],
      }),
    );

    expect(decision.strategy).toBe("discover_and_plan");
    expect(decision.skipDiscover).toBe(false);
  });

  it("keeps follow_evidence for medium repair with in-scope diagnostics", () => {
    const decision = resolvePlanStrategyRules(
      input({
        evidence: {
          ...input().evidence,
          taskSize: "medium",
        },
      }),
    );

    expect(decision.strategy).toBe("follow_evidence");
    expect(decision.skipDiscover).toBe(true);
  });

  it("still rediscovers on deep exploration even with knownPathHints", () => {
    const decision = resolvePlanStrategyRules(
      input({
        explorationDepth: "deep",
        evidence: {
          ...input().evidence,
          primaryIntent: "feature",
          scope: "multi_file",
        },
        buildEvidence: undefined,
        knownPathHints: ["src/auth/session.ts"],
      }),
    );

    expect(decision.strategy).toBe("discover_and_plan");
  });

  it("uses discover_and_plan for package-scale refactor even with incidental diagnostics", () => {
    const decision = resolvePlanStrategyRules(
      input({
        query:
          "Refactor the Page Object Model across test/ — shared base, Desktop/Tablet pages, specs",
        evidence: {
          ...input().evidence,
          primaryIntent: "refactor",
          scope: "package",
          complexity: "complex",
          recommendsPlanning: true,
          recommendsVerification: false,
          targets: [{ kind: "folder", value: "test", explicit: true }],
        },
      }),
    );

    expect(decision.strategy).toBe("discover_and_plan");
    expect(decision.skipDiscover).toBe(false);
  });

  it("keeps follow_evidence for true bugfix with in-scope errors", () => {
    const decision = resolvePlanStrategyRules(input());
    expect(decision.strategy).toBe("follow_evidence");
  });
});
