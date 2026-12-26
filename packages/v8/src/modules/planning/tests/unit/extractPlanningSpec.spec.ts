import { describe, expect, it } from "vitest";

import {
  extractPlanningSpec,
  resolvePlanningSpecDepth,
  sliceVisiblePlanningSpec,
} from "../../helpers/extractPlanningSpec";

const VISIBLE_SPEC = [
  "# Planning",
  "",
  "Discovery already ran.",
  "",
  "## Artifact",
  "- findings and rules",
  "",
  "## Small",
  "- one write set",
  "",
  "## Medium",
  "- ordered files",
  "",
  "## Large",
  "- named phases",
  "",
  "# Playbook",
  "- essay",
].join("\n");

describe("extractPlanningSpec", () => {
  it("keeps the Planning block and drops Playbook", () => {
    const spec = extractPlanningSpec(VISIBLE_SPEC);
    expect(spec).toContain("## Artifact");
    expect(spec).toContain("named phases");
    expect(spec).not.toContain("essay");
    expect(spec).not.toContain("Playbook");
  });

  it("slices Artifact plus the matching depth", () => {
    const spec = extractPlanningSpec(VISIBLE_SPEC)!;
    const small = sliceVisiblePlanningSpec(spec, "small");
    expect(small).toContain("## Artifact");
    expect(small).toContain("one write set");
    expect(small).not.toContain("ordered files");
    expect(small).not.toContain("named phases");
    const large = sliceVisiblePlanningSpec(spec, "large");
    expect(large).toContain("named phases");
    expect(large).not.toContain("one write set");
  });

  it("maps task size and wide missing size onto depth", () => {
    expect(resolvePlanningSpecDepth({ taskSize: "small" })).toBe("small");
    expect(resolvePlanningSpecDepth({ taskSize: "medium" })).toBe("medium");
    expect(resolvePlanningSpecDepth({ taskSize: "large" })).toBe("large");
    expect(resolvePlanningSpecDepth({})).toBe("medium");
    expect(
      resolvePlanningSpecDepth({ scope: "workspace", complexity: "simple" }),
    ).toBe("large");
  });
});
