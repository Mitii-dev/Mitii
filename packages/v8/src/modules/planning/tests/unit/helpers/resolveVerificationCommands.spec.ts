import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION } from "../../../constants";
import type { DiscoveredPlanStep, PlanningParsedInput } from "../../../contracts";
import { resolveVerificationCommands } from "../../../helpers/resolveVerificationCommands";

function input(hints: string[]): PlanningParsedInput {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    query: "Add a smoke profile",
    mode: "plan",
    route: "plan",
    planningDepth: "visible",
    explorationDepth: "auto",
    evidence: {
      primaryIntent: "feature",
      secondaryIntents: [],
      scope: "package",
      complexity: "moderate",
      risk: "low",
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
      objective: "Add a smoke profile",
      filesRead: [],
      targets: [],
      proposedChangeSurfaces: [],
      discoveredConstraints: [],
      verificationHints: hints.map((command) => ({
        kind: "test" as const,
        command,
        reason: "declared",
      })),
      openQuestions: [],
      confidence: "medium",
    },
  } as PlanningParsedInput;
}

const verifyStep = (actionSummary: string): DiscoveredPlanStep =>
  ({
    phaseHint: "verify",
    intent: "Run the smoke suite",
    actionSummary,
    targetRefs: ["package.json"],
    expectedOutcome: "Smoke passes",
  }) as DiscoveredPlanStep;

describe("resolveVerificationCommands", () => {
  it("does not treat a longer script name as naming a shorter hint", () => {
    const commands = resolveVerificationCommands({
      draftCommands: ["pnpm test:smoke"],
      steps: [verifyStep("Run `pnpm test:smoke`")],
      input: input(["pnpm test"]),
      inventedPackages: [],
    });
    expect(commands).toContain("pnpm test:smoke");
    expect(commands).not.toContain("pnpm test");
  });

  it("adds a hint a Verify step names whole, including before arguments", () => {
    const commands = resolveVerificationCommands({
      draftCommands: ["pnpm test:smoke"],
      steps: [verifyStep("Run `pnpm lint` then `pnpm test:smoke`"), verifyStep("pnpm typecheck --pretty")],
      input: input(["pnpm lint", "pnpm typecheck"]),
      inventedPackages: [],
    });
    expect(commands).toEqual(
      expect.arrayContaining(["pnpm test:smoke", "pnpm lint", "pnpm typecheck"]),
    );
  });
});
