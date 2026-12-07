import { describe, expect, it } from "vitest";

import {
  amplifyDiscoveryPassBudget,
  assertDiscoveryBudgetsMonotonic,
  resolveDiscoveryPassBudget,
  resolvePlanModeDiscoveryBudget,
} from "../../rules/discoveryPassBudgets";

describe("discoveryPassBudgets (window-budget owner)", () => {
  it("never shrinks headroom when the window band grows", () => {
    expect(() => assertDiscoveryBudgetsMonotonic()).not.toThrow();
    for (const size of ["small", "medium", "large"] as const) {
      const compact = resolveDiscoveryPassBudget(size, "compact");
      const standard = resolveDiscoveryPassBudget(size, "standard");
      const wide = resolveDiscoveryPassBudget(size, "wide");
      expect(standard.maxModelTurns).toBeGreaterThanOrEqual(compact.maxModelTurns);
      expect(wide.maxModelTurns).toBeGreaterThanOrEqual(standard.maxModelTurns);
      expect(standard.maxFileReads).toBeGreaterThanOrEqual(compact.maxFileReads);
      expect(wide.maxFileReads).toBeGreaterThanOrEqual(standard.maxFileReads);
    }
  });

  it("plan-mode discovery is 2× agent budget for the same taskSize/band", () => {
    for (const size of ["small", "medium", "large"] as const) {
      for (const band of ["compact", "standard", "wide"] as const) {
        const agent = resolveDiscoveryPassBudget(size, band);
        const plan = resolvePlanModeDiscoveryBudget(size, band);
        const doubled = amplifyDiscoveryPassBudget(agent, 2);
        expect(plan).toEqual(doubled);
        expect(plan.maxModelTurns).toBe(
          Math.min(24, Math.ceil(agent.maxModelTurns * 2)),
        );
        expect(plan.maxFileReads).toBe(
          Math.min(48, Math.ceil(agent.maxFileReads * 2)),
        );
        expect(plan.maxSearches).toBe(
          Math.min(48, Math.ceil(agent.maxSearches * 2)),
        );
        expect(plan.maxToolCalls).toBe(
          Math.min(72, Math.ceil(agent.maxToolCalls * 2)),
        );
      }
    }
  });
});
