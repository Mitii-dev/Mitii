import { PLANNING_SCHEMA_VERSION } from "../../constants";
import type { PlanArtifact, PlanningParsedInput } from "../../contracts";

export function skeletonWithDiscover(): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Notes multi-phase plan",
    assumptions: [],
    openQuestions: [],
    contextReviewed: [],
    constraints: [],
    dimensions: {
      scope: "multi_file",
      risk: "low",
      clarity: "clear",
      complexity: "moderate",
      changeImpact: ["code"],
    },
    phases: [
      {
        id: "phase-discover",
        name: "Discover",
        purpose: "Inspect before changing",
        dependencies: [],
        successCriteria: [],
        steps: [
          {
            id: "step-locate",
            intent: "Inspect current behavior",
            actionSummary: "Read App.jsx",
            targetRefs: ["src/App.jsx"],
            expectedOutcome: "Targets known",
            riskLevel: "low",
          },
        ],
      },
      {
        id: "phase-change",
        name: "Change",
        purpose: "Apply changes",
        dependencies: ["phase-discover"],
        successCriteria: [],
        steps: [
          {
            id: "step-change-surface-1",
            intent: "Edit CONTRIBUTING.md CONTRIBUTING.md",
            actionSummary: "discovery_root_peek",
            targetRefs: ["CONTRIBUTING.md"],
            expectedOutcome: "edited",
            riskLevel: "low",
          },
          {
            id: "step-change-surface-2",
            intent: "Edit App.jsx",
            actionSummary: "situation_pack_focus",
            targetRefs: ["src/App.jsx"],
            expectedOutcome: "edited",
            riskLevel: "low",
          },
        ],
      },
      {
        id: "phase-verify",
        name: "Verify",
        purpose: "Prove it",
        dependencies: ["phase-change"],
        successCriteria: [],
        steps: [
          {
            id: "step-verify-1",
            intent: "Run tests",
            actionSummary: "pnpm test",
            targetRefs: ["package.json"],
            expectedOutcome: "tests pass",
            riskLevel: "low",
          },
        ],
      },
    ],
    risks: [],
    alternatives: [],
    verification: { checks: [], manualQa: [], commands: [] },
    approvalRequired: false,
    processHintsApplied: [],
  };
}

export function baseInput(): PlanningParsedInput {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    query: "Plan notes UI in src/App.jsx with Vitest",
    mode: "plan",
    route: "plan",
    planningDepth: "visible",
    evidence: {
      primaryIntent: "feature",
      secondaryIntents: ["test"],
      interactionIntent: "plan",
      scope: "multi_file",
      complexity: "moderate",
      risk: "low",
      clarity: "clear",
      targets: [{ kind: "file", value: "src/App.jsx", explicit: true }],
      constraints: [],
      requestedOutcomes: ["notes plan"],
      recommendsPlanning: true,
      recommendsVerification: true,
      changeImpact: ["code"],
      taskSize: "medium",
    },
    discoveryBrief: {
      schemaVersion: PLANNING_SCHEMA_VERSION,
      objective: "Notes plan",
      filesRead: [
        { path: "src/App.jsx", reason: "discovery_tool_read" },
        { path: "CONTRIBUTING.md", reason: "discovery_root_peek" },
      ],
      targets: [
        {
          kind: "file",
          value: "src/App.jsx",
          reason: "focus_path",
          explicit: true,
        },
      ],
      proposedChangeSurfaces: [
        {
          path: "src/App.jsx",
          actionHint: "Edit",
          riskLevel: "low",
          evidence: "discovery_tool_read",
        },
        {
          path: "CONTRIBUTING.md",
          actionHint: "Edit",
          riskLevel: "low",
          evidence: "discovery_root_peek",
        },
      ],
      discoveredConstraints: [],
      verificationHints: [],
      openQuestions: [],
      confidence: "high",
    },
  };
}
