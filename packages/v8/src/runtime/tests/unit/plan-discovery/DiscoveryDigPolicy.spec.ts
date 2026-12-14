import { describe, expect, it } from "vitest";

import {
  decideDiscoveryDigAction,
  isDiscoveryDigFloorMet,
  renderDiscoveryDigNudge,
  resolveDiscoveryDigFloor,
  resolveKeepDiggingSafetyLimits,
} from "../../../helpers/plan-discovery/DiscoveryDigPolicy";

const caps = {
  maxModelTurns: 18,
  maxFileReads: 36,
  maxToolCalls: 72,
  maxSearches: 48,
} as const;

describe("DiscoveryDigPolicy", () => {
  it("scales dig floor with task size", () => {
    expect(resolveDiscoveryDigFloor("small").minProductiveReads).toBe(2);
    expect(resolveDiscoveryDigFloor("medium").minProductiveReads).toBe(3);
    expect(resolveDiscoveryDigFloor("large").readyProgressPct).toBe(75);
    expect(resolveDiscoveryDigFloor("large").minSearches).toBe(2);
    expect(resolveDiscoveryDigFloor("large").idleNeedReadsDeferral).toBe(4);
  });

  it("treats soft floor as met only when reads and searches clear the bar", () => {
    const floor = resolveDiscoveryDigFloor("medium");
    expect(
      isDiscoveryDigFloorMet({ productiveReads: 3, searches: 0 }, floor),
    ).toBe(false);
    expect(
      isDiscoveryDigFloorMet({ productiveReads: 3, searches: 1 }, floor),
    ).toBe(true);
  });

  it("stops when LLM says ready with dig-source floor met", () => {
    const floor = resolveDiscoveryDigFloor("medium");
    const decision = decideDiscoveryDigAction({
      keepDigging: true,
      floorMet: false,
      evidence: { productiveReads: 3, searches: 1 },
      modelSaidStop: false,
      idleTurns: 0,
      floor,
      turnsUsed: 4,
      fileReads: 5,
      toolCalls: 8,
      searches: 1,
      llmProgress: { progressPct: 80, readyToDraft: true },
      ...caps,
    });
    expect(decision).toEqual({
      action: "stop",
      reasonCode: "discovery_dig_llm_ready",
    });
  });

  it("does not treat LLM ready as done when dig-source floor is thin", () => {
    const floor = resolveDiscoveryDigFloor("medium");
    const decision = decideDiscoveryDigAction({
      keepDigging: true,
      floorMet: false,
      evidence: { productiveReads: 1, searches: 1 },
      modelSaidStop: false,
      idleTurns: 0,
      floor,
      turnsUsed: 4,
      fileReads: 5,
      toolCalls: 8,
      searches: 1,
      llmProgress: { progressPct: 80, readyToDraft: true },
      ...caps,
    });
    expect(decision.action).toBe("continue");
  });

  it("keeps digging when LLM progress says incomplete", () => {
    const floor = resolveDiscoveryDigFloor("large");
    const decision = decideDiscoveryDigAction({
      keepDigging: true,
      floorMet: true,
      evidence: { productiveReads: 5, searches: 2 },
      modelSaidStop: true,
      idleTurns: 1,
      floor,
      turnsUsed: 6,
      fileReads: 8,
      toolCalls: 12,
      searches: 2,
      llmProgress: { progressPct: 55, readyToDraft: false },
      ...caps,
      maxModelTurns: 24,
      maxFileReads: 48,
    });
    expect(decision).toEqual({
      action: "continue",
      reasonCode: "discovery_dig_nudge_continue",
    });
  });

  it("defers stagnation when idle on list/tree without productive reads", () => {
    const floor = resolveDiscoveryDigFloor("large");
    const decision = decideDiscoveryDigAction({
      keepDigging: true,
      floorMet: false,
      evidence: { productiveReads: 0, searches: 0 },
      modelSaidStop: false,
      idleTurns: floor.maxIdleTurns,
      floor,
      turnsUsed: 6,
      fileReads: 0,
      toolCalls: 6,
      searches: 0,
      llmProgress: { progressPct: 20, readyToDraft: false },
      ...caps,
      maxModelTurns: 24,
      maxFileReads: 48,
    });
    expect(decision).toEqual({
      action: "continue",
      reasonCode: "discovery_dig_idle_need_reads",
    });
  });

  it("force-stops after idleNeedReadsDeferral when still no productive reads", () => {
    const floor = resolveDiscoveryDigFloor("large");
    const decision = decideDiscoveryDigAction({
      keepDigging: true,
      floorMet: false,
      evidence: { productiveReads: 1, searches: 0 },
      modelSaidStop: true,
      idleTurns: floor.maxIdleTurns + floor.idleNeedReadsDeferral,
      floor,
      turnsUsed: 10,
      fileReads: 2,
      toolCalls: 10,
      searches: 0,
      llmProgress: { progressPct: 20, readyToDraft: false },
      ...caps,
      maxModelTurns: 24,
      maxFileReads: 48,
    });
    expect(decision).toEqual({
      action: "stop",
      reasonCode: "discovery_dig_stagnation_stop",
    });
  });

  it("defers stagnation while LLM is incomplete even if some source was read", () => {
    const floor = resolveDiscoveryDigFloor("large");
    const decision = decideDiscoveryDigAction({
      keepDigging: true,
      floorMet: false,
      evidence: { productiveReads: 2, searches: 0 },
      modelSaidStop: true,
      idleTurns: floor.maxIdleTurns,
      floor,
      turnsUsed: 6,
      fileReads: 2,
      toolCalls: 6,
      searches: 0,
      llmProgress: { progressPct: 30, readyToDraft: false },
      ...caps,
      maxModelTurns: 24,
      maxFileReads: 48,
    });
    expect(decision).toEqual({
      action: "continue",
      reasonCode: "discovery_dig_idle_need_reads",
    });
  });

  it("force-stops at maxIdleTurns when LLM is ready and source floor is met", () => {
    const floor = resolveDiscoveryDigFloor("large");
    const decision = decideDiscoveryDigAction({
      keepDigging: true,
      floorMet: true,
      evidence: {
        productiveReads: floor.minProductiveReads,
        searches: floor.minSearches,
      },
      modelSaidStop: true,
      idleTurns: floor.maxIdleTurns,
      floor,
      turnsUsed: 6,
      fileReads: 8,
      toolCalls: 6,
      searches: 2,
      llmProgress: { progressPct: 80, readyToDraft: true },
      ...caps,
      maxModelTurns: 24,
      maxFileReads: 48,
    });
    // ready + floor → llm_ready wins before idle check
    expect(decision).toEqual({
      action: "stop",
      reasonCode: "discovery_dig_llm_ready",
    });
  });

  it("preferFileReads nudge asks for read_file not directory_tree", () => {
    const floor = resolveDiscoveryDigFloor("medium");
    const text = renderDiscoveryDigNudge(floor, ["loader ownership"], {
      preferFileReads: true,
    });
    expect(text).toContain("Prefer read_file");
    expect(text.toLowerCase()).toContain("directory_tree");
    expect(text).toContain("loader ownership");
  });

  it("safety turn ceiling still stops runaway keepDigging", () => {
    const floor = resolveDiscoveryDigFloor("medium");
    const soft = { maxModelTurns: 12, maxFileReads: 24, maxToolCalls: 48, maxSearches: 24 };
    const safety = resolveKeepDiggingSafetyLimits(soft);
    const decision = decideDiscoveryDigAction({
      keepDigging: true,
      floorMet: false,
      evidence: { productiveReads: 2, searches: 0 },
      modelSaidStop: false,
      idleTurns: 0,
      floor,
      turnsUsed: safety.maxModelTurns,
      fileReads: 10,
      toolCalls: 20,
      searches: 1,
      llmProgress: { progressPct: 40, readyToDraft: false },
      ...caps,
      ...safety,
    });
    expect(decision).toEqual({
      action: "stop",
      reasonCode: "discovery_model_loop_turn_cap",
    });
  });

  it("soft turn budget does not stop keepDigging before readiness", () => {
    const floor = resolveDiscoveryDigFloor("large");
    const soft = { maxModelTurns: 18, maxFileReads: 36, maxToolCalls: 72, maxSearches: 48 };
    const safety = resolveKeepDiggingSafetyLimits(soft);
    expect(safety.maxModelTurns).toBeGreaterThan(soft.maxModelTurns);

    const decision = decideDiscoveryDigAction({
      keepDigging: true,
      floorMet: false,
      evidence: { productiveReads: 3, searches: 1 },
      modelSaidStop: false,
      idleTurns: 0,
      floor,
      turnsUsed: soft.maxModelTurns,
      fileReads: 10,
      toolCalls: 20,
      searches: 1,
      llmProgress: { progressPct: 45, readyToDraft: false },
      ...caps,
      ...safety,
    });
    expect(decision.action).toBe("continue");
    expect(decision.reasonCode).not.toBe("discovery_model_loop_turn_cap");
  });
});
