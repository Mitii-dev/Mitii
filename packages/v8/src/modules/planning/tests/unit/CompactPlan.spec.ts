import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION, type PlanArtifact } from "../../contracts";
import {
  compactPlan,
  formatPlanAsAnswer,
  serializePlanText,
} from "../../helpers/CompactPlan";

function planWithTargets(): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Fix TS2322 in the auth module",
    findings: [],
    assumptions: ["Existing login stays intact"],
    openQuestions: [],
    contextReviewed: [],
    constraints: ["Keep password login working"],
    dimensions: {
      scope: "package",
      risk: "medium",
      clarity: "clear",
      complexity: "moderate",
      changeImpact: ["code"],
    },
    phases: [
      {
        id: "phase-change",
        name: "Change",
        purpose: "Apply the type fix",
        steps: [
          {
            id: "step-fix",
            intent: "Fix TS2322 in Login.ts",
            targetRefs: ["src/auth/Login.ts", "src/auth/types.ts"],
            actionSummary: "Align the login payload type with the server contract",
            expectedOutcome: "TS2322 is gone",
            riskLevel: "low",
          },
        ],
        dependencies: [],
        successCriteria: ["Typecheck passes"],
      },
    ],
    risks: [{ id: "r1", summary: "Might break SSO", severity: "medium" }],
    alternatives: [
      {
        id: "a1",
        summary: "Rewrite the auth stack",
        tradeoff: "Too large",
      },
    ],
    verification: { checks: ["typecheck"], manualQa: [], commands: [] },
    rollback: "Revert the login type change",
    approvalRequired: false,
    processHintsApplied: [],
  };
}

describe("formatPlanAsAnswer", () => {
  it("keeps chat answer short instead of dumping the full plan", () => {
    const answer = formatPlanAsAnswer(planWithTargets());
    expect(answer).toMatch(/Plan ready/);
    expect(answer).toContain("Type changes in chat");
    expect(answer).toContain("Switch to Agent");
    expect(answer).toContain("Phase 1 — Change");
    expect(answer).not.toContain("Alternatives / tradeoffs:");
    expect(answer.length).toBeLessThan(800);
  });

  it("summarizes a merged refine with Switch to Agent reminder", () => {
    const plan = planWithTargets();
    plan.processHintsApplied = ["plan_merged_from_prior"];
    const answer = formatPlanAsAnswer(plan);
    expect(answer).toMatch(/Plan updated/);
    expect(answer).toContain("Type changes in chat");
    expect(answer).toContain("Switch to Agent");
  });
});

describe("serializePlanText", () => {
  it("emits every step targetRef as a write line", () => {
    const text = serializePlanText(planWithTargets());
    expect(text).toContain("**Files:** src/auth/Login.ts, src/auth/types.ts");
    expect(text).toContain("Fix TS2322 in Login.ts");
    expect(text).toContain("## Overview");
    expect(text).toContain("### Phase 1 — Change");
  });

  it("omits trivial Change→Verify mermaid; prefers authored flowMermaid", () => {
    const plan = planWithTargets();
    plan.phases.push({
      id: "phase-verify",
      name: "Verify",
      purpose: "Prove the fix",
      steps: [
        {
          id: "step-test",
          intent: "Run typecheck",
          targetRefs: [],
          actionSummary: "`pnpm typecheck`",
          expectedOutcome: "Green",
          riskLevel: "low",
        },
      ],
      dependencies: ["phase-change"],
      successCriteria: ["typecheck passes"],
    });
    expect(serializePlanText(plan)).not.toContain("## Flow");

    plan.flowMermaid = [
      "flowchart LR",
      '  discover["discoverTasks"] --> load["loadTaskDir"]',
      '  load --> grade["runCheckSuite"]',
    ].join("\n");
    expect(serializePlanText(plan)).not.toContain("## Flow");

    plan.flowMermaid = [
      "flowchart TD",
      "  A[load] --> B{valid?}",
      "  B -->|yes| C[grade]",
      "  B -->|no| D[fail]",
    ].join("\n");
    const text = serializePlanText(plan);
    expect(text).toContain("## Flow");
    expect(text).toContain("```mermaid");
    expect(text).toContain("valid?");
    expect(text).not.toContain("P1[Change]");
  });

  it("emits proposed structure and verification matrix", () => {
    const plan = planWithTargets();
    plan.proposedStructure = [
      "cases/{ecosystem}/atomic/{category}/{slug}/",
      "starters/{ecosystem}/{starter}/",
      "packages/{schema,checks,runner,adapters/mitii}",
    ].join("\n");
    plan.verification = {
      checks: ["lint", "typecheck", "tests"],
      manualQa: [],
      commands: [
        "pnpm test",
        "pnpm case:validate",
        "pnpm catalog",
        "pnpm case:dry-run frontend-accessible-modal-react",
      ],
    };
    const text = serializePlanText(plan);
    expect(text).toContain("## Proposed target structure");
    expect(text).toContain("cases/{ecosystem}/atomic/{category}/{slug}/");
    expect(text).toContain("## Verification matrix");
    expect(text).toContain("| Concern | Command |");
    expect(text).toContain("| Schema validation | `pnpm case:validate` |");
    expect(text).toContain("| Tests | `pnpm test` |");
    expect(text).not.toContain("| Verification |");
    expect(text).toContain("`pnpm case:validate`");
    expect(text).not.toMatch(/## Verification\n- lint/);
  });

  it("emits Write from step.write and Files only for remaining scope", () => {
    const plan = planWithTargets();
    plan.phases[0]!.steps[0] = {
      ...plan.phases[0]!.steps[0]!,
      write: ["src/auth/Login.ts"],
      targetRefs: ["src/auth/Login.ts", "src/auth/types.ts"],
    };
    const text = serializePlanText(plan);
    expect(text).toContain("**Write:** src/auth/Login.ts");
    expect(text).toContain("**Files:** src/auth/types.ts");
  });

  it("emits need and affected lines when present", () => {
    const plan = planWithTargets();
    plan.phases[0]!.steps[0] = {
      ...plan.phases[0]!.steps[0]!,
      mustRead: ["src/auth/session.ts"],
      affected: ["src/auth/LoginForm.tsx"],
    };
    const text = serializePlanText(plan);
    expect(text).toContain("**Read:** src/auth/session.ts");
    expect(text).toContain("**Affected:** src/auth/LoginForm.tsx");
  });

  it("emits retry-safe lines when declared (D24)", () => {
    const plan = planWithTargets();
    plan.phases[0]!.steps[0] = {
      ...plan.phases[0]!.steps[0]!,
      retrySafe: true,
    };
    expect(serializePlanText(plan)).toContain("**Retry-safe:** yes");
    plan.phases[0]!.steps[0] = {
      ...plan.phases[0]!.steps[0]!,
      retrySafe: false,
    };
    expect(serializePlanText(plan)).toContain("**Retry-safe:** no");
  });

  it("emits parallelizable phase markers when declared (G10)", () => {
    const plan = planWithTargets();
    plan.phases[0] = {
      ...plan.phases[0]!,
      parallelizable: true,
      parallelGroup: "frontend",
    };
    const text = serializePlanText(plan);
    expect(text).toContain("Parallelizable: yes (group: frontend)");
  });

  it("emits findings section and short title-friendly overview", () => {
    const plan = planWithTargets();
    plan.findings = [
      "category vs family mismatch for backend/api cases",
      "case:new scaffolds the wrong tree for API",
    ];
    const text = serializePlanText(plan);
    expect(text).toContain("## Current-state findings");
    expect(text).toContain("category vs family mismatch");
    expect(text).toContain("## Phases");
  });

  it("keeps discovery progress off the finished plan", () => {
    const plan = planWithTargets();
    plan.discoveryReadiness = {
      progressPct: 62,
      status: "capped_incomplete",
      gaps: ["cases/ layout not fully inventoried"],
    };
    const text = serializePlanText(plan);
    expect(text).not.toContain("## Discovery readiness");
    expect(text).not.toContain("Progress: 62%");
  });

  it("emits rules, output shape, and out of scope", () => {
    const plan = planWithTargets();
    plan.rules = ["Keep existing case IDs"];
    plan.outputShape = '{\n  "count": 0,\n  "tasks": []\n}';
    plan.outOfScope = ["Starter folder layout"];
    const text = serializePlanText(plan);
    expect(text).toContain("## Rules");
    expect(text).toContain("Keep existing case IDs");
    expect(text).toContain("## Output shape");
    expect(text).toContain('"count": 0');
    expect(text).toContain("## Out of scope");
    expect(text).toContain("Starter folder layout");
    expect(text).not.toContain("## Constraints");
  });

  it("drops duplicate phase purpose, Phase-N intent prefixes, and boilerplate", () => {
    const plan = planWithTargets();
    plan.assumptions = [
      "Existing behavior outside the stated targets should remain unchanged unless the plan says otherwise.",
      "Keep login working",
    ];
    plan.phases[0] = {
      ...plan.phases[0]!,
      name: "Freeze inventory",
      purpose: "Phase 1: Freeze inventory",
      successCriteria: [
        "Phase 1 (Freeze inventory) outcomes met",
        "Baseline catalog is frozen",
      ],
      steps: [
        {
          ...plan.phases[0]!.steps[0]!,
          intent: "Phase 1 — Freeze inventory",
        },
      ],
    };
    plan.alternatives = [
      {
        id: "a1",
        summary:
          "Ship a narrower change limited to the highest-confidence targets first.",
        tradeoff: "Faster and safer, but may leave follow-up work.",
      },
    ];
    plan.risks = [
      {
        id: "r1",
        summary: "Changes may expand beyond intended targets in package.json.",
        severity: "medium",
      },
    ];
    plan.rollback =
      "Revert code/config changes, restore prior data/schema if touched, and re-run verification before retrying.";
    plan.phases.push({
      id: "phase-verify",
      name: "Verify",
      purpose: "Prove the change with observed commands",
      steps: [
        {
          id: "step-test",
          intent: "Phase 1 verify — baseline",
          targetRefs: ["package.json"],
          actionSummary: "`pnpm test`",
          expectedOutcome: "Green",
          riskLevel: "low",
        },
      ],
      dependencies: ["phase-change"],
      successCriteria: ["Verification commands exit 0"],
    });

    const text = serializePlanText(plan);
    expect(text).not.toContain("Phase 1: Freeze inventory");
    expect(text).toContain("#### 1.1 Freeze inventory");
    expect(text).not.toContain("#### 1.1 Phase 1 — Freeze inventory");
    expect(text).toContain("Baseline catalog is frozen");
    expect(text).not.toContain("outcomes met");
    expect(text).not.toContain("Existing behavior outside");
    expect(text).toContain("Keep login working");
    expect(text).not.toContain("highest-confidence targets");
    expect(text).not.toContain("expand beyond intended targets");
    expect(text).not.toContain("Revert code/config changes");
    expect(text).not.toContain("**Files:** package.json");
    expect(text).toContain("#### 2.1 baseline");
  });
});

describe("compactPlan", () => {
  it("preserves full plan when budget is unbounded (plan-mode durable MD)", () => {
    const plan = planWithTargets();
    const result = compactPlan({
      plan,
      budgetTokens: Number.MAX_SAFE_INTEGER,
    });
    expect(result.compacted).toBe(false);
    expect(result.reasonCodes).not.toContain("plan_compacted");
    expect(result.plan.phases[0]?.steps[0]?.actionSummary).toBe(
      plan.phases[0]?.steps[0]?.actionSummary,
    );
  });

  it("drops alternatives and rollback before truncating step intents", () => {
    const plan = planWithTargets();
    const full = serializePlanText(plan);
    const fullTokens = Math.ceil(full.length / 4);
    const result = compactPlan({
      plan,
      budgetTokens: Math.max(1, fullTokens - 20),
    });
    expect(result.compacted).toBe(true);
    expect(result.reasonCodes).toContain("plan_compacted");
    expect(result.plan.alternatives).toEqual([]);
    expect(result.plan.rollback).toBeUndefined();
    expect(result.plan.phases[0]?.steps[0]?.intent).toBe("Fix TS2322 in Login.ts");
    expect(serializePlanText(result.plan)).toContain(
      "**Files:** src/auth/Login.ts, src/auth/types.ts",
    );
  });

  it("keeps diagnostic overflow batches up to the plan phase ceiling", () => {
    const steps = Array.from({ length: 18 }, (_, index) => ({
      id: `step-fix-diagnostic-${index + 1}`,
      intent: `Fix TS2322 in file${index + 1}.ts (${index + 1}/18)`,
      targetRefs: [`src/file${index + 1}.ts`],
      actionSummary: "Address this batch of TS2322 diagnostics in a single batch (same root cause). Type 'number' is not assignable to type 'string'.",
      expectedOutcome: "TS2322 diagnostics are resolved or reduced without introducing new errors.",
      riskLevel: "low" as const,
    }));
    const plan: PlanArtifact = {
      ...planWithTargets(),
      alternatives: Array.from({ length: 6 }, (_, index) => ({
        id: `alt-${index}`,
        summary: "A much larger alternative that should be dropped during compaction",
        tradeoff: "Too expensive for the current window",
      })),
      phases: [
        {
          id: "phase-change",
          name: "Change",
          purpose: "Fix the class in mutation-sized batches",
          steps,
          dependencies: [],
          successCriteria: ["Typecheck passes"],
        },
      ],
    };
    const result = compactPlan({ plan, budgetTokens: 80 });
    expect(result.compacted).toBe(true);
    expect(result.plan.phases[0]?.steps).toHaveLength(18);
    expect(result.plan.phases[0]?.steps[17]?.id).toBe("step-fix-diagnostic-18");
  });
});
