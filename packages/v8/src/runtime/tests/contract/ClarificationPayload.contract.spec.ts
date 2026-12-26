import { describe, expect, it } from "vitest";

import { AGENT_ENGINE_SCHEMA_VERSION } from "../../contracts/host/constants";
import { agentRunResultSchema } from "../../contracts/host/output/AgentRunResult";
import { runtimeRunResultSchema } from "../../contracts/output/RuntimeRunResult";

const card = {
  clarificationPrompt: "What should I fix?",
  clarifyOrigin: "early_decide",
  clarificationContext: ["The ask does not name a file."],
  clarificationOptions: [
    {
      id: "outcome:investigate",
      label: "Investigate first",
      recommended: true,
      reason: "No target is named.",
    },
    { id: "outcome:act", label: "Make a targeted change" },
  ],
};

describe("clarification payload contract", () => {
  it("accepts a runtime result with context and one recommended option", () => {
    const parsed = runtimeRunResultSchema.parse({
      schemaVersion: 1,
      runId: "clarify-contract",
      status: "suspended",
      gateKind: "clarification_required",
      ...card,
    });
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.clarificationOptions?.[0]?.recommended).toBe(true);
    expect(
      parsed.clarificationOptions?.filter((option) => option.recommended),
    ).toHaveLength(1);
  });

  it("accepts a host suspension with the same card fields", () => {
    const parsed = agentRunResultSchema.parse({
      schemaVersion: AGENT_ENGINE_SCHEMA_VERSION,
      runId: "clarify-host",
      requestId: "req-clarify-host",
      status: "suspended",
      reasonCodes: ["clarification_suspended"],
      warnings: [],
      usage: { modelCalls: 0, toolCalls: 0, loopIterations: 0 },
      durationMs: 0,
      suspension: {
        kind: "clarification_required",
        rationale: "Need a target",
        ...card,
      },
    });
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.suspension?.clarificationOptions?.[0]?.recommended).toBe(true);
  });
});
