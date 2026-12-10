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
