import { describe, expect, it } from "vitest";

import { coerceDiscoveredPlanDraft } from "../../../adapters/llm/coerceDiscoveredPlanDraft";

describe("coerceDiscoveredPlanDraft", () => {
  it("coerces kind/title/detail drafts into phaseHint/intent/actionSummary", () => {
    const draft = coerceDiscoveredPlanDraft({
      steps: [
        {
          kind: "change",
          title: "Phase 1: Build the notes UI shell",
          targetRefs: ["src/App.jsx"],
          detail: "Add textarea and save button testids",
          rationale: "Discovery confirms App.jsx",
        },
        {
          type: "Verify",
          title: "Run vitest",
          commands: ["npx vitest run"],
          detail: "Cover save/delete/reload",
          targetRefs: ["src/App.jsx"],
        },
      ],
      openQuestions: [
        { question: "Where should tests live?" },
        "Confirm vitest config",
      ],
    });
    expect(draft).toBeDefined();
    expect(draft?.steps).toHaveLength(2);
    expect(draft?.steps[0]).toMatchObject({
      phaseHint: "change",
      intent: "Phase 1: Build the notes UI shell",
      actionSummary: "Add textarea and save button testids",
      targetRefs: ["src/App.jsx"],
    });
    expect(draft?.steps[1]?.phaseHint).toBe("verify");
    expect(draft?.openQuestions).toEqual([
      "Where should tests live?",
      "Confirm vitest config",
    ]);
  });

  it("wraps a single root step object (DeepSeek shape without steps[])", () => {
    const draft = coerceDiscoveredPlanDraft({
      phaseHint: "multi-phase implementation plan; no code yet",
      intent: "Plan Phase 1 UI shell, Phase 2 behavior, Phase 3 tests",
      actionSummary: "Phased notes plan for src/App.jsx",
      targetRefs: ["src/App.jsx"],
      expectedOutcome: "Build-ready phased plan",
    });
    expect(draft?.steps).toHaveLength(1);
    expect(draft?.steps[0]?.phaseHint).toBe("change");
    expect(draft?.steps[0]?.intent).toContain("Phase 1");
    expect(draft?.steps[0]?.targetRefs).toEqual(["src/App.jsx"]);
  });

  it("coerces description-only step rows from the latest suspended session", () => {
    const draft = coerceDiscoveredPlanDraft({
      phaseHint: "phased build",
      intent: "Plan a 3-phase Notes app in src/App.jsx",
      actionSummary: "Shell, behavior, tests",
      targetRefs: ["src/App.jsx"],
      expectedOutcome: "Ready to Build",
      steps: [
        {
          phase: "Phase 1",
          kind: "change",
          targetRefs: ["src/App.jsx"],
          description:
            'Replace App.jsx with Notes shell: textarea data-testid="note-input"',
        },
        {
          phase: "Phase 1",
          kind: "verify",
          targetRefs: ["src/App.jsx", "package.json"],
          commands: ["pnpm build"],
          description: "Confirm shell renders and build passes.",
        },
        {
          phase: "Phase 2",
          kind: "change",
          targetRefs: ["src/App.jsx"],
          description: "Add notes state, save with timestamp, delete, localStorage.",
        },
      ],
    });
    expect(draft?.steps.length).toBeGreaterThanOrEqual(3);
    expect(draft?.steps[0]).toMatchObject({
      phaseHint: "change",
      targetRefs: ["src/App.jsx"],
    });
    expect(draft?.steps[0]?.intent).toMatch(/Phase 1|Replace App/);
    expect(draft?.steps[1]?.phaseHint).toBe("verify");
  });

  it("coerces 11 actionSummary detail rows without schema max failure", () => {
    const rows = Array.from({ length: 11 }, (_, index) => ({
      type: index % 2 === 0 ? "change" : "verify",
      phase: `Phase ${(index % 3) + 1}`,
      targetRefs: ["src/App.jsx"],
      detail: `Step ${index + 1}: implement notes shell detail for App.jsx`,
    }));
    const draft = coerceDiscoveredPlanDraft({
      intent: "Notes plan",
      actionSummary: rows,
      targetRefs: ["src/App.jsx"],
      expectedOutcome: "Ready",
    });
    expect(draft).toBeDefined();
    expect(draft!.steps.length).toBeGreaterThanOrEqual(10);
    expect(draft!.steps.length).toBeLessThanOrEqual(12);
  });

  it("expands actionSummary arrays that hold Change/Verify rows", () => {
    const draft = coerceDiscoveredPlanDraft({
      phaseHint: "Phase 1 UI shell -> Phase 2 behavior -> Phase 3 test wiring",
      intent: "Build the notes app testids and persistence",
      targetRefs: ["src/App.jsx", "package.json"],
      expectedOutcome: "Notes app ready to Build",
      actionSummary: [
        {
          type: "Change",
          phase: 1,
          targetRefs: ["src/App.jsx"],
          description:
            'Add notes shell: textarea data-testid="note-input", button data-testid="save-note-btn"',
        },
        {
          type: "Verify",
          phase: 1,
          targetRefs: ["src/App.jsx"],
          description: "Run pnpm build to confirm the UI shell compiles.",
        },
        {
          type: "Change",
          phase: 2,
          targetRefs: ["src/App.jsx"],
          description: 'Persist notes under localStorage key "mitii-notes".',
        },
      ],
    });
    expect(draft?.steps.length).toBeGreaterThanOrEqual(3);
    expect(draft?.steps[0]?.phaseHint).toBe("change");
    expect(draft?.steps[1]?.phaseHint).toBe("verify");
    expect(draft?.steps[0]?.targetRefs).toEqual(["src/App.jsx"]);
  });

  it("coerces proposedStructure, flowMermaid, and verificationCommands", () => {
    const draft = coerceDiscoveredPlanDraft({
      findings: ["category vs family mismatch"],
      proposedStructure: "cases/{eco}/atomic/{category}/{slug}/",
      flowMermaid: "flowchart LR\n  A[discover] --> B[load]",
      verificationCommands: ["pnpm test", "pnpm case:validate"],
      steps: [
        {
          phaseHint: "change",
          intent: "Encode path rules",
          actionSummary: "Update packages/runner/src/paths.js",
          targetRefs: ["packages/runner/src/paths.js"],
          expectedOutcome: "Canonical paths preferred",
        },
      ],
    });
    expect(draft?.proposedStructure).toContain("cases/{eco}/atomic");
    expect(draft?.flowMermaid).toContain("discover");
    expect(draft?.verificationCommands).toEqual([
      "pnpm test",
      "pnpm case:validate",
    ]);
    expect(draft?.findings).toEqual(["category vs family mismatch"]);
  });

  it("coerces rules, outputShape, and outOfScope", () => {
    const draft = coerceDiscoveredPlanDraft({
      rules: ["Keep existing IDs"],
      outputShape: '{ "count": 0, "tasks": [] }',
      outOfScope: ["Starter layout"],
      steps: [
        {
          phaseHint: "change",
          intent: "Add JSON output",
          actionSummary: "Print catalog records",
          targetRefs: ["packages/runner/src/cli.js"],
          expectedOutcome: "JSON parses",
        },
      ],
    });
    expect(draft?.rules).toEqual(["Keep existing IDs"]);
    expect(draft?.outputShape).toContain("count");
    expect(draft?.outOfScope).toEqual(["Starter layout"]);
  });

  it("keeps write and mustRead lists from the draft step", () => {
    const draft = coerceDiscoveredPlanDraft({
      steps: [
        {
          phaseHint: "change",
          intent: "Update README",
          actionSummary: "Document the public command",
          targetRefs: ["README.md", "src/pages/NavigationPage.ts"],
          write: ["README.md"],
          mustRead: ["src/pages/NavigationPage.ts"],
          expectedOutcome: "README names the command",
        },
      ],
    });
    expect(draft?.steps[0]?.write).toEqual(["README.md"]);
    expect(draft?.steps[0]?.mustRead).toEqual(["src/pages/NavigationPage.ts"]);
  });

  it("keeps declared verify command and expected result fields", () => {
    const draft = coerceDiscoveredPlanDraft({
      steps: [
        {
          phaseHint: "verify",
          intent: "Run the focused test",
          actionSummary: "pnpm test",
          targetRefs: ["src/widget.test.ts"],
          expectedOutcome: "Covered",
          verification: "pnpm test",
          expectedExit: 1,
          expectOutput: "widget pending",
        },
      ],
    });
    expect(draft?.steps[0]).toMatchObject({
      verification: "pnpm test",
      expectedExit: 1,
      expectOutput: "widget pending",
    });
  });

  it("returns undefined when steps cannot be coerced", () => {
    expect(coerceDiscoveredPlanDraft({ steps: [{ foo: 1 }] })).toBeUndefined();
  });

  it("coerces a top-level step array instead of collapsing to one row", () => {
    const draft = coerceDiscoveredPlanDraft([
      {
        type: "Verify",
        phaseHint: "Phase 1: Freeze",
        intent: "Baseline typecheck",
        actionSummary: "Run pnpm typecheck",
        targetRefs: [],
        expectedOutcome: "Typecheck passes",
      },
      {
        type: "Change",
        phaseHint: "Phase 2: Canonical layout",
        intent: "Add packages/cases loader",
        actionSummary: "Create packages/cases/src/loader.js from runner loader",
        targetRefs: ["packages/cases/src/loader.js"],
        expectedOutcome: "Loader exists",
      },
      {
        type: "Change",
        phaseHint: "Phase 2: Canonical layout",
        intent: "Register workspace package",
        actionSummary: "Add packages/cases to pnpm-workspace.yaml",
        targetRefs: ["pnpm-workspace.yaml"],
        expectedOutcome: "Workspace lists packages/cases",
      },
      {
        type: "Verify",
        phaseHint: "Phase 2: Canonical layout",
        intent: "Confirm package typechecks",
        actionSummary: "Run pnpm typecheck for packages/cases",
        targetRefs: ["packages/cases"],
        expectedOutcome: "packages/cases typechecks",
      },
    ]);
    expect(draft?.steps.length).toBe(4);
    expect(draft?.steps.filter((s) => s.phaseHint === "change").length).toBe(2);
    expect(draft?.steps.filter((s) => s.phaseHint === "verify").length).toBe(2);
    expect(draft?.steps[1]?.targetRefs).toEqual([
      "packages/cases/src/loader.js",
    ]);
  });
});
