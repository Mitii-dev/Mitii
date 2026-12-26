import { describe, expect, it } from "vitest";

import { applyDiscoveredPlanDraft } from "../../helpers/ApplyDiscoveredPlanDraft";
import type { DiscoveredPlanDraft } from "../../contracts";
import {
  baseInput,
  skeletonWithDiscover,
} from "./applyDiscoveredPlanDraft.fixtures";

describe("applyDiscoveredPlanDraft", () => {
  it("drops Discover and puts Change/Verify draft rows on the right phases", () => {
    const draft: DiscoveredPlanDraft = {
      steps: [
        {
          phaseHint: "change",
          intent: "Build notes UI shell",
          actionSummary: "Add textarea and save button in App.jsx",
          targetRefs: ["src/App.jsx"],
          expectedOutcome: "UI testids render",
          retrySafe: true,
        },
        {
          phaseHint: "verify",
          intent: "Verify notes UI builds",
          actionSummary: "Run pnpm build",
          targetRefs: ["src/App.jsx", "package.json"],
          expectedOutcome: "build passes",
        },
        {
          phaseHint: "change",
          intent: "Add localStorage persistence",
          actionSummary: "Persist notes under mitii-notes",
          targetRefs: ["src/App.jsx"],
          expectedOutcome: "notes reload",
          retrySafe: false,
        },
      ],
    };

    const plan = applyDiscoveredPlanDraft({
      skeleton: skeletonWithDiscover(),
      draft,
      input: baseInput(),
    });

    expect(plan.phases.map((phase) => phase.name)).toEqual([
      "Change",
      "Verify",
    ]);
    const change = plan.phases.find((phase) => phase.name === "Change")!;
    expect(change.steps.map((step) => step.intent)).toEqual([
      "Build notes UI shell",
      "Add localStorage persistence",
    ]);
    expect(change.steps[0]?.retrySafe).toBe(true);
    expect(change.steps[1]?.retrySafe).toBe(false);
    expect(
      change.steps.some((step) => step.targetRefs.includes("CONTRIBUTING.md")),
    ).toBe(false);
    const verify = plan.phases.find((phase) => phase.name === "Verify")!;
    expect(verify.steps[0]?.intent).toBe("Verify notes UI builds");
  });

  it("stamps discovery readiness without promoting dig gaps into openQuestions", () => {
    const draft: DiscoveredPlanDraft = {
      steps: [
        {
          phaseHint: "change",
          intent: "Build notes UI shell",
          actionSummary: "Add textarea and save button in App.jsx",
          targetRefs: ["src/App.jsx"],
          expectedOutcome: "UI testids render",
        },
        {
          phaseHint: "verify",
          intent: "Verify notes UI builds",
          actionSummary: "Run pnpm build",
          targetRefs: ["src/App.jsx"],
          expectedOutcome: "build passes",
        },
      ],
    };
    const input = baseInput();
    input.discoveryBrief = {
      ...input.discoveryBrief!,
      readiness: {
        progressPct: 70,
        status: "capped_incomplete",
        gaps: ["scripts/ generators unread"],
      },
    };

    const plan = applyDiscoveredPlanDraft({
      skeleton: skeletonWithDiscover(),
      draft,
      input,
    });

    expect(plan.discoveryReadiness?.progressPct).toBe(70);
    expect(plan.discoveryReadiness?.status).toBe("capped_incomplete");
    // Dig research leftovers are stripped from stamped readiness gaps.
    expect(plan.discoveryReadiness?.gaps ?? []).not.toContain(
      "scripts/ generators unread",
    );
    expect(plan.openQuestions).not.toContain("scripts/ generators unread");
  });

  it("keeps capped discovery peeks off Change write lists", () => {
    const draft: DiscoveredPlanDraft = {
      steps: [
        {
          phaseHint: "change",
          intent: "Build notes UI shell",
          actionSummary: "Add textarea and save button in App.jsx",
          targetRefs: ["src/App.jsx", "CONTRIBUTING.md"],
          write: ["src/App.jsx", "CONTRIBUTING.md"],
          expectedOutcome: "UI testids render",
        },
        {
          phaseHint: "verify",
          intent: "Verify notes UI builds",
          actionSummary: "Run pnpm build",
          targetRefs: ["src/App.jsx"],
          expectedOutcome: "build passes",
        },
      ],
    };
    const input = baseInput();
    input.discoveryBrief = {
      ...input.discoveryBrief!,
      readiness: {
        progressPct: 70,
        status: "capped_incomplete",
        gaps: ["scripts/ generators unread"],
      },
    };

    const plan = applyDiscoveredPlanDraft({
      skeleton: skeletonWithDiscover(),
      draft,
      input,
    });
    const change = plan.phases
      .find((phase) => phase.name === "Change")
      ?.steps.find((step) => step.intent === "Build notes UI shell");
    expect(plan.discoveryReadiness?.status).toBe("capped_incomplete");
    expect(change?.write).toEqual(["src/App.jsx"]);
    expect(change?.write ?? []).not.toContain("CONTRIBUTING.md");
  });

  it("strips discovery_tool_read junk from Change steps", () => {
    const draft: DiscoveredPlanDraft = {
      steps: [
        {
          phaseHint: "change",
          intent: "Peek package.json",
          actionSummary: "discovery_tool_read of package.json",
          targetRefs: ["package.json"],
          expectedOutcome: "Saw package.json",
        },
        {
          phaseHint: "change",
          intent: "Build notes UI shell",
          actionSummary: "Add textarea and save button in App.jsx",
          targetRefs: ["src/App.jsx"],
          expectedOutcome: "UI testids render",
        },
        {
          phaseHint: "verify",
          intent: "Verify notes UI builds",
          actionSummary: "Run pnpm build",
          targetRefs: ["src/App.jsx"],
          expectedOutcome: "build passes",
        },
      ],
    };

    const plan = applyDiscoveredPlanDraft({
      skeleton: skeletonWithDiscover(),
      draft,
      input: baseInput(),
    });
    const change = plan.phases.find((phase) => phase.name === "Change")!;
    expect(change.steps.map((step) => step.intent)).toEqual([
      "Build notes UI shell",
    ]);
    expect(
      change.steps.some((step) =>
        step.actionSummary.includes("discovery_tool_read"),
      ),
    ).toBe(false);
  });

  it("applies proposedStructure, flowMermaid, and verificationCommands", () => {
    const draft: DiscoveredPlanDraft = {
      findings: ["dual-root paths still active"],
      proposedStructure: "cases/{ecosystem}/atomic/{category}/{slug}/",
      flowMermaid: "flowchart LR\n  discover --> load --> grade",
      verificationCommands: [
        "pnpm test",
        "pnpm case:validate",
        "pnpm catalog",
      ],
      steps: [
        {
          phaseHint: "change",
          intent: "Phase 1 — Freeze inventory",
          actionSummary: "Snapshot case ids",
          targetRefs: ["src/App.jsx"],
          expectedOutcome: "Inventory artifact exists",
        },
        {
          phaseHint: "verify",
          intent: "Validate cases",
          actionSummary: "Run `pnpm case:validate`",
          targetRefs: [],
          expectedOutcome: "Exit 0",
        },
      ],
    };

    const plan = applyDiscoveredPlanDraft({
      skeleton: skeletonWithDiscover(),
      draft,
      input: baseInput(),
    });

    expect(plan.proposedStructure).toContain("cases/{ecosystem}/atomic");
    expect(plan.flowMermaid).toContain("discover --> load");
    expect(plan.verification.commands).toEqual([
      "pnpm test",
      "pnpm case:validate",
      "pnpm catalog",
    ]);
    expect(plan.findings).toContain("dual-root paths still active");
  });

  it("does not dump unused discovery hint commands into verification.commands", () => {
    const draft: DiscoveredPlanDraft = {
      verificationCommands: ["pnpm test"],
      steps: [
        {
          phaseHint: "change",
          intent: "Build notes UI shell",
          actionSummary: "Add textarea and save button in App.jsx",
          targetRefs: ["src/App.jsx"],
          expectedOutcome: "UI testids render",
        },
        {
          phaseHint: "verify",
          intent: "Verify notes UI",
          actionSummary: "Run `pnpm test`",
          targetRefs: ["src/App.jsx"],
          expectedOutcome: "Exit 0",
        },
      ],
    };
    const input = baseInput();
    input.discoveryBrief = {
      ...input.discoveryBrief!,
      verificationHints: [
        { kind: "test", command: "pnpm test", reason: "declared test" },
        { kind: "unknown", command: "pnpm start", reason: "runner start" },
      ],
    };
    const plan = applyDiscoveredPlanDraft({
      skeleton: skeletonWithDiscover(),
      draft,
      input,
    });
    expect(plan.verification.commands).toEqual(["pnpm test"]);
    expect(plan.verification.commands).not.toContain("pnpm start");
  });

  it("applies rules, outputShape, and outOfScope", () => {
    const draft: DiscoveredPlanDraft = {
      rules: ["Keep existing IDs"],
      outputShape: '{ "count": 0, "tasks": [] }',
      outOfScope: ["Starter layout"],
      steps: [
        {
          phaseHint: "change",
          intent: "Add JSON output",
          actionSummary: "Print catalog records",
          targetRefs: ["src/App.jsx"],
          expectedOutcome: "JSON parses",
        },
        {
          phaseHint: "verify",
          intent: "Parse output",
          actionSummary: "Run `pnpm test`",
          targetRefs: [],
          expectedOutcome: "Exit 0",
        },
      ],
    };
    const plan = applyDiscoveredPlanDraft({
      skeleton: skeletonWithDiscover(),
      draft,
      input: baseInput(),
    });
    expect(plan.rules).toEqual(["Keep existing IDs"]);
    expect(plan.outputShape).toContain("count");
    expect(plan.outOfScope).toEqual(["Starter layout"]);
  });

  it("materializes Phase 1–N + Verify from Phase-prefixed Change intents", () => {
    const draft: DiscoveredPlanDraft = {
      flowMermaid:
        "flowchart TD\n  P1[Phase 1: Freeze] --> P2[Phase 2: Writers] --> P3[Phase 3: Loaders] --> V[Verify]",
      verificationCommands: ["pnpm case:validate"],
      steps: [
        {
          phaseHint: "change",
          intent: "Phase 1 — Freeze inventory",
          actionSummary: "Snapshot case ids in runner catalog",
          targetRefs: ["packages/runner/src/catalog.js"],
          expectedOutcome: "Inventory frozen",
        },
        {
          phaseHint: "change",
          intent: "Phase 2 — Fix writers",
          actionSummary: "Point writers at canonical cases/ paths",
          targetRefs: ["packages/runner/src/writeCase.js"],
          expectedOutcome: "Writers updated",
        },
        {
          phaseHint: "change",
          intent: "Phase 3 — Fix loaders",
          actionSummary: "Point loaders at canonical layout",
          targetRefs: ["packages/runner/src/loadCase.js"],
          expectedOutcome: "Loaders updated",
        },
        {
          phaseHint: "verify",
          intent: "Validate catalog",
          actionSummary: "Run `pnpm case:validate`",
          targetRefs: ["package.json"],
          expectedOutcome: "Exit 0",
        },
      ],
    };

    const input = baseInput();
    input.query =
      "Migrate case folder layout into a clean canonical structure under cases/";
    input.discoveryBrief = {
      ...input.discoveryBrief!,
      objective: input.query,
      filesRead: [
        { path: "packages/runner/src/catalog.js", reason: "discovery_tool_read" },
        {
          path: "packages/runner/src/writeCase.js",
          reason: "discovery_tool_read",
        },
        {
          path: "packages/runner/src/loadCase.js",
          reason: "discovery_tool_read",
        },
      ],
      proposedChangeSurfaces: [
        {
          path: "packages/runner/src/catalog.js",
          actionHint: "Edit",
          riskLevel: "low",
          evidence: "discovery_tool_read",
        },
        {
          path: "packages/runner/src/writeCase.js",
          actionHint: "Edit",
          riskLevel: "low",
          evidence: "discovery_tool_read",
        },
        {
          path: "packages/runner/src/loadCase.js",
          actionHint: "Edit",
          riskLevel: "low",
          evidence: "discovery_tool_read",
        },
      ],
      verificationHints: [
        {
          kind: "test",
          command: "pnpm case:validate",
          reason: "case validate script",
        },
      ],
    };

    const plan = applyDiscoveredPlanDraft({
      skeleton: skeletonWithDiscover(),
      draft,
      input,
    });

    expect(plan.phases.map((phase) => phase.name)).toEqual([
      "Freeze inventory",
      "Fix writers",
      "Fix loaders",
      "Verify",
    ]);
    expect(plan.phases[0]?.steps[0]?.intent).toContain("Phase 1");
    expect(plan.phases[3]?.name).toBe("Verify");
    expect(plan.verification.commands).toContain("pnpm case:validate");
  });

  it("strips invented packages/cases targets on layout asks", () => {
    const draft: DiscoveredPlanDraft = {
      proposedStructure: "packages/cases/\n  src/\n    loader.js",
      verificationCommands: ["pnpm --filter @mitii/cases test"],
      steps: [
        {
          phaseHint: "change",
          intent: "Phase 1 — Create cases package",
          actionSummary: "Scaffold packages/cases from runner",
          targetRefs: ["packages/cases/src/loader.js"],
          expectedOutcome: "New package exists",
        },
        {
          phaseHint: "change",
          intent: "Phase 2 — Update runner imports",
          actionSummary: "Import from packages/cases",
          targetRefs: ["packages/runner/src/cli.js"],
          expectedOutcome: "Imports updated",
        },
        {
          phaseHint: "verify",
          intent: "Test cases package",
          actionSummary: "Run `pnpm --filter @mitii/cases test`",
          targetRefs: [],
          expectedOutcome: "Pass",
        },
      ],
    };

    const input = baseInput();
    input.query =
      "Migrate older case / folder layout into canonical structure — keep case IDs";
    input.discoveryBrief = {
      ...input.discoveryBrief!,
      objective: input.query,
      filesRead: [
        { path: "packages/runner/src/cli.js", reason: "discovery_tool_read" },
      ],
      proposedChangeSurfaces: [
        {
          path: "packages/runner/src/cli.js",
          actionHint: "Edit",
          riskLevel: "medium",
          evidence: "discovery_tool_read",
        },
      ],
      verificationHints: [],
    };

    const plan = applyDiscoveredPlanDraft({
      skeleton: skeletonWithDiscover(),
      draft,
      input,
    });

    expect(plan.proposedStructure).toBeUndefined();
    const allTargets = plan.phases.flatMap((phase) =>
      phase.steps.flatMap((step) => step.targetRefs),
    );
    expect(allTargets.some((target) => target.startsWith("packages/cases"))).toBe(
      false,
    );
    expect(plan.verification.commands.some((cmd) => cmd.includes("cases"))).toBe(
      false,
    );
  });

  it("copies declared verify command and expected result onto the plan step", () => {
    const draft: DiscoveredPlanDraft = {
      steps: [
        {
          phaseHint: "change",
          intent: "Build notes UI shell",
          actionSummary: "Add textarea and save button in App.jsx",
          targetRefs: ["src/App.jsx"],
          write: ["src/App.jsx"],
          expectedOutcome: "UI testids render",
        },
        {
          phaseHint: "verify",
          intent: "Verify notes UI builds",
          actionSummary: "Run pnpm build",
          targetRefs: ["package.json"],
          expectedOutcome: "build exits 1 until the shell lands",
          verification: "pnpm build",
          expectedExit: 1,
          expectOutput: "notes shell missing",
        },
      ],
    };

    const plan = applyDiscoveredPlanDraft({
      skeleton: skeletonWithDiscover(),
      draft,
      input: baseInput(),
    });
    const verify = plan.phases
      .find((phase) => phase.name === "Verify")
      ?.steps.find((step) => step.intent === "Verify notes UI builds");
    expect(verify?.verification).toBe("pnpm build");
    expect(verify?.expectedExit).toBe(1);
    expect(verify?.expectOutput).toBe("notes shell missing");
  });

  it("keeps an unread ask-named README write after discovery", () => {
    const input = baseInput();
    input.query = "Update the README smoke notes";
    input.evidence.targets = [
      { kind: "folder", value: "scripts", explicit: true },
    ];
    input.discoveryBrief = {
      ...input.discoveryBrief!,
      filesRead: [{ path: "package.json", reason: "discovery_tool_read" }],
      targets: [],
      proposedChangeSurfaces: [
        {
          path: "package.json",
          actionHint: "Inspect",
          riskLevel: "low",
          evidence: "discovery_tool_read",
        },
      ],
    };
    const plan = applyDiscoveredPlanDraft({
      skeleton: skeletonWithDiscover(),
      draft: {
        steps: [
          {
            phaseHint: "change",
            intent: "Update README smoke notes",
            actionSummary: "Edit README.md",
            targetRefs: ["README.md"],
            write: ["README.md"],
            expectedOutcome: "README names the smoke scripts",
          },
          {
            phaseHint: "change",
            intent: "Invent a Next page",
            actionSummary: "Write app/page.jsx",
            targetRefs: ["app/page.jsx"],
            write: ["app/page.jsx"],
            expectedOutcome: "Invented page exists",
          },
        ],
      },
      input,
    });
    const change = plan.phases.find((phase) => phase.name === "Change");
    const writes = (change?.steps ?? []).flatMap((step) => [
      ...(step.write ?? []),
      ...step.targetRefs,
    ]);
    expect(writes).toContain("README.md");
    expect(writes).not.toContain("app/page.jsx");
  });
});
