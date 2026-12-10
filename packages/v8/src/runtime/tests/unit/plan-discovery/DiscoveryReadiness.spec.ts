import { describe, expect, it } from "vitest";

import { resolveDiscoveryReadiness } from "../../../helpers/plan-discovery/DiscoveryReadiness";

describe("resolveDiscoveryReadiness", () => {
  it("marks ready when progress and dig-ready codes align", () => {
    const readiness = resolveDiscoveryReadiness({
      progressPct: 88,
      readyToDraft: true,
      gaps: [],
      reasonCodes: ["discovery_dig_llm_ready"],
    });
    expect(readiness.status).toBe("ready");
    expect(readiness.progressPct).toBe(88);
    expect(readiness.gaps).toEqual([]);
  });

  it("marks capped_incomplete with default gaps after a turn cap", () => {
    const readiness = resolveDiscoveryReadiness({
      progressPct: 55,
      readyToDraft: false,
      gaps: [],
      reasonCodes: ["discovery_model_loop_turn_cap"],
    });
    expect(readiness.status).toBe("capped_incomplete");
    expect(readiness.gaps.length).toBeGreaterThan(0);
  });

  it("keeps assessor gaps when capped", () => {
    const readiness = resolveDiscoveryReadiness({
      progressPct: 62,
      readyToDraft: false,
      gaps: ["cases/ layout not fully inventoried"],
      reasonCodes: ["discovery_progress_assess_after_cap"],
    });
    expect(readiness.status).toBe("capped_incomplete");
    expect(readiness.gaps).toContain("cases/ layout not fully inventoried");
  });

  it("marks stagnated from dig stagnation stop", () => {
    const readiness = resolveDiscoveryReadiness({
      progressPct: 40,
      readyToDraft: false,
      gaps: [],
      reasonCodes: ["discovery_dig_stagnation_stop"],
    });
    expect(readiness.status).toBe("stagnated");
    expect(readiness.gaps[0]).toMatch(/idle turns/i);
  });
});
