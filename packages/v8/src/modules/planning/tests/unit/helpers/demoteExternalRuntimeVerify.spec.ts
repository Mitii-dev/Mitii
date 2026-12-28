import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION } from "../../../constants";
import type { PlanArtifact, PlanStep, PlanningParsedInput } from "../../../contracts";
import {
  planCreatedRuntimeScript,
  planDefinedScripts,
  startsExternalRuntime,
} from "../../../helpers/demoteExternalRuntimeVerify";
import { dropUnsoundPlanVerification } from "../../../helpers/dropUnsoundPlanVerification";
import { extractPackageScripts } from "../../../helpers/extractPackageScripts";

const MANIFEST = JSON.stringify(
  {
    name: "suite",
    scripts: {
      "test:profile": "node scripts/runProfile.js",
      "desktop:test": "wdio run wdio.desktop.conf.ts",
      "e2e": "npm run desktop:test",
      "pw:list": "playwright test --list",
    },
  },
  null,
  2,
);

function input(manifest = MANIFEST): PlanningParsedInput {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    query: "Add suite profiles",
    mode: "plan",
    route: "plan",
    planningDepth: "visible",
    explorationDepth: "auto",
    evidence: {
      primaryIntent: "feature",
      secondaryIntents: [],
      scope: "package",
      complexity: "complex",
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
    discoveryBrief: {
      schemaVersion: PLANNING_SCHEMA_VERSION,
      objective: "Add suite profiles",
      filesRead: [{ path: "package.json", reason: "discovery_tool_read", excerpt: manifest }],
      targets: [],
      proposedChangeSurfaces: [],
      discoveredConstraints: [],
      verificationHints: [],
      openQuestions: [],
      confidence: "medium",
    },
  } as PlanningParsedInput;
}

function verifyStep(id: string, verification: string): PlanStep {
  return {
    id,
    intent: id,
    targetRefs: ["package.json"],
    actionSummary: id,
    expectedOutcome: "passes",
    verification,
    riskLevel: "low",
  };
}

function plan(steps: PlanStep[], commands: string[], buildSteps: PlanStep[] = []): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Add suite profiles",
    assumptions: [],
    openQuestions: [],
    contextReviewed: [],
    constraints: [],
    dimensions: {
      scope: "package",
      risk: "medium",
      clarity: "clear",
      complexity: "complex",
      changeImpact: ["code"],
    },
    phases: [
      ...(buildSteps.length > 0
        ? [{ id: "phase-build", name: "Build", purpose: "Change", steps: buildSteps, dependencies: [], successCriteria: [] }]
        : []),
      {
        id: "phase-verify",
        name: "Verify",
        purpose: "Prove",
        steps,
        dependencies: [],
        successCriteria: [],
      },
    ],
    risks: [],
    alternatives: [],
    verification: { checks: [], manualQa: [], commands },
    approvalRequired: false,
    processHintsApplied: [],
  };
}

describe("demoteExternalRuntimeVerify", () => {
  it("moves a live browser suite to manual QA when a runnable Verify step exists", () => {
    const next = dropUnsoundPlanVerification(
      plan(
        [
          verifyStep("verify-list", "npm run test:profile -- --list"),
          verifyStep("verify-desktop", "npm run desktop:test"),
        ],
        ["npm run desktop:test"],
      ),
      input(),
    );
    const ids = next.phases[0]?.steps.map((step) => step.id);
    expect(ids).toEqual(["verify-list"]);
    expect(next.verification.commands).not.toContain("npm run desktop:test");
    expect(next.verification.manualQa).toContain(
      "Run `npm run desktop:test` where a browser/device is available",
    );
  });

  it("keeps the live suite when it is the only Verify step", () => {
    const next = dropUnsoundPlanVerification(
      plan([verifyStep("verify-desktop", "npm run desktop:test")], ["npm run desktop:test"]),
      input(),
    );
    expect(next.phases[0]?.steps.map((step) => step.id)).toEqual(["verify-desktop"]);
    expect(next.verification.commands).toEqual(["npm run desktop:test"]);
    expect(next.verification.manualQa).toEqual([]);
  });

  it("resolves scripts that call other scripts and direct runner commands", () => {
    const scripts = extractPackageScripts("package.json", MANIFEST);
    expect(startsExternalRuntime("npm run e2e", scripts)).toBe(true);
    expect(startsExternalRuntime("pnpm desktop:test", scripts)).toBe(true);
    expect(startsExternalRuntime("npx playwright test", scripts)).toBe(true);
    expect(startsExternalRuntime("npm run pw:list", scripts)).toBe(false);
    expect(startsExternalRuntime("npm run desktop:test -- --dry-run", scripts)).toBe(false);
    expect(startsExternalRuntime("npm run test:profile -- --list", scripts)).toBe(false);
    expect(startsExternalRuntime("npm test", scripts)).toBe(false);
  });

  it("demotes a live suite listed only in verification.commands when a runnable check exists", () => {
    const next = dropUnsoundPlanVerification(
      plan(
        [verifyStep("verify-list", "npm run test:profile -- --list")],
        ["npm run test:profile -- --list", "npx wdio run wdio.desktop.conf.ts", "npm run desktop:test"],
      ),
      input(),
    );
    expect(next.phases[0]?.steps.map((step) => step.id)).toEqual(["verify-list"]);
    expect(next.verification.commands).toEqual(["npm run test:profile -- --list"]);
    expect(next.verification.manualQa).toEqual([
      "Run `npx wdio run wdio.desktop.conf.ts` where a browser/device is available",
      "Run `npm run desktop:test` where a browser/device is available",
    ]);
  });

  it("counts a runnable verification.commands entry as the other check", () => {
    const review: PlanStep = { ...verifyStep("verify-desktop", "npm run desktop:test") };
    const next = dropUnsoundPlanVerification(
      plan([review], ["npx tsc --noEmit", "npm run desktop:test"]),
      input(),
    );
    expect(next.verification.commands).toEqual(["npx tsc --noEmit"]);
    // The phase keeps its row (schema needs one) without the live command.
    expect(next.phases[0]?.steps).toHaveLength(1);
    expect(next.phases[0]?.steps[0]?.verification).toBeUndefined();
  });

  it("keeps a live suite listed only in commands when nothing else is runnable", () => {
    const next = dropUnsoundPlanVerification(
      plan([{ ...verifyStep("verify-review", "npm run desktop:test") }], ["npm run desktop:test"]),
      input(),
    );
    expect(next.verification.commands).toEqual(["npm run desktop:test"]);
    expect(next.verification.manualQa).toEqual([]);
  });

  it("treats a plan-created script wired to a runner config as a live suite", () => {
    const runner: PlanStep = {
      id: "add-runner",
      intent: "Add the profile runner",
      targetRefs: ["scripts/x.ts"],
      write: ["scripts/x.ts"],
      actionSummary: "Create scripts/x.ts that starts wdio.desktop.conf.ts with the chosen profile",
      expectedOutcome: "Profiles run",
      riskLevel: "low",
    };
    const next = dropUnsoundPlanVerification(
      plan(
        [verifyStep("verify-run", "tsx scripts/x.ts smoke"), verifyStep("verify-types", "npx tsc --noEmit")],
        [],
        [runner],
      ),
      input(),
    );
    expect(next.phases[1]?.steps.map((step) => step.id)).toEqual(["verify-types"]);
    expect(next.verification.manualQa).toContain(
      "Run `tsx scripts/x.ts smoke` where a browser/device is available",
    );
  });

  it("follows a package script into a file the plan writes next to a runner config", () => {
    const writer: PlanStep = {
      id: "add-profiles",
      intent: "Add run profiles",
      targetRefs: ["scripts/runProfile.js"],
      write: ["scripts/runProfile.js", "wdio.profiles.conf.ts"],
      actionSummary: "Write the profile script and its config",
      expectedOutcome: "Profiles exist",
      riskLevel: "low",
    };
    const built = plan([], [], [writer]);
    const planCreated = planCreatedRuntimeScript(built, (phase) => phase.name === "Verify");
    const scripts = extractPackageScripts("package.json", MANIFEST);
    expect(startsExternalRuntime("npm run test:profile -- smoke desktop", scripts, { planCreated })).toBe(true);
    expect(startsExternalRuntime("npm run test:profile -- --list", scripts, { planCreated })).toBe(false);
  });

  it("leaves a plan-created script alone when nothing ties it to a live runtime", () => {
    const writer: PlanStep = {
      id: "add-check",
      intent: "Add a schema check",
      targetRefs: ["scripts/x.ts"],
      write: ["scripts/x.ts"],
      actionSummary: "Create scripts/x.ts that validates the JSON schema",
      expectedOutcome: "Schema validated",
      riskLevel: "low",
    };
    const planCreated = planCreatedRuntimeScript(plan([], [], [writer]), (phase) => phase.name === "Verify");
    expect(planCreated("tsx scripts/x.ts")).toBe(false);
    expect(planCreated("tsx ./scripts/other.ts")).toBe(false);
  });

  describe("a script the plan itself adds to package.json (Dec 27 11:50 plan shape)", () => {
    const addScript: PlanStep = {
      id: "phase-2-draft-1",
      intent: "Phase 2 — Profile CLI and npm script",
      targetRefs: ["scripts/runProfile.ts", "package.json", "scripts/helpers/process.ts"],
      write: ["scripts/runProfile.ts", "package.json"],
      actionSummary:
        "Add scripts/runProfile.ts that parses argv (profile name, optional platform override, or 'list') and delegates via ProcessHelper.runAndWait(\"npm\", [\"run\", \"<platform>\"]); add \"test:profile\": \"tsx scripts/runProfile.ts\" to package.json scripts.",
      expectedOutcome: "Profiles run",
      riskLevel: "low",
    };
    const wireConfigs: PlanStep = {
      id: "phase-3-draft-1",
      intent: "Phase 3 — Wire profile selection into WDIO configs and runners",
      targetRefs: ["wdio.desktop.conf.ts", "wdio.tablet.conf.ts", "scripts/runDesktop.ts"],
      write: ["wdio.desktop.conf.ts", "wdio.tablet.conf.ts", "scripts/runDesktop.ts"],
      actionSummary: "When process.env.PROFILE is set, replace the hardcoded specs glob with resolveSpecs(profile).",
      expectedOutcome: "Configs honour PROFILE",
      riskLevel: "low",
    };
    const verify = [
      verifyStep("phase-verify-draft-1", "npm run test:profile -- list"),
      verifyStep("phase-verify-draft-3", "npm run test:profile -- smoke desktop"),
    ];
    const commands = ["npm run test:profile -- list", "npm run test:profile -- smoke desktop"];
    const billbuddy = JSON.stringify({
      scripts: {
        desktop: "tsx scripts/runDesktop.ts",
        "desktop:test": "wdio run ./wdio.desktop.conf.ts",
        "cross:test": "wdio run ./wdio.cross.conf.ts",
      },
    });

    it("reads the script pair from the step that writes the manifest", () => {
      expect(planDefinedScripts(plan([], [], [addScript, wireConfigs]))).toEqual([
        { manifestPath: "package.json", name: "test:profile", command: "tsx scripts/runProfile.ts" },
      ]);
    });

    it("regression: the smoke run moves to manual QA and the list stays in Verify", () => {
      const next = dropUnsoundPlanVerification(
        plan(verify, commands, [addScript, wireConfigs]),
        input(billbuddy),
      );
      const verifyPhase = next.phases.find((phase) => phase.name === "Verify");
      expect(verifyPhase?.steps.map((step) => step.id)).toEqual(["phase-verify-draft-1"]);
      expect(next.verification.commands).toEqual(["npm run test:profile -- list"]);
      expect(next.verification.manualQa).toContain(
        "Run `npm run test:profile -- smoke desktop` where a browser/device is available",
      );
    });

    it("keeps a plan-defined script in Verify when the plan writes no runner config", () => {
      const plain: PlanStep = {
        ...addScript,
        actionSummary: "Add scripts/check.ts; add \"check:schema\": \"tsx scripts/check.ts\" to package.json scripts.",
        write: ["scripts/check.ts", "package.json"],
        targetRefs: ["scripts/check.ts", "package.json"],
      };
      const checks = [verifyStep("verify-schema", "npm run check:schema"), verifyStep("verify-types", "npx tsc --noEmit")];
      const next = dropUnsoundPlanVerification(plan(checks, ["npm run check:schema"], [plain]), input(billbuddy));
      expect(next.phases.at(-1)?.steps.map((step) => step.id)).toEqual(["verify-schema", "verify-types"]);
      expect(next.verification.commands).toEqual(["npm run check:schema"]);
    });

    it("prefers the manifest's existing script over a same-named plan pair", () => {
      const shadow: PlanStep = {
        ...addScript,
        actionSummary: "Edit package.json: \"desktop:test\": \"node scripts/noop.js\"",
      };
      const next = dropUnsoundPlanVerification(
        plan([verifyStep("verify-desktop", "npm run desktop:test"), verifyStep("verify-types", "npx tsc --noEmit")], [], [shadow]),
        input(),
      );
      expect(next.phases.at(-1)?.steps.map((step) => step.id)).toEqual(["verify-types"]);
    });
  });
});
