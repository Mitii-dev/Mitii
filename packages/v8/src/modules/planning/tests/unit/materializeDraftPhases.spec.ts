import { describe, expect, it } from "vitest";

import { materializeDraftPhases } from "../../helpers/materializeDraftPhases";

describe("materializeDraftPhases", () => {
  it("expands Phase-prefixed Change intents into real phases + Verify", () => {
    const result = materializeDraftPhases({
      changeSteps: [
        {
          phaseHint: "change",
          intent: "Phase 1 — Freeze inventory",
          actionSummary: "Snapshot ids",
          targetRefs: ["packages/runner/src/catalog.js"],
          expectedOutcome: "Frozen",
        },
        {
          phaseHint: "change",
          intent: "Phase 2 — Fix writers",
          actionSummary: "Rewrite writers",
          targetRefs: ["packages/runner/src/write.js"],
          expectedOutcome: "Writers fixed",
        },
      ],
      verifySteps: [
        {
          phaseHint: "verify",
          intent: "Validate",
          actionSummary: "Run `pnpm case:validate`",
          targetRefs: [],
          expectedOutcome: "Exit 0",
        },
      ],
    });

    expect(result?.phases.map((phase) => phase.name)).toEqual([
      "Freeze inventory",
      "Fix writers",
      "Verify",
    ]);
    expect(result?.phases[0]?.id).toBe("phase-1");
    expect(result?.phases[1]?.dependencies).toEqual(["phase-1"]);
    expect(result?.phases[2]?.id).toBe("phase-verify");
  });

  it("partitions by mermaid Phase labels when intents omit Phase N", () => {
    const result = materializeDraftPhases({
      flowMermaid:
        "flowchart TD\n  P1[Phase 1: inventory] --> P2[Phase 2: writers] --> P3[Phase 3: loaders]",
      changeSteps: [
        {
          phaseHint: "change",
          intent: "freeze-catalog-baseline",
          actionSummary: "Snapshot",
          targetRefs: ["a"],
          expectedOutcome: "ok",
        },
        {
          phaseHint: "change",
          intent: "rewrite-writers",
          actionSummary: "Writers",
          targetRefs: ["b"],
          expectedOutcome: "ok",
        },
        {
          phaseHint: "change",
          intent: "rewrite-loaders",
          actionSummary: "Loaders",
          targetRefs: ["c"],
          expectedOutcome: "ok",
        },
      ],
      verifySteps: [],
    });

    expect(result?.phases).toHaveLength(3);
    expect(result?.phases.map((phase) => phase.name)).toEqual([
      "inventory",
      "writers",
      "loaders",
    ]);
  });

  it("copies draft write and mustRead onto materialized steps", () => {
    const result = materializeDraftPhases({
      changeSteps: [
        {
          phaseHint: "change",
          intent: "Phase 1 — Freeze inventory",
          actionSummary: "Snapshot ids",
          targetRefs: ["packages/runner/src/catalog.js", "docs/notes.md"],
          write: ["packages/runner/src/catalog.js"],
          mustRead: ["docs/notes.md"],
          expectedOutcome: "Frozen",
        },
        {
          phaseHint: "change",
          intent: "Phase 2 — Fix writers",
          actionSummary: "Rewrite writers",
          targetRefs: ["packages/runner/src/write.js"],
          write: ["packages/runner/src/write.js"],
          expectedOutcome: "Writers fixed",
        },
      ],
      verifySteps: [
        {
          phaseHint: "verify",
          intent: "Validate",
          actionSummary: "Run `pnpm case:validate`",
          targetRefs: ["package.json"],
          write: ["package.json"],
          expectedOutcome: "Exit 0",
          verification: "pnpm case:validate",
          expectedExit: 1,
          expectOutput: "catalog frozen",
        },
      ],
    });

    expect(result?.phases[0]?.steps[0]?.write).toEqual([
      "packages/runner/src/catalog.js",
    ]);
    expect(result?.phases[0]?.steps[0]?.mustRead).toEqual(["docs/notes.md"]);
    expect(result?.phases[2]?.steps[0]?.write).toEqual([]);
    expect(result?.phases[2]?.steps[0]?.verification).toBe("pnpm case:validate");
    expect(result?.phases[2]?.steps[0]?.expectedExit).toBe(1);
    expect(result?.phases[2]?.steps[0]?.expectOutput).toBe("catalog frozen");
    expect(result?.phases[2]?.successCriteria).toEqual([
      "Each declared verify step met its expected result",
    ]);
  });

  it("expands Outline Phase-prefixed Change intents into real phases", () => {
    const result = materializeDraftPhases({
      changeSteps: [
        {
          phaseHint: "change",
          intent: "Outline — Phase 1 — Profile catalog and resolver",
          actionSummary: "Apply outline work in test/shared/config/runProfiles.ts",
          targetRefs: ["test/shared/config/runProfiles.ts"],
          expectedOutcome: "Phase files updated",
        },
        {
          phaseHint: "change",
          intent: "Outline — Phase 2 — Profile CLI and npm scripts",
          actionSummary: "Apply outline work in package.json",
          targetRefs: ["package.json"],
          expectedOutcome: "Phase files updated",
        },
      ],
      verifySteps: [
        {
          phaseHint: "verify",
          intent: "Outline — Verify",
          actionSummary: "Verify with npm test",
          targetRefs: ["package.json"],
          expectedOutcome: "Verification passes",
        },
      ],
    });

    expect(result?.phases.map((phase) => phase.name)).toEqual([
      "Profile catalog and resolver",
      "Profile CLI and npm scripts",
      "Verify",
    ]);
  });

  it("keeps overflow Change writes when a draft names more phases than the cap", () => {
    const changeSteps = Array.from({ length: 13 }, (_, index) => ({
      phaseHint: "change" as const,
      intent: `Phase ${index + 1} — Step ${index + 1}`,
      actionSummary: `Edit file-${index + 1}.ts`,
      targetRefs: [`src/file-${index + 1}.ts`],
      write: [`src/file-${index + 1}.ts`],
      expectedOutcome: "Updated",
    }));
    const result = materializeDraftPhases({
      changeSteps,
      verifySteps: [
        {
          phaseHint: "verify",
          intent: "Prove",
          actionSummary: "Run `npm test`",
          targetRefs: ["package.json"],
          expectedOutcome: "Pass",
          verification: "npm test",
        },
      ],
    });
    const writes = (result?.phases ?? [])
      .flatMap((phase) => phase.steps)
      .flatMap((step) => step.write ?? []);
    expect(result?.phases.length).toBeLessThanOrEqual(12);
    expect(result?.phases.at(-1)?.name).toBe("Verify");
    expect(writes).toContain("src/file-1.ts");
    expect(writes).toContain("src/file-13.ts");
  });

  it("returns undefined for a single Change group", () => {
    expect(
      materializeDraftPhases({
        changeSteps: [
          {
            phaseHint: "change",
            intent: "Edit App.jsx",
            actionSummary: "Add notes UI",
            targetRefs: ["src/App.jsx"],
            expectedOutcome: "UI works",
          },
        ],
        verifySteps: [
          {
            phaseHint: "verify",
            intent: "Build",
            actionSummary: "Run `pnpm build`",
            targetRefs: [],
            expectedOutcome: "Pass",
          },
        ],
      }),
    ).toBeUndefined();
  });
});
