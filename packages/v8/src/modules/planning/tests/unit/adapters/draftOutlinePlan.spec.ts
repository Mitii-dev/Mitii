import { describe, expect, it } from "vitest";

import { draftOutlinePlan } from "../../../adapters/llm/draftOutlinePlan";
import { baseInput, fakeLlm } from "../../planningHarness";

describe("draftOutlinePlan", () => {
  it("keeps named Change phases so fallback outlines do not collapse", async () => {
    const llm = fakeLlm([
      {
        content: JSON.stringify({
          objective: "Add config-driven run profiles",
          verificationCommands: ["npm test"],
          phases: [
            {
              name: "Change: Profile catalog and resolver",
              files: ["test/shared/config/runProfiles.ts"],
            },
            {
              name: "Change: Profile CLI and npm scripts",
              files: ["package.json"],
            },
            { name: "Verify", files: ["package.json"] },
          ],
        }),
        finishReason: "stop",
      },
    ]);

    const draft = await draftOutlinePlan({
      input: baseInput(),
      discoveryBrief: {
        schemaVersion: 1,
        objective: "Add config-driven run profiles",
        filesRead: [{ path: "package.json", reason: "scripts" }],
        targets: [],
        proposedChangeSurfaces: [],
        discoveredConstraints: [],
        verificationHints: [],
        openQuestions: [],
        confidence: "high",
      },
      llm,
    });

    expect(draft?.steps.map((step) => step.intent)).toEqual([
      "Outline — Phase 1 — Profile catalog and resolver",
      "Outline — Phase 2 — Profile CLI and npm scripts",
      "Outline — Verify",
    ]);
    expect(draft?.steps[0]?.actionSummary).toBe(
      "Apply outline work in test/shared/config/runProfiles.ts",
    );
  });

  it("carries the per-phase action into the step summary and outcome", async () => {
    const action = "Add a profile table with platform and area selectors";
    const llm = fakeLlm([
      {
        content: JSON.stringify({
          objective: "Add run profiles",
          verificationCommands: ["npm test"],
          phases: [
            { name: "Profile catalog", files: ["config/profiles.ts"], action },
            { name: "Verify", files: ["package.json"] },
          ],
        }),
        finishReason: "stop",
      },
    ]);
    const draft = await draftOutlinePlan({
      input: baseInput(),
      discoveryBrief: {
        schemaVersion: 1,
        objective: "Add run profiles",
        filesRead: [{ path: "package.json", reason: "scripts" }],
        targets: [],
        proposedChangeSurfaces: [],
        discoveredConstraints: [],
        verificationHints: [],
        openQuestions: [],
        confidence: "high",
      },
      llm,
    });
    expect(draft?.steps[0]?.actionSummary).toBe(`${action} (config/profiles.ts)`);
    expect(draft?.steps[0]?.expectedOutcome).toBe(action);
  });

  const brief = {
    schemaVersion: 1 as const,
    objective: "Add run profiles",
    filesRead: [{ path: "package.json", reason: "scripts" }],
    targets: [],
    proposedChangeSurfaces: [],
    discoveredConstraints: [],
    verificationHints: [],
    openQuestions: [],
    confidence: "high" as const,
  };
  const outlineJson = JSON.stringify({
    objective: "Add run profiles",
    verificationCommands: ["npm test"],
    phases: [
      { name: "Profile catalog", files: ["config/profiles.ts"] },
      { name: "Verify", files: ["package.json"] },
    ],
  });

  it("asks for reasoning off so the output budget goes to the JSON answer", async () => {
    const requests: Array<{ reasoning?: unknown }> = [];
    const inner = fakeLlm([{ content: outlineJson, finishReason: "stop" }]);
    const llm = {
      ...inner,
      async *complete(request: { reasoning?: unknown }) {
        requests.push(request);
        yield* inner.complete(request as never);
      },
    };
    await draftOutlinePlan({ input: baseInput(), discoveryBrief: brief, llm: llm as never });
    expect(requests[0]?.reasoning).toEqual({
      enabled: false,
      effort: "none",
      includeInResponse: false,
    });
  });

  it("regression: never parses a plan out of reasoning text, and retries once", async () => {
    const llm = fakeLlm([
      { content: "", reasoning: outlineJson, finishReason: "stop" },
      { content: outlineJson, finishReason: "stop" },
    ]);
    const draft = await draftOutlinePlan({ input: baseInput(), discoveryBrief: brief, llm });
    expect(draft?.steps.map((step) => step.intent)).toEqual([
      "Outline — Phase 1 — Profile catalog",
      "Outline — Verify",
    ]);
  });

  it("returns undefined when both attempts answer only in reasoning", async () => {
    const llm = fakeLlm([
      { content: "", reasoning: outlineJson, finishReason: "length" },
      { content: "", reasoning: outlineJson, finishReason: "stop" },
    ]);
    await expect(
      draftOutlinePlan({ input: baseInput(), discoveryBrief: brief, llm }),
    ).resolves.toBeUndefined();
  });
});
