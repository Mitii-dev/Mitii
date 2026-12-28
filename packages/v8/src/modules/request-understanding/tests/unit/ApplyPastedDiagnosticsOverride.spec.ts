import { describe, expect, it } from "vitest";

import { assessDirectionWithLlm } from "../../helpers/direction/AssessDirectionWithLlm";
import { parseBallotJson } from "../../helpers/direction/ParseBallotJson";
import { PASTED_DIAGNOSTICS_ACT_REASON } from "../../rules/PastedDiagnosticsPolicy";

const PASTE = [
  "src/a.ts(1,1): error TS2304: Cannot find name 'x'.",
  "src/b.ts(3,7): error TS2322: Type 'string' is not assignable to type 'number'.",
].join("\n");

const ballot = (overrides: Record<string, unknown>) =>
  JSON.stringify({
    schemaVersion: 1,
    primaryTaskIntent: "diagnose",
    interactionIntent: "question",
    difficulty: "moderate",
    risk: "low",
    scope: "multi_file",
    planningHint: "none",
    clarityConfidence: "medium",
    askUserSuggested: false,
    filesToRead: [],
    reasonCodes: ["officer"],
    ...overrides,
  });

const assess = (userCommand: string, reply: string, mode: "ask" | "agent" = "agent") =>
  assessDirectionWithLlm(
    { schemaVersion: 1, userCommand, mode, intentCues: { pastedErrorOrStack: true } },
    async () => reply,
  );

describe("pasted diagnostics override after the ballot", () => {
  it("moves a diagnose vote on a bare paste to bugfix/act and keeps the officer size", async () => {
    const result = await assess(PASTE, ballot({ taskBand: "large" }));
    expect(result.primaryTaskIntent).toBe("bugfix");
    expect(result.interactionIntent).toBe("act");
    expect(result.taskBand).toBe("large");
    expect(result.taskBandSource).toBe("officer");
    expect(result.reasonCodes).toEqual(
      expect.arrayContaining(["assess_direction_llm", PASTED_DIAGNOSTICS_ACT_REASON]),
    );
  });

  it("drops a clarification pause on a bare paste", async () => {
    const result = await assess(
      PASTE,
      ballot({
        primaryTaskIntent: "unclear",
        interactionIntent: "help",
        askUserSuggested: true,
        clarificationQuestions: [{ question: "Fix or explain?", options: [] }],
      }),
    );
    expect(result.primaryTaskIntent).toBe("bugfix");
    expect(result.askUserSuggested).toBe(false);
    expect(result.clarificationQuestions).toEqual([]);
  });

  it("keeps other act readings and act ballots unchanged", async () => {
    const refactor = await assess(
      PASTE,
      ballot({ primaryTaskIntent: "refactor", interactionIntent: "act" }),
    );
    expect(refactor.primaryTaskIntent).toBe("refactor");
    expect(refactor.reasonCodes).not.toContain(PASTED_DIAGNOSTICS_ACT_REASON);
  });

  it("leaves why-questions and Ask mode as the officer voted", async () => {
    const why = await assess(`why does this fail?\n${PASTE}`, ballot({}));
    expect(why.primaryTaskIntent).toBe("diagnose");
    const askMode = await assess(PASTE, ballot({}), "ask");
    expect(askMode.primaryTaskIntent).toBe("diagnose");
    expect(askMode.reasonCodes).not.toContain(PASTED_DIAGNOSTICS_ACT_REASON);
  });

  it("applies to the deterministic fallback when the ballot is unreadable", async () => {
    const result = await assess(PASTE, "not json");
    expect(result.primaryTaskIntent).toBe("bugfix");
    expect(result.reasonCodes).toEqual(
      expect.arrayContaining(["assess_llm_fallback_deterministic", PASTED_DIAGNOSTICS_ACT_REASON]),
    );
  });
});

describe("parseBallotJson with thinking text", () => {
  const target = { primaryTaskIntent: "bugfix", interactionIntent: "act" };

  it("reads the ballot after untagged thinking prose with stray quotes and braces", () => {
    const reply = [
      'The user pasted 20 errors like "Cannot find name and an object {ok: true',
      "so they want fixes. Final answer:",
      JSON.stringify(target),
    ].join("\n");
    expect(parseBallotJson(reply)).toEqual(target);
  });

  it("drops text before a bare closing think tag", () => {
    const reply = `thinking about "x" {draft\n</think>\n${JSON.stringify(target)}`;
    expect(parseBallotJson(reply)).toEqual(target);
  });

  it("prefers the last fenced ballot over an earlier fenced example", () => {
    const reply = [
      "Example shape:",
      "```json",
      JSON.stringify({ primaryTaskIntent: "diagnose" }),
      "```",
      "Ballot:",
      "```json",
      JSON.stringify(target),
      "```",
    ].join("\n");
    expect(parseBallotJson(reply)).toEqual(target);
  });

  it("still throws when there is no object", () => {
    expect(() => parseBallotJson("no json here")).toThrow("no_json_object");
  });
});
