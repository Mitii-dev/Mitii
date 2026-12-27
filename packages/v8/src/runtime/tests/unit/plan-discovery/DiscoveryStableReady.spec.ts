import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION } from "../../../../modules/planning";
import { resolvePlanModeDiscoveryBudget } from "../../../../modules/window-budget";
import { refineAssessmentAgainstEvidence } from "../../../helpers/plan-discovery/AssessDiscoveryProgress";
import { buildReadonlyDiscoveryGrant } from "../../../helpers/plan-discovery/BuildReadonlyDiscoveryGrant";
import {
  advanceStableReady,
  decideDiscoveryDigAction,
  resolveDiscoveryDigFloor,
  resolveDiscoveryStop,
} from "../../../helpers/plan-discovery/DiscoveryDigPolicy";
import { runDiscoveryModelLoop } from "../../../helpers/plan-discovery/RunDiscoveryModelLoop";

const readEvidence = {
  filesRead: [
    { path: "src/app.ts" },
    { path: "src/routes.ts" },
    { path: "src/store.ts" },
  ],
  searchHits: [{ path: "src/app.ts" }],
};

describe("refine a ready verdict against evidence", () => {
  it("lifts ready at 72 to the ready bar when evidence covers the gaps", () => {
    const refined = refineAssessmentAgainstEvidence(
      { progressPct: 72, readyToDraft: true, gaps: ["src/routes.ts"] },
      readEvidence,
    );
    expect(refined.gaps).toEqual([]);
    expect(refined.progressPct).toBe(75);
    expect(refined.readyToDraft).toBe(true);
  });

  it("keeps ready at 72 below the bar with two real unread gaps", () => {
    const refined = refineAssessmentAgainstEvidence(
      { progressPct: 72, readyToDraft: true, gaps: ["lib/billing.ts", "lib/tax.ts"] },
      readEvidence,
    );
    expect(refined.gaps).toHaveLength(2);
    expect(refined.progressPct).toBe(72);
    const floor = resolveDiscoveryDigFloor("medium");
    const decision = decideDiscoveryDigAction({
      ...digParams(floor),
      llmProgress: { progressPct: refined.progressPct, readyToDraft: true },
      stableReadyTurns: 1,
    });
    expect(decision.action).toBe("continue");
  });
});

function digParams(floor: ReturnType<typeof resolveDiscoveryDigFloor>) {
  return {
    keepDigging: true,
    floorMet: true,
    evidence: { productiveReads: 4, searches: 2 },
    modelSaidStop: false,
    idleTurns: 0,
    floor,
    turnsUsed: 4,
    maxModelTurns: 64,
    fileReads: 4,
    maxFileReads: 96,
    toolCalls: 6,
    maxToolCalls: 144,
    searches: 2,
    maxSearches: 96,
  };
}

describe("stable-ready stop", () => {
  const floor = resolveDiscoveryDigFloor("medium");
  const ready72 = { progressPct: 72, readyToDraft: true };

  it("stops with discovery_dig_verdict_stable after three identical ready verdicts", () => {
    expect(
      decideDiscoveryDigAction({ ...digParams(floor), llmProgress: ready72, stableReadyTurns: 3 }),
    ).toEqual({ action: "stop", reasonCode: "discovery_dig_verdict_stable" });
  });

  it("keeps digging with fewer stable turns or below the reads floor", () => {
    expect(
      decideDiscoveryDigAction({ ...digParams(floor), llmProgress: ready72, stableReadyTurns: 2 })
        .action,
    ).toBe("continue");
    expect(
      decideDiscoveryDigAction({
        ...digParams(floor),
        evidence: { productiveReads: 1, searches: 2 },
        llmProgress: ready72,
        stableReadyTurns: 5,
      }).reasonCode,
    ).not.toBe("discovery_dig_verdict_stable");
  });

  it("counts only identical ready verdicts", () => {
    let tracker = advanceStableReady({ turns: 0 }, { readyToDraft: true, gaps: ["B", "a"] });
    tracker = advanceStableReady(tracker, { readyToDraft: true, gaps: ["A", "b"] });
    expect(tracker.turns).toBe(2);
    expect(advanceStableReady(tracker, { readyToDraft: true, gaps: ["c"] }).turns).toBe(1);
    expect(advanceStableReady(tracker, { readyToDraft: false, gaps: ["a", "b"] }).turns).toBe(0);
  });
});

describe("resolveDiscoveryStop", () => {
  it("reports the last stop code and the model turns", () => {
    expect(
      resolveDiscoveryStop({
        reasonCodes: [
          "discovery_dig_continue",
          "discovery_dig_verdict_stable",
          "discovery_model_loop_finished",
          "discovery_quality_floor_met",
        ],
        modelTurns: 4,
      }),
    ).toEqual({ reasonCode: "discovery_dig_verdict_stable", modelTurns: 4 });
    expect(
      resolveDiscoveryStop({ reasonCodes: ["discovery_model_loop_turn_cap"], modelTurns: 64 }),
    ).toEqual({ reasonCode: "discovery_model_loop_turn_cap", modelTurns: 64 });
    expect(resolveDiscoveryStop({ reasonCodes: ["discovery_seed_only"] })).toBeUndefined();
  });
});

function endlessReader() {
  let turns = 0;
  return {
    get turns() {
      return turns;
    },
    llm: {
      capabilities: {},
      async *complete() {
        turns += 1;
        yield {
          type: "tool_call_delta" as const,
          toolCalls: [`src/a${turns}.ts`, `src/b${turns}.ts`].map((path, index) => ({
            index,
            id: `r_${turns}_${index}`,
            name: "read_file",
            arguments: JSON.stringify({ path }),
          })),
        };
        yield { type: "completed" as const, finishReason: "tool_calls" as const };
      },
    },
  };
}

function loopInput(llm: unknown, assessProgress: never) {
  return {
    objective: "Plan a change",
    observation: {
      schemaVersion: PLANNING_SCHEMA_VERSION,
      objective: "Plan a change",
      filesRead: [],
      searchHits: [],
      explicitTargets: [],
      constraints: [],
      verificationHints: [],
      notes: [],
    },
    budget: resolvePlanModeDiscoveryBudget("medium", "standard"),
    llm: llm as never,
    tools: {
      execute: async (input: { args: unknown }) => ({
        ok: true,
        output: `body:${JSON.stringify(input.args)}`,
      }),
    },
    grant: buildReadonlyDiscoveryGrant({ readPaths: ["."] }),
    toolCalls: 0,
    fileReads: 0,
    searches: 0,
    requireToolsFirst: true,
    keepDiggingUntilFloor: true,
    taskSize: "medium",
    assessProgress,
  };
}

describe("discovery loop with a scorer stuck at ready 72", () => {
  const ready72 = {
    progressPct: 72,
    readyToDraft: true,
    gaps: ["confirm the release wording"],
    reasonCodes: ["discovery_progress_assess_ok"],
  };

  it("stops on the stable verdict in about four turns, not at the turn cap", async () => {
    const reader = endlessReader();
    const result = await runDiscoveryModelLoop(
      loopInput(reader.llm, (async () => ready72) as never) as never,
    );
    expect(result.reasonCodes).toContain("discovery_dig_verdict_stable");
    expect(result.reasonCodes).not.toContain("discovery_model_loop_turn_cap");
    expect(result.modelTurns).toBeLessThanOrEqual(5);
    expect(resolveDiscoveryStop(result)?.reasonCode).toBe("discovery_dig_verdict_stable");
  });

  it("stops as ready once the lift applies to the refined verdict", async () => {
    const reader = endlessReader();
    const result = await runDiscoveryModelLoop(
      loopInput(
        reader.llm,
        (async (params: { filesRead: { path: string }[]; searchHits: { path: string }[] }) => ({
          ...refineAssessmentAgainstEvidence(ready72, params),
          reasonCodes: ready72.reasonCodes,
        })) as never,
      ) as never,
    );
    expect(result.reasonCodes).toContain("discovery_dig_llm_ready");
    expect(result.modelTurns).toBeLessThanOrEqual(3);
  });
});
