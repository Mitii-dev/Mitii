import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { parseDraftJson } from "../../adapters/llm/modelJson";
import { coerceDiscoveredPlanDraft } from "../../adapters/llm/coerceDiscoveredPlanDraft";
import { draftPlanFromDiscovery } from "../../adapters/llm/draftPlanFromDiscovery";
import { applyDiscoveredPlanDraft } from "../../helpers/ApplyDiscoveredPlanDraft";
import { extractSkillPhaseHints } from "../../helpers/draftSkillHints";
import { PlanningPipeline } from "../../index";
import { fakeLlm, baseInput } from "../planningHarness";
import {
  baseInput as applyInput,
  skeletonWithDiscover,
} from "./applyDiscoveredPlanDraft.fixtures";

const VISIBLE_SKILL = readFileSync(
  new URL(
    "../../../../../../sdk/skills/planning-visible/SKILL.md",
    import.meta.url,
  ),
  "utf8",
);

describe("planning empty-phase crash", () => {
  it("does not treat planning-visible contract prose as skeleton phases", () => {
    expect(
      extractSkillPhaseHints([
        { id: "planning-visible", content: VISIBLE_SKILL },
      ]),
    ).toEqual([]);
    expect(
      extractSkillPhaseHints([
        {
          id: "legacy-outline",
          content: "# Planning\n\nChange:\n- Edit src/App.jsx\n\nVerify:\n- Run tests\n",
        },
      ]).map((hint) => hint.name),
    ).toEqual(["Change", "Verify"]);
  });

  it("recovers complete steps from truncated draft JSON and ignores command arrays", () => {
    const truncated = [
      '{"objective":"Add profiles","verificationCommands":["npm run test:profiles","npm run typecheck"],"steps":[',
      '{"phaseHint":"change","intent":"Phase 1 — Add catalog","actionSummary":"Create runProfiles.ts","targetRefs":["src/runProfiles.ts"],"expectedOutcome":"Catalog exists","write":["src/runProfiles.ts"]},',
      '{"phaseHint":"verify","intent":"Verify catalog","actionSummary":"Run `npm run test:profiles`","targetRefs":["src/runProfiles.ts"],"expectedOutcome":"Checks pass","verification":"npm run test:profiles"},',
      '{"phaseHint":"verify","intent":"Verify list","actionSummary":"Run list","targetRefs":["src/runProfiles.ts"],"expectedOutcome":"Names print","mustRead":["scripts/run',
    ].join("");

    const raw = parseDraftJson(truncated);
    const draft = coerceDiscoveredPlanDraft(raw);
    expect(draft?.steps.map((step) => step.intent)).toEqual([
      "Phase 1 — Add catalog",
      "Verify catalog",
    ]);
    expect(draft?.verificationCommands).toEqual([
      "npm run test:profiles",
      "npm run typecheck",
    ]);
    expect(draft?.steps.some((step) => step.intent.includes("npm run"))).toBe(
      false,
    );
  });

  it("ships a ready truncated retry instead of crashing the fallback skeleton", async () => {
    const truncated = `${JSON.stringify({
      objective: "Multi-phase notes feature",
      verificationCommands: ["pnpm test"],
      steps: [
        {
          phaseHint: "change",
          intent: "Add notes create API",
          actionSummary: "Create POST /notes",
          targetRefs: ["notes/create.ts"],
          expectedOutcome: "Notes can be created",
        },
        {
          phaseHint: "verify",
          intent: "Cover create + list",
          actionSummary: "Run `pnpm test`",
          targetRefs: ["notes/create.ts"],
          expectedOutcome: "Tests pass",
        },
      ],
    }).slice(0, -2)}`;

    const brief = {
      schemaVersion: 1 as const,
      objective: "Multi-phase notes feature",
      filesRead: [
        { path: "notes/create.ts", reason: "discovery_tool_read" },
        { path: "notes/List.tsx", reason: "discovery_tool_read" },
      ],
      targets: [],
      proposedChangeSurfaces: [
        {
          path: "notes/create.ts",
          actionHint: "Change",
          riskLevel: "medium" as const,
          evidence: "No create endpoint yet",
        },
      ],
      discoveredConstraints: [],
      verificationHints: [{ kind: "test" as const, reason: "Cover create" }],
      openQuestions: [],
      confidence: "high" as const,
    };

    const result = await draftPlanFromDiscovery({
      input: baseInput({
        mode: "agent",
        route: "plan",
        planningDepth: "visible",
        discoveryBrief: brief,
      }),
      discoveryBrief: brief,
      llm: fakeLlm([
        { content: "", finishReason: "length" },
        { content: truncated, finishReason: "length" },
      ]),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.steps.some((step) => step.phaseHint === "change")).toBe(
      true,
    );
    expect(result.draft.steps.some((step) => step.phaseHint === "verify")).toBe(
      true,
    );
  });

  it("does not throw when a visible skill plan falls back after a truncated draft", async () => {
    const result = await new PlanningPipeline({
      llm: fakeLlm([
        { content: "", reasoning: "thinking", finishReason: "length" },
        { content: '{"objective":"Add profiles","steps":[', finishReason: "length" },
        { content: "", finishReason: "length" },
        { content: "", finishReason: "length" },
      ]),
    }).plan(
      baseInput({
        query:
          "Build Run Profiles and tag the current specs. Keep desktop / tablet / cross working.",
        mode: "agent",
        route: "plan",
        planningDepth: "visible",
        skills: [
          { id: "planning-visible", content: VISIBLE_SKILL, priority: 200 },
        ],
        evidence: {
          primaryIntent: "feature",
          secondaryIntents: ["config", "test"],
          interactionIntent: "act",
          scope: "multi_file",
          complexity: "complex",
          risk: "medium",
          clarity: "clear",
          targets: [],
          constraints: ["Do not rewrite the page-object framework"],
          requestedOutcomes: [],
          recommendsPlanning: true,
          recommendsVerification: true,
          changeImpact: ["code", "config"],
          taskSize: "large",
        },
        discoveryBrief: {
          schemaVersion: 1,
          objective: "Build Run Profiles",
          filesRead: [
            { path: "README.md", reason: "discovery_tool_read" },
            { path: "wdio.desktop.conf.ts", reason: "discovery_tool_read" },
            { path: "test/shared/config/testConfig.ts", reason: "discovery_tool_read" },
            {
              path: "test/specs/Desktop/Smoke/login.spec.ts",
              reason: "discovery_sample_read",
            },
          ],
          targets: [],
          proposedChangeSurfaces: [
            {
              path: "README.md",
              actionHint: "Update",
              riskLevel: "low",
              evidence: "discovery_tool_read",
            },
            {
              path: "wdio.desktop.conf.ts",
              actionHint: "Change",
              riskLevel: "medium",
              evidence: "discovery_tool_read",
            },
            {
              path: "test/shared/config/testConfig.ts",
              actionHint: "Change",
              riskLevel: "medium",
              evidence: "discovery_tool_read",
            },
          ],
          discoveredConstraints: [],
          verificationHints: [{ kind: "test", reason: "desktop suite" }],
          openQuestions: [],
          confidence: "medium",
          readiness: {
            progressPct: 62,
            status: "capped_incomplete",
            gaps: ["test/specs/Tablet"],
          },
        },
        strategyOverride: {
          schemaVersion: 1,
          strategy: "discover_and_plan",
          rationale: "Runtime discovery already ran.",
          skipDiscover: true,
          useBuildEvidence: false,
        },
      }),
    );

    expect(result.reasonCodes.length).toBeGreaterThan(0);
    expect(result.plan?.phases.every((phase) => phase.steps.length > 0)).toBe(
      true,
    );
    expect(
      result.plan?.phases.some((phase) =>
        /every visible plan uses this contract/i.test(phase.name),
      ),
    ).toBe(false);
    expect(
      result.plan?.phases
        .flatMap((phase) => phase.steps)
        .some((step) => /discovery_tool_read/.test(step.actionSummary)),
    ).toBe(false);
  });

  it("keeps sampled spec writes and never emits an empty phase", () => {
    const input = applyInput();
    input.discoveryBrief = {
      ...input.discoveryBrief!,
      filesRead: [
        { path: "src/App.jsx", reason: "discovery_tool_read" },
        {
          path: "test/specs/login.spec.ts",
          reason: "discovery_sample_read",
        },
        { path: "CONTRIBUTING.md", reason: "discovery_root_peek" },
      ],
      readiness: {
        progressPct: 70,
        status: "capped_incomplete",
        gaps: ["scripts/ generators unread"],
      },
    };

    const plan = applyDiscoveredPlanDraft({
      skeleton: skeletonWithDiscover(),
      draft: {
        steps: [
          {
            phaseHint: "change",
            intent: "Phase 1 — Tag login spec",
            actionSummary: "Add profile tags to login.spec.ts",
            targetRefs: ["test/specs/login.spec.ts"],
            write: ["test/specs/login.spec.ts"],
            expectedOutcome: "login.spec.ts is tagged",
          },
          {
            phaseHint: "change",
            intent: "Phase 2 — Ignore unread peek",
            actionSummary: "Do not edit CONTRIBUTING.md from a root peek",
            targetRefs: ["CONTRIBUTING.md"],
            write: ["CONTRIBUTING.md"],
            expectedOutcome: "Peek path stays unread evidence",
          },
          {
            phaseHint: "verify",
            intent: "Verify notes UI builds",
            actionSummary: "Run pnpm build",
            targetRefs: ["src/App.jsx"],
            expectedOutcome: "build passes",
          },
        ],
      },
      input,
    });

    expect(plan.phases.every((phase) => phase.steps.length > 0)).toBe(true);
    const writes = plan.phases.flatMap((phase) =>
      phase.steps.flatMap((step) => step.write ?? []),
    );
    expect(writes).toContain("test/specs/login.spec.ts");
    expect(writes).not.toContain("CONTRIBUTING.md");
  });

  it("keeps omitted writes on a materialized Tests phase", () => {
    const input = applyInput();
    input.discoveryBrief = {
      ...input.discoveryBrief!,
      filesRead: [
        { path: "src/App.jsx", reason: "discovery_tool_read" },
        { path: "package.json", reason: "discovery_tool_read" },
      ],
      proposedChangeSurfaces: [
        {
          path: "src/App.jsx",
          actionHint: "Edit",
          riskLevel: "low",
          evidence: "Notes UI lives here",
        },
      ],
    };

    const plan = applyDiscoveredPlanDraft({
      skeleton: skeletonWithDiscover(),
      draft: {
        steps: [
          {
            phaseHint: "change",
            intent: "Phase 1 — UI shell",
            actionSummary: "Add note-input in src/App.jsx",
            targetRefs: ["src/App.jsx"],
            expectedOutcome: "Shell renders",
          },
          {
            phaseHint: "change",
            intent: "Phase 3 — Tests",
            actionSummary: "Add Vitest coverage in package.json",
            targetRefs: ["package.json", "src/App.jsx"],
            expectedOutcome: "Tests cover save and delete",
          },
          {
            phaseHint: "verify",
            intent: "Verify notes tests",
            actionSummary: "Run `pnpm test`",
            targetRefs: ["package.json"],
            expectedOutcome: "Tests pass",
          },
        ],
      },
      input,
    });

    const testsPhase = plan.phases.find((phase) => phase.name === "Tests");
    expect(testsPhase).toBeDefined();
    expect(testsPhase?.steps[0]?.write).toEqual(["package.json", "src/App.jsx"]);
    expect(
      plan.phases
        .find((phase) => phase.id === "phase-verify")
        ?.steps.every((step) => (step.write ?? []).length === 0),
    ).toBe(true);
  });
});
