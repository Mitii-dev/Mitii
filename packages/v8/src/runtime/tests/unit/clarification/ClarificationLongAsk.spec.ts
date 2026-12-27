import { describe, expect, it } from "vitest";

import { runtimeRunResultSchema } from "../../../contracts/output/RuntimeRunResult";
import {
  CLARIFICATION_CONTEXT_LINE_MAX,
  CLARIFICATION_PROMPT_MAX,
} from "../../../contracts/output/ClarificationLimits";
import {
  buildHollowPlanClarificationPayload,
  normalizeClarificationPayload,
} from "../../../helpers/clarification";

const { clarificationContext, clarificationPrompt } = runtimeRunResultSchema.shape;

const LONG_ASK = [
  "# Install specific dependency versions",
  "",
  "Our release tooling must match the versions certified by QA. ".repeat(10),
].join("\n");

describe("clarification cards with long asks", () => {
  it("keeps a 600-character ask within the result schema", () => {
    const ask = `${LONG_ASK} ${"x".repeat(600)}`;
    const payload = buildHollowPlanClarificationPayload({ ask, findings: [] });
    for (const line of payload.clarificationContext ?? []) {
      expect(line.length).toBeLessThanOrEqual(CLARIFICATION_CONTEXT_LINE_MAX);
    }
    expect(() => clarificationContext.parse(payload.clarificationContext)).not.toThrow();
    expect(() => clarificationPrompt.parse(payload.clarificationPrompt)).not.toThrow();
  });

  it("quotes only the first line of the ask, shortened", () => {
    const payload = buildHollowPlanClarificationPayload({
      ask: LONG_ASK,
      observedFiles: ["package.json"],
    });
    expect(payload.clarificationContext?.[0]).toBe(
      "Ask: Install specific dependency versions",
    );
    expect(payload.clarificationPrompt).not.toContain("release tooling");
    const recommended = payload.clarificationOptions.find((option) => option.recommended);
    expect(recommended?.reason?.length ?? 0).toBeLessThan(200);
  });

  it("clamps a 2,500-character prompt and long context lines from any origin", () => {
    const payload = normalizeClarificationPayload({
      clarificationPrompt: "y".repeat(2_500),
      clarificationContext: ["z".repeat(900), "short"],
      clarificationOptions: [],
    });
    expect(payload.clarificationPrompt.length).toBe(CLARIFICATION_PROMPT_MAX);
    expect(payload.clarificationPrompt.endsWith("…")).toBe(true);
    expect(payload.clarificationContext?.[0]?.length).toBe(
      CLARIFICATION_CONTEXT_LINE_MAX,
    );
    expect(payload.clarificationContext?.[1]).toBe("short");
    expect(() => clarificationPrompt.parse(payload.clarificationPrompt)).not.toThrow();
    expect(() => clarificationContext.parse(payload.clarificationContext)).not.toThrow();
  });
});
