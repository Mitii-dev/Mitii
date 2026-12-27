import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION, type PlanArtifact } from "../../../modules/planning";
import {
  getPhase,
  serializePlanExecutionPack,
} from "../../helpers/campaign";
import { notebookOutcomesFromHandoffs } from "../../helpers/campaign/NotebookOutcomes";
import { carryTaskBrief } from "../../helpers/campaign/CarryTaskBrief";
import { nextPhaseTitle } from "../../helpers/campaign/NextPhaseTitle";

function multiPhasePlan(): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Migrate packages/cases",
    assumptions: ["Keep IDs"],
    openQuestions: [],
    contextReviewed: [],
    constraints: ["Incremental"],
    dimensions: {
      scope: "multi_package",
      risk: "high",
      clarity: "clear",
      complexity: "complex",
      changeImpact: ["code"],
    },
    phases: [
      {
        id: "phase-change",
        name: "Change",
        purpose: "Move ownership",
        steps: [
          {
            id: "change-1",
            intent: "Relocate entry",
            targetRefs: ["packages/cases/src/index.ts"],
            actionSummary: "Move entrypoint",
            expectedOutcome: "Entrypoint resolves",
            riskLevel: "medium",
          },
        ],
        dependencies: [],
        successCriteria: ["Entry moves"],
        capabilities: {
          skillIds: ["planning-and-task-breakdown"],
          mcpIds: [],
          helpers: ["pnpm --filter @mitii/cases build"],
        },
      },
      {
        id: "phase-verify",
        name: "Verify",
        purpose: "Prove",
        steps: [
          {
            id: "verify-1",
            intent: "Run tests",
            targetRefs: ["packages/cases"],
            actionSummary: "pnpm --filter @mitii/cases test",
            expectedOutcome: "Tests pass",
            riskLevel: "low",
          },
        ],
        dependencies: ["phase-change"],
        successCriteria: ["Green"],
        capabilities: {
          skillIds: [],
          mcpIds: ["filesystem"],
          helpers: [],
        },
      },
      {
        id: "phase-later",
        name: "Later cleanup",
        purpose: "Delete legacy",
        steps: [
          {
            id: "later-1",
            intent: "Remove old paths",
            targetRefs: ["packages/cases/legacy.ts"],
            actionSummary: "Delete legacy file with many secret details",
            expectedOutcome: "Legacy gone",
            riskLevel: "low",
          },
        ],
        dependencies: ["phase-verify"],
        successCriteria: [],
      },
    ],
    risks: [
      {
        id: "r1",
        summary: "Import paths break",
        severity: "medium",
        mitigation: "Update consumers",
      },
    ],
    alternatives: [],
    verification: {
      checks: ["unit"],
      manualQa: [],
      commands: ["pnpm --filter @mitii/cases test"],
    },
    rollback: "Revert move",
    approvalRequired: true,
    processHintsApplied: [],
    capabilities: {
      skillIds: ["medium-planning"],
      mcpIds: ["filesystem"],
      helpers: ["pnpm case:validate"],
    },
  };
}

describe("getPhase", () => {
  it("packs the first implementation phase when the campaign pointer is absent", () => {
    const plan = multiPhasePlan();
    plan.phases = [
      {
        id: "phase-discover",
        name: "Discover",
        purpose: "Inspect",
        steps: [
          {
            id: "discover-1",
            intent: "Inspect current layout",
            targetRefs: ["packages/cases/src/index.ts"],
            actionSummary: "Read the current layout",
            expectedOutcome: "Layout understood",
            riskLevel: "low",
          },
        ],
        dependencies: [],
        successCriteria: [],
      },
      ...plan.phases,
    ];
    const pack = getPhase({ plan, n: "active" });
    expect(pack?.phaseId).toBe("phase-change");
  });

  it("returns phase 1 pack with empty previous and filtered capabilities", () => {
    const plan = multiPhasePlan();
    const pack = getPhase({ plan, n: 1 });
    expect(pack).toBeDefined();
    expect(pack!.phaseId).toBe("phase-change");
    expect(pack!.phaseIndex).toBe(1);
    expect(pack!.previousContext.completedPhaseIds).toEqual([]);
    expect(pack!.skillIds).toEqual([
      "medium-planning",
      "planning-and-task-breakdown",
    ]);
    expect(pack!.mcpIds).toEqual(["filesystem"]);
    expect(pack!.helpers).toContain("pnpm --filter @mitii/cases build");
    expect(pack!.helpers).not.toContain("Entry moves");
    expect(pack!.phase.steps[0]?.targetRefs).toContain(
      "packages/cases/src/index.ts",
    );
    expect(pack!.fullPhaseIndex.map((entry) => entry.status)).toEqual([
      "active",
      "pending",
      "pending",
    ]);
  });

  it("includes previousContext outcomes when building phase 2", () => {
    const plan = multiPhasePlan();
    const pack = getPhase({
      plan,
      n: 2,
      campaign: {
        schemaVersion: 1,
        objective: plan.objective.slice(0, 500),
        activePhaseId: "phase-verify",
        activePhaseName: "Verify",
        completedPhaseIds: ["phase-change"],
        deskOpen: true,
      },
    });
    expect(pack?.phaseId).toBe("phase-verify");
    expect(pack?.previousContext.completedPhaseIds).toContain("phase-change");
    expect(pack?.previousContext.keyOutcomes.some((note) =>
      note.includes("Entrypoint resolves"),
    )).toBe(true);
    expect(pack?.mcpIds).toContain("filesystem");
  });

  it("keeps notebook outcomes ahead of planned done-when and drops sample findings", () => {
    const plan = multiPhasePlan();
    plan.findings = [
      "Entry lives under packages/cases",
      "sample {\"id\":1,\"name\":\"row\"}",
      "{\"raw\":true}",
      "package-lock.json name=billde",
      "config/profiles.ts name=string;",
      "config/profiles.ts sample: name=string;",
    ];
    const pack = getPhase({
      plan,
      n: 2,
      campaign: {
        schemaVersion: 1,
        objective: plan.objective.slice(0, 500),
        activePhaseId: "phase-verify",
        activePhaseName: "Verify",
        completedPhaseIds: ["phase-change"],
        deskOpen: true,
      },
      completedOutcomes: [
        {
          phaseId: "phase-change",
          keyOutcomes: ["Moved packages/cases/src/index.ts"],
        },
      ],
    });
    expect(pack?.common.findings).toEqual(["Entry lives under packages/cases"]);
    expect(pack?.previousContext.keyOutcomes[0]).toBe(
      "Moved packages/cases/src/index.ts",
    );
    expect(pack?.previousContext.keyOutcomes).not.toContain(
      "Change: Entrypoint resolves",
    );
    expect(pack?.helpers).not.toContain("Entry moves");
    expect(pack?.phase.verify).toContain("unit");
    const change = getPhase({ plan, n: 1 });
    expect(change?.phase.verify).not.toContain("pnpm --filter @mitii/cases test");
  });

  it("maps settled handoffs into notebook outcomes for the completed phase", () => {
    const outcomes = notebookOutcomesFromHandoffs({
      taskList: {
        schemaVersion: 1,
        source: "plan",
        purpose: "execution",
        items: [
          {
            id: "change-1",
            title: "Relocate entry",
            status: "done",
            phaseId: "phase-change",
            write: ["packages/cases/src/index.ts"],
          },
        ],
      },
      handoffs: [
        {
          schemaVersion: 1,
          fromTaskId: "change-1",
          doneSummary: "Moved packages/cases/src/index.ts",
          artifactsWritten: ["packages/cases/src/index.ts"],
          evidenceRefs: [],
          blockersRemaining: [],
          nextMustRead: [],
          assumptions: [],
        },
      ],
    });
    expect(outcomes[0]?.phaseId).toBe("phase-change");
    expect(outcomes[0]?.keyOutcomes?.[0]).toBe(
      "Moved packages/cases/src/index.ts",
    );

    const brief = carryTaskBrief({
      schemaVersion: 1,
      source: "plan",
      purpose: "execution",
      items: [
        {
          id: "change-1",
          title: "Relocate entry",
          status: "done",
          write: ["packages/cases/src/index.ts"],
        },
        {
          id: "change-2",
          title: "Update imports",
          status: "active",
          actionSummary: "Point consumers at the moved entry",
        },
        {
          id: "change-3",
          title: "Remove old path",
          status: "pending",
        },
      ],
    });
    expect(brief).toContain("Remaining in this phase: Remove old path");
    expect(brief).toContain("Active task id: change-2");
    const evidenced = carryTaskBrief(
      {
        schemaVersion: 1,
        source: "plan",
        purpose: "execution",
        items: [
          {
            id: "change-2",
            title: "Update imports",
            status: "active",
          },
          {
            id: "change-4",
            title: "Patch login",
            status: "blocked",
            detail: "missing fixture",
          },
        ],
      },
      undefined,
      undefined,
      {
        readPaths: ["packages/cases/src/index.ts"],
        writtenPaths: ["packages/cases/src/layout.ts"],
        lastVerify: "passed",
      },
    );
    expect(evidenced).toContain("Already read: packages/cases/src/index.ts");
    expect(evidenced).toContain("Already written: packages/cases/src/layout.ts");
    expect(evidenced).toContain("Last verify: passed");
    expect(evidenced).toContain("Blocked: Patch login: missing fixture");
    expect(
      carryTaskBrief(
        {
          schemaVersion: 1,
          source: "plan",
          purpose: "execution",
          title: "Migrate packages/cases",
          items: [
            {
              id: "change-2",
              title: "Update imports",
              status: "active",
            },
          ],
        },
        undefined,
        "Verify",
        {
          objective: "Migrate packages/cases",
          phaseName: "Change",
          planPath: ".mitii/plans",
        },
      ),
    ).toContain("Plan: .mitii/plans");
    expect(serializePlanExecutionPack(getPhase({ plan: multiPhasePlan(), n: 1 })!)).toContain(
      "Plan: .mitii/plans",
    );
    expect(
      serializePlanExecutionPack(
        getPhase({ plan: multiPhasePlan(), n: 1 })!,
        ".mitii/plans/notes-plan.md",
      ),
    ).toContain("Plan: .mitii/plans/notes-plan.md");
    expect(
      carryTaskBrief(
        {
          schemaVersion: 1,
          source: "plan",
          purpose: "execution",
          items: [
            {
              id: "change-2",
              title: "Update imports",
              status: "active",
            },
          ],
        },
        undefined,
        "Verify",
      ),
    ).toContain("Next phase: Verify");
    expect(
      nextPhaseTitle(
        {
          phases: [
            { id: "phase-change", name: "Change" },
            { id: "phase-verify", name: "Verify" },
          ],
        },
        { activePhaseId: "phase-change" },
      ),
    ).toBe("Verify");
    expect(brief).toContain("Previous outcomes:");
    expect(brief).toContain("Progress: change-1:done");
  });

  it("labels execute-pack writes from step.write", () => {
    const plan = multiPhasePlan();
    plan.phases[0]!.steps[0] = {
      ...plan.phases[0]!.steps[0]!,
      write: ["packages/cases/src/index.ts"],
      targetRefs: ["packages/cases/src/index.ts", "packages/cases/README.md"],
    };
    const text = serializePlanExecutionPack(getPhase({ plan, n: 1 })!);
    expect(text).toContain("write: packages/cases/src/index.ts");
    expect(text).not.toContain(
      "write: packages/cases/src/index.ts, packages/cases/README.md",
    );
  });

  it("serializes active phase body without later phase step dumps", () => {
    const plan = multiPhasePlan();
    const pack = getPhase({ plan, n: 1 })!;
    const text = serializePlanExecutionPack(pack);
    expect(text).toContain("Success: Entry moves");
    expect(text).toContain("Relocate entry");
    expect(text).toContain("packages/cases/src/index.ts");
    expect(text).toContain("Later cleanup");
    expect(text).not.toContain("legacy.ts");
    expect(text).not.toContain("secret details");
  });

  it("omits plan-time skill ids from the execute pack and keeps mcp ids", () => {
    const pack = getPhase({ plan: multiPhasePlan(), n: 1 })!;
    const text = serializePlanExecutionPack({
      ...pack,
      skillIds: ["planning-visible"],
      mcpIds: ["docs"],
    });
    expect(text).not.toContain("skills=");
    expect(text).not.toContain("planning-visible");
    expect(text).toContain("Capabilities: mcp=docs");
    expect(
      serializePlanExecutionPack({ ...pack, skillIds: ["planning-visible"], mcpIds: [] }),
    ).not.toContain("Capabilities:");
  });
});
