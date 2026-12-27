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

  const officerBallot = {
    schemaVersion: 1,
    primaryTaskIntent: "bugfix",
    interactionIntent: "act",
    difficulty: "moderate",
    taskBand: "medium",
    risk: "medium",
    scope: "multi_file",
    planningHint: "short",
    clarityConfidence: "high",
    askUserSuggested: false,
    filesToRead: [],
    reasonCodes: [],
  };

  it("retries once with a stricter note before the deterministic fallback", async () => {
    const systems: string[] = [];
    const replies = ["I think this is a bugfix.", JSON.stringify(officerBallot)];
    const ballot = await assessDirectionWithLlm(
      {
        schemaVersion: 1,
        userCommand: "src/a.ts(1,1): error TS2304: Cannot find name 'x'.",
        mode: "agent",
        intentCues: { pastedErrorOrStack: true },
      },
      async ({ system }) => {
        systems.push(system);
        return replies.shift() ?? "";
      },
    );
    expect(systems).toHaveLength(2);
    expect(systems[1]).toContain("exactly one JSON object");
    expect(ballot.primaryTaskIntent).toBe("bugfix");
    expect(ballot.taskBandSource).toBe("officer");
    expect(ballot.reasonCodes).toEqual(
      expect.arrayContaining(["assess_direction_llm", "assess_llm_retry"]),
    );
    expect(ballot.reasonCodes).not.toContain("assess_llm_fallback_deterministic");
  });

  it("falls back only after the retry also fails", async () => {
    let calls = 0;
    const ballot = await assessDirectionWithLlm(
      {
        schemaVersion: 1,
        userCommand: "src/a.ts(1,1): error TS2304: Cannot find name 'x'.",
        mode: "agent",
        intentCues: { pastedErrorOrStack: true },
      },
      async () => {
        calls += 1;
        return "no json here";
      },
    );
    expect(calls).toBe(2);
    expect(ballot.reasonCodes).toContain("assess_llm_fallback_deterministic");
  });

  it("reads the ballot past think blocks and surrounding prose", async () => {
    let calls = 0;
    const ballot = await assessDirectionWithLlm(
      { schemaVersion: 1, userCommand: "fix the build errors", mode: "agent" },
      async () => {
        calls += 1;
        return [
          "<think>Options: {maybe} diagnose or fix.</think>",
          "Here is the ballot:",
          "```json",
          JSON.stringify(officerBallot),
          "```",
        ].join("\n");
      },
    );
    expect(calls).toBe(1);
    expect(ballot.primaryTaskIntent).toBe("bugfix");
    expect(ballot.reasonCodes).toContain("assess_direction_llm");
  });

  it("keeps an officer ballot that carries extra keys at any depth", async () => {
    let calls = 0;
    const ballot = await assessDirectionWithLlm(
      {
        schemaVersion: 1,
        userCommand: "src/a.ts(1,1): error TS2304: Cannot find name 'x'.",
        mode: "agent",
        intentCues: { pastedErrorOrStack: true },
      },
      async () => {
        calls += 1;
        return JSON.stringify({
          ...officerBallot,
          taskBand: "large",
          notes: "Pasted tsc output in agent mode asks for fixes.",
          filesToRead: [{ path: "src/a.ts", reason: "error site", why: "dup" }],
        });
      },
    );
    expect(calls).toBe(1);
    expect(ballot.primaryTaskIntent).toBe("bugfix");
    expect(ballot.interactionIntent).toBe("act");
    expect(ballot.taskBand).toBe("large");
    expect(ballot.taskBandSource).toBe("officer");
    expect(ballot.filesToRead).toEqual([{ path: "src/a.ts", reason: "error site" }]);
    expect(ballot).not.toHaveProperty("notes");
    expect(ballot.reasonCodes).toEqual(
      expect.arrayContaining(["assess_direction_llm", "assess_ballot_unknown_keys_dropped"]),
    );
    expect(ballot.reasonCodes).not.toContain("assess_llm_fallback_deterministic");
  });

  it("still retries when extra keys hide an invalid value", async () => {
    let calls = 0;
    const ballot = await assessDirectionWithLlm(
      { schemaVersion: 1, userCommand: "fix the build errors", mode: "agent" },
      async () => {
        calls += 1;
        return JSON.stringify({ ...officerBallot, risk: "extreme", notes: "x" });
      },
    );
    expect(calls).toBe(2);
    expect(ballot.reasonCodes).toContain("assess_llm_fallback_deterministic");
  });
});
