import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

import { runtimeRoot, v8SrcRoot } from "./support/v8Sources";

/**
 * W6 / C2 — production plan drafting is owned by runtime steps 7–8.
 */
describe("W6 single plan drafter", () => {
  it("runtime plan pipeline owns discovery budget and the engine tree is gone", () => {
    expect(existsSync(join(v8SrcRoot, "engine"))).toBe(false);
    const source = readFileSync(
      join(runtimeRoot, "flow/steps/7-PlanPipeline.ts"),
      "utf8",
    );
    expect(source).toContain("resolveDiscoveryPassBudget");
    expect(source).not.toMatch(/runLiveEnrichmentPlanning\s*\(/);
  });
});
