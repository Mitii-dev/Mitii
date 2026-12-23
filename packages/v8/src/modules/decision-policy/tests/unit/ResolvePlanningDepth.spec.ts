import { describe, expect, it } from "vitest";

import { resolvePlanningDepth } from "../../helpers/ResolvePlanningDepth";
import { createUnderstanding } from "../fixtures/decisionCases";

describe("resolvePlanningDepth", () => {
  it("treats full-package feature implementation as visible when affordable", () => {
    const understanding = createUnderstanding({
      primaryTaskIntent: "feature",
      taskAnalysis: {
        scope: "package",
        complexity: "complex",
        risk: "low",
        recommendsPlanning: true,
        estimatedFilesAffected: { minimum: 8, maximum: 20 },
      },
    });

    const result = resolvePlanningDepth({
      mode: "agent",
      route: "execute",
      understanding,
      message: "Implement the entire mui-builder package like formik",
      windowPolicy: {
        planning: { visiblePlanAffordable: true, changeImpactAffordable: true },
      } as never,
    });

    expect(result.planningDepth).toBe("visible");
    expect(result.reasonCodes).toContain("large_implementation_visible_plan");
  });

  it("routes routine package feature work to a visible plan", () => {
    const understanding = createUnderstanding({
      primaryTaskIntent: "feature",
      taskAnalysis: {
        scope: "package",
        complexity: "moderate",
        risk: "low",
        taskSize: "medium",
        estimatedFilesAffected: { minimum: 2, maximum: 3 },
      },
    });

    const result = resolvePlanningDepth({
      mode: "agent",
      route: "execute",
      understanding,
      message: "Add a small helper to the package",
      windowPolicy: {
        planning: { visiblePlanAffordable: true, changeImpactAffordable: true },
      } as never,
    });

    expect(result.planningDepth).toBe("visible");
    expect(result.reasonCodes).toContain("officer_task_size_plan");
    expect(result.reasonCodes).not.toContain("large_implementation_visible_plan");
  });

  it("routes an unsized agent ask to internal planning", () => {
    const understanding = createUnderstanding({
      primaryTaskIntent: "bugfix",
      taskAnalysis: {
        scope: "unknown",
        complexity: "simple",
        risk: "low",
        taskSize: undefined,
      },
    });
    const result = resolvePlanningDepth({
      mode: "agent",
      route: "execute",
      understanding,
      message: "Fix the failing helper",
    });
    expect(result.planningDepth).toBe("internal");
  });

  it("treats project restructure as architecture-scale visible plan", () => {
    const understanding = createUnderstanding({
      primaryTaskIntent: "refactor",
      taskAnalysis: {
        scope: "single_location",
        complexity: "simple",
        risk: "low",
      },
    });

    const result = resolvePlanningDepth({
      mode: "agent",
      route: "execute",
      understanding,
      message:
        "Restructure this project and add a proper folder restructure as well",
      windowPolicy: {
        planning: { visiblePlanAffordable: true, changeImpactAffordable: true },
      } as never,
    });

    expect(result.planningDepth).toBe("visible");
    expect(result.reasonCodes).toContain("architecture_visible_plan");
  });

  it("upgrades long execute briefs to an internal plan", () => {
    const understanding = createUnderstanding({
      primaryTaskIntent: "bugfix",
      taskAnalysis: {
        scope: "single_location",
        complexity: "simple",
        risk: "low",
      },
    });
    const message = `Fix Desktop headless.\n\n${"x".repeat(1_300)}`;

    const result = resolvePlanningDepth({
      mode: "agent",
      route: "execute",
      understanding,
      message,
      windowPolicy: {
        contextWindowTokens: 64_000,
        planning: { visiblePlanAffordable: true, changeImpactAffordable: true },
      } as never,
    });

    expect(result.planningDepth).toBe("internal");
    expect(result.reasonCodes).toContain("long_prompt_internal_plan");
  });

  it("does not plan from length alone on repository_answer", () => {
    const understanding = createUnderstanding({
      primaryTaskIntent: "question",
      taskAnalysis: {
        scope: "repository",
        complexity: "simple",
        risk: "low",
      },
    });
    const message = `What is this?\n\n${"x".repeat(3_000)}`;

    const result = resolvePlanningDepth({
      mode: "agent",
      route: "answer",
      understanding,
      message,
      windowPolicy: {
        contextWindowTokens: 64_000,
        planning: { visiblePlanAffordable: true, changeImpactAffordable: true },
      } as never,
    });

    expect(result.planningDepth).toBe("none");
  });

  it("keeps small simple work off the plan route even with repository scope", () => {
    const understanding = createUnderstanding({
      primaryTaskIntent: "config",
      taskAnalysis: {
        scope: "repository",
        complexity: "trivial",
        taskSize: "small",
        planningHint: "none",
        risk: "low",
      },
    });

    const result = resolvePlanningDepth({
      mode: "agent",
      route: "execute",
      understanding,
      message: "clear staged files",
      windowPolicy: {
        planning: { visiblePlanAffordable: true, changeImpactAffordable: true },
      } as never,
    });

    expect(result.planningDepth).toBe("none");
    expect(result.reasonCodes).not.toContain("architecture_visible_plan");
  });

  it("routes Officer medium taskSize to a visible plan", () => {
    const understanding = createUnderstanding({
      primaryTaskIntent: "bugfix",
      taskAnalysis: {
        scope: "single_location",
        complexity: "simple",
        risk: "low",
        taskSize: "medium",
        planningHint: "short",
      },
    });

    const result = resolvePlanningDepth({
      mode: "agent",
      route: "execute",
      understanding,
      message: "Fix the failing tests",
      windowPolicy: {
        planning: { visiblePlanAffordable: true, changeImpactAffordable: true },
      } as never,
    });

    expect(result.planningDepth).toBe("visible");
    expect(result.reasonCodes).toContain("officer_task_size_plan");
  });

  it("does not let Officer medium bury a long execute brief (visible)", () => {
    const understanding = createUnderstanding({
      primaryTaskIntent: "test",
      taskAnalysis: {
        scope: "single_location",
        complexity: "simple",
        risk: "medium",
        taskSize: "medium",
        planningHint: "short",
      },
    });
    const message = `Harden the suite.\n\n${"x".repeat(2_600)}`;

    const result = resolvePlanningDepth({
      mode: "agent",
      route: "execute",
      understanding,
      message,
      windowPolicy: {
        contextWindowTokens: 64_000,
        planning: { visiblePlanAffordable: true, changeImpactAffordable: true },
      } as never,
    });

    expect(result.planningDepth).toBe("visible");
    expect(result.reasonCodes).toContain("long_prompt_visible_plan");
    expect(result.reasonCodes).not.toContain("multi_file_internal_plan");
  });

  it("forces visible for multi-outcome campaign asks", () => {
    const understanding = createUnderstanding({
      primaryTaskIntent: "test",
      taskAnalysis: {
        scope: "single_location",
        complexity: "moderate",
        risk: "medium",
        taskSize: "medium",
      },
    });
    const message = [
      "What I need done:",
      "",
      "- Finish the real cross-device story on desktop and tablet",
      "- Bring tablet smoke and regression coverage closer to desktop",
      "- Cover billing and payments regression cases",
      "- Keep layout floor setup tests green",
      "- Update the README for desktop tablet and cross runs",
      "",
      "Done means",
      "- Cross dine-in and takeaway complete",
      "- Tablet smoke plus regression cases exist",
      "- Billing history cases exist",
      "- README matches reality",
      "",
      `${"y".repeat(500)}`,
    ].join("\n");

    const result = resolvePlanningDepth({
      mode: "agent",
      route: "execute",
      understanding,
      message,
      windowPolicy: {
        contextWindowTokens: 64_000,
        planning: { visiblePlanAffordable: true, changeImpactAffordable: true },
      } as never,
    });

    expect(result.planningDepth).toBe("visible");
    expect(result.reasonCodes).toContain("multi_outcome_campaign_visible_plan");
  });

  it("honors Officer large taskSize as visible when affordable", () => {
    const understanding = createUnderstanding({
      primaryTaskIntent: "feature",
      taskAnalysis: {
        scope: "multi_file",
        complexity: "moderate",
        risk: "low",
        taskSize: "large",
        planningHint: "long",
      },
    });

    const result = resolvePlanningDepth({
      mode: "agent",
      route: "execute",
      understanding,
      message: "Implement the settings flow",
      windowPolicy: {
        planning: { visiblePlanAffordable: true, changeImpactAffordable: true },
      } as never,
    });

    expect(result.planningDepth).toBe("visible");
    expect(result.reasonCodes).toContain("officer_task_size_plan");
  });

  it("keeps small agent execute asks on the short brief path", () => {
    const understanding = createUnderstanding({
      primaryTaskIntent: "bugfix",
      taskAnalysis: {
        scope: "package",
        complexity: "trivial",
        risk: "low",
        clarity: "clear",
        taskSize: "small",
        planningHint: "none",
        targets: [
          { kind: "folder", value: "apps/desktop", explicit: true },
        ],
      },
    });

    const result = resolvePlanningDepth({
      mode: "agent",
      route: "execute",
      understanding,
      message:
        "upon clicking Index settings its should redirect properly to semantic tab",
      windowPolicy: {
        planning: { visiblePlanAffordable: true, changeImpactAffordable: true },
      } as never,
    });

    expect(result.planningDepth).toBe("none");
    expect(result.reasonCodes).not.toContain("broad_repair_visible_plan");
    expect(result.reasonCodes).not.toContain("change_impact_recommended");
  });
});
