import { describe, expect, it } from "vitest";

import { assessDirectionWithLlm } from "../../helpers/direction/AssessDirectionWithLlm";

describe("assessDirectionWithLlm", () => {
  it("falls back to deterministic without complete hook", async () => {
    const ballot = await assessDirectionWithLlm({
      schemaVersion: 1,
      userCommand: "fix it",
      mode: "agent",
    });
    expect(ballot.primaryTaskIntent).toBe("unclear");
    expect(ballot.reasonCodes).toContain("assess_direction_deterministic");
  });

  it("parses LLM JSON ballot", async () => {
    const ballot = await assessDirectionWithLlm(
      {
        schemaVersion: 1,
        userCommand: "implement auth middleware",
        mode: "agent",
      },
      async () =>
        JSON.stringify({
          schemaVersion: 1,
          primaryTaskIntent: "feature",
          interactionIntent: "act",
          difficulty: "moderate",
          taskBand: "medium",
          risk: "medium",
          scope: "multi_file",
          planningHint: "medium",
          clarityConfidence: "high",
          askUserSuggested: false,
          filesToRead: ["src/auth.ts"],
          reasonCodes: ["officer"],
        }),
    );
    expect(ballot.primaryTaskIntent).toBe("feature");
    expect(ballot.planningHint).toBe("medium");
    expect(ballot.taskBand).toBe("medium");
    expect(ballot.taskBandSource).toBe("officer");
    expect(ballot.reasonCodes).toContain("assess_direction_llm");
  });

  it("marks omitted LLM size as default rather than officer", async () => {
    const ballot = await assessDirectionWithLlm(
      {
        schemaVersion: 1,
        userCommand: "implement auth middleware",
        mode: "agent",
      },
      async () =>
        JSON.stringify({
          schemaVersion: 1,
          primaryTaskIntent: "feature",
          interactionIntent: "act",
          difficulty: "moderate",
          risk: "medium",
          scope: "multi_file",
          planningHint: "medium",
          clarityConfidence: "high",
          askUserSuggested: false,
          filesToRead: ["src/auth.ts"],
          reasonCodes: ["officer"],
        }),
    );
    expect(ballot.taskBandSource).toBe("default");
  });

  it("parses structured clarification options and injects the playbook", async () => {
    let system = "";
    const ballot = await assessDirectionWithLlm(
      {
        schemaVersion: 1,
        userCommand: "fix it",
        mode: "agent",
      },
      async (input) => {
        system = input.system;
        return JSON.stringify({
          schemaVersion: 1,
          primaryTaskIntent: "unclear",
          interactionIntent: "help",
          difficulty: "simple",
          risk: "low",
          scope: "unknown",
          planningHint: "none",
          clarityConfidence: "low",
          askUserSuggested: true,
          clarificationQuestions: [
            {
              question: "What should I fix?",
              context: ["The ask does not name a file or error."],
              slotKind: "target",
              blocking: true,
              options: [
                {
                  id: "target:investigate",
                  label: "Investigate first",
                  recommended: true,
                  reason: "No target is named.",
                },
                { id: "target:named", label: "I will name the file" },
              ],
            },
          ],
          filesToRead: [],
          reasonCodes: ["officer"],
        });
      },
      { clarificationSkill: "Ask only for blocking forks." },
    );
    expect(system).toContain("Ask only for blocking forks.");
    expect(ballot.clarificationQuestions[0]?.options[0]?.recommended).toBe(true);
    expect(ballot.clarificationQuestions[0]?.context).toHaveLength(1);
  });

  it("injects the decide-or-proceed playbook when no skill body is supplied", async () => {
    let system = "";
    await assessDirectionWithLlm(
      {
        schemaVersion: 1,
        userCommand: "implement auth middleware",
        mode: "agent",
      },
      async ({ system: nextSystem }) => {
        system = nextSystem;
        return JSON.stringify({
          schemaVersion: 1,
          primaryTaskIntent: "feature",
          interactionIntent: "act",
          difficulty: "moderate",
          taskBand: "medium",
          risk: "medium",
          scope: "multi_file",
          planningHint: "medium",
          clarityConfidence: "high",
          askUserSuggested: false,
          filesToRead: ["src/auth.ts"],
          reasonCodes: ["officer"],
        });
      },
    );
    expect(system).toContain("Decide from the ask and the files already observed");
  });

  it("falls back when LLM returns garbage", async () => {
    const ballot = await assessDirectionWithLlm(
      {
        schemaVersion: 1,
        userCommand: "refactor packages/demo",
        mode: "agent",
      },
      async () => "not-json",
    );
    expect(ballot.reasonCodes).toContain("assess_llm_fallback_deterministic");
    expect(ballot.primaryTaskIntent).toBe("refactor");
    expect(ballot.taskBandSource).toBe("default");
  });
});
