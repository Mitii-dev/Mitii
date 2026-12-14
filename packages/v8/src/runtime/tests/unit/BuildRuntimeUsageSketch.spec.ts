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
});
