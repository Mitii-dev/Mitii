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

  it("maps medium agent work to a visible plan", () => {
    const result = resolvePlatePlanningDepth({
      planningHint: "medium",
      taskBand: "medium",
      difficulty: "moderate",
      scope: "multi_file",
    });
    expect(result.planningDepth).toBe("visible");
    expect(result.reasonCodes).toContain("plate_task_band_medium_visible");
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

  it("keeps a small, trivial, no-hint ask small even with repository scope", () => {
    const result = resolvePlatePlanningDepth({
      planningHint: "none",
      taskBand: "small",
      difficulty: "trivial",
      scope: "repository",
      primaryTaskIntent: "config",
      message: "clear staged files",
    });
    expect(result.planningDepth).toBe("none");
  });

  it("still plans repository-wide work the officer did not call small", () => {
    for (const scope of ["repository", "workspace"] as const) {
      const result = resolvePlatePlanningDepth({
        planningHint: "short",
        taskBand: "small",
        difficulty: "simple",
        scope,
      });
      expect(result.planningDepth).toBe("visible");
      expect(result.reasonCodes).toContain("plate_scope_repo_visible");
    }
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

  it("sends an unknown task band to internal planning", () => {
    const result = resolvePlatePlanningDepth({
      planningHint: "none",
      difficulty: "simple",
      scope: "single_location",
    });
    expect(result.planningDepth).toBe("internal");
    expect(result.reasonCodes).toContain("plate_task_band_unknown_internal");
  });

  it("does not promote on high risk alone", () => {
    const result = resolvePlatePlanningDepth({
      planningHint: "none",
      taskBand: "small",
      difficulty: "simple",
      scope: "single_location",
      risk: "high",
    });
    expect(result.planningDepth).toBe("none");
  });

  it("sends a short-hint small ask to internal when size is not confident", () => {
    const result = resolvePlatePlanningDepth({
      planningHint: "short",
      taskBand: "small",
      difficulty: "simple",
      scope: "single_location",
    });
    expect(result.planningDepth).toBe("internal");
    expect(result.reasonCodes).toContain("plate_task_band_unconfident_internal");
  });
});
