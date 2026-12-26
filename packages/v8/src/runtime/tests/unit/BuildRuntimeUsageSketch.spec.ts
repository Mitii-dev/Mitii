import { describe, expect, it } from "vitest";

import { buildRuntimeUsageSketch } from "../../helpers/usage/BuildRuntimeUsageSketch";

describe("buildRuntimeUsageSketch", () => {
  it("merges planning LLM tokens into the run usage sketch", () => {
    const sketch = buildRuntimeUsageSketch(
      {
        modelCallCount: 0,
        journal: [],
        reasonCodes: [],
        usageTotals: {},
      } as never,
      {
        ran: true,
        discovery: { ran: true, modelTurns: 3, toolCalls: 5 },
        reasonCodes: [],
      },
      {
        modelCalls: 4,
        usage: { inputTokens: 1200, outputTokens: 300 },
      },
    );

    expect(sketch.usage.modelCalls).toBe(4);
    expect(sketch.usage.toolCalls).toBe(5);
    expect(sketch.usage.inputTokens).toBe(1200);
    expect(sketch.usage.outputTokens).toBe(300);
  });

  it("copies the durable command excerpt onto the finish journal", () => {
    const sketch = buildRuntimeUsageSketch({
      modelCallCount: 1,
      journal: [
        {
          invocationId: "inv-1",
          toolId: "run_command",
          status: "succeeded",
        },
      ],
      reasonCodes: [],
      usageTotals: {},
      toolSummaries: [
        {
          invocationId: "inv-1",
          outputPreview: JSON.stringify({
            exitCode: 0,
            argv: ["npm", "run", "doctor"],
            hint: "> app@1.0.0 doctor",
          }),
          outputExcerpt: "> app@1.0.0 doctor\n{ \"checks\": [] }",
          exitCode: 0,
        },
      ],
    } as never);
    expect(sketch.toolInvocations[0]?.outputExcerpt).toContain("checks");
    expect(sketch.toolInvocations[0]?.outputPreview).toContain("doctor");
  });
});
