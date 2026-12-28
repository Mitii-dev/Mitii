import { describe, expect, it } from "vitest";

import { planningInputSchema } from "../../../modules/planning";
import type { SituationPack } from "../../contracts/orient/SituationPack";
import {
  buildPlanningInputFromRuntime,
  observedCommandOutputsFromSummaries,
} from "../../helpers/plan/BuildPlanningInputFromRuntime";

const base = {
  pack: {
    schemaVersion: 1,
    request: { text: "Fix the smoke tests" },
    scope: { focusPaths: [] },
    omissions: {},
    reasonCodes: [],
  } as unknown as SituationPack,
  assessment: {
    primaryTaskIntent: "bugfix",
    interactionIntent: "act",
    scope: "module",
    difficulty: "moderate",
    risk: "low",
    taskBand: "medium",
    clarityConfidence: 0.9,
    planningHint: "short",
  } as never,
  decision: { route: "execute", planningDepth: "internal" } as never,
  mode: "agent" as const,
};

describe("buildPlanningInputFromRuntime: observed command outputs", () => {
  it("passes recorded process output to planning inside the schema", () => {
    const input = buildPlanningInputFromRuntime({
      ...base,
      toolSummaries: [
        { summary: "read_file src/a.ts" },
        { summary: 'argv="npm run test"', outputExcerpt: "ℹ pass 4\nℹ fail 0", exitCode: 0 },
      ],
    });
    expect(planningInputSchema.parse(input).observedCommandOutputs).toEqual([
      { command: 'argv="npm run test"', output: "ℹ pass 4\nℹ fail 0", exitCode: 0 },
    ]);
  });

  it("omits the field when nothing ran", () => {
    expect(buildPlanningInputFromRuntime(base).observedCommandOutputs).toBeUndefined();
  });

  it("keeps the tail of long output and only the latest 16 runs", () => {
    const rows = [
      { summary: 'argv="npm test"', outputExcerpt: `${"x".repeat(5_000)}ℹ fail 0`, exitCode: 0 },
      ...Array.from({ length: 20 }, (_, index) => ({ summary: `c${index}`, outputExcerpt: `o${index}` })),
    ];
    const observed = observedCommandOutputsFromSummaries(rows);
    expect(observed).toHaveLength(16);
    expect(observed.at(-1)).toEqual({ command: "c19", output: "o19" });
    const long = observedCommandOutputsFromSummaries(rows.slice(0, 1));
    expect(long[0]!.output).toHaveLength(4_000);
    expect(long[0]!.output.endsWith("ℹ fail 0")).toBe(true);
    expect(observedCommandOutputsFromSummaries(undefined)).toEqual([]);
  });
});
