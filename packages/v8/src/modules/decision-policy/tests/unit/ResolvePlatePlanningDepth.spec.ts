import { describe, expect, it } from "vitest";

import { resolvePlatePlanningDepth } from "../../helpers/ResolvePlatePlanningDepth";

describe("resolvePlatePlanningDepth (D8)", () => {
  it("maps long hint to visible", () => {
    const result = resolvePlatePlanningDepth({ planningHint: "long" });
    expect(result.planningDepth).toBe("visible");
    expect(result.reasonCodes).toContain("planning_hint_to_visible");
  });

  it("maps large taskBand to visible even when hint is medium", () => {
    const result = resolvePlatePlanningDepth({
      planningHint: "medium",
      taskBand: "large",
      difficulty: "moderate",
      scope: "package",
    });
    expect(result.planningDepth).toBe("visible");
    expect(result.reasonCodes).toContain("plate_task_band_large_visible");
  });

  it("keeps medium hint without large/arch as internal (no seal)", () => {
    const result = resolvePlatePlanningDepth({
      planningHint: "medium",
      taskBand: "medium",
      difficulty: "moderate",
      scope: "multi_file",
    });
    expect(result.planningDepth).toBe("internal");
  });

  it("keeps small / none as none", () => {
    const result = resolvePlatePlanningDepth({
      planningHint: "none",
      taskBand: "small",
      difficulty: "simple",
      scope: "single_location",
    });
    expect(result.planningDepth).toBe("none");
  });

  it("treats migrate intent as visible-class", () => {
    const result = resolvePlatePlanningDepth({
      planningHint: "short",
      taskBand: "medium",
      primaryTaskIntent: "migrate",
      scope: "multi_file",
    });
    expect(result.planningDepth).toBe("visible");
  });

  it("does not promote on high risk alone", () => {
    const result = resolvePlatePlanningDepth({
      planningHint: "short",
      taskBand: "small",
      difficulty: "simple",
      scope: "single_location",
      risk: "high",
    });
    expect(result.planningDepth).toBe("internal");
  });
});
