import { describe, expect, it } from "vitest";

import { filterPackFocusForObjective } from "../../FilterPackFocusForObjective";

describe("filterPackFocusForObjective", () => {
  it("drops unrelated situation_pack focus when the ask does not mention them", () => {
    const result = filterPackFocusForObjective({
      objective:
        "Plan a notes feature with create/list/edit for markdown files under notes/",
      focusPaths: [
        "docs/CHECKS.md",
        "packages/suite.js",
        "apps/web/src/react-core.ts",
        "notes/README.md",
      ],
    });
    expect(result.focusPaths).toEqual(["notes/README.md"]);
    expect(result.droppedStale).toBe(3);
    expect(result.reasonCodes).toContain("discovery_dropped_stale_pack_focus");
    expect(result.reasonCodes).toContain("discovery_kept_relevant_pack_focus");
  });

  it("keeps explicit path tokens from the objective", () => {
    const result = filterPackFocusForObjective({
      objective: "Refactor src/auth/Login.ts and keep SSO working",
      focusPaths: ["src/auth/Login.ts", "docs/CHECKS.md"],
    });
    expect(result.focusPaths).toEqual(["src/auth/Login.ts"]);
    expect(result.droppedStale).toBe(1);
  });

  it("clears all focus when nothing intersects the ask", () => {
    const result = filterPackFocusForObjective({
      objective: "Design a notes capture flow",
      focusPaths: ["docs/CHECKS.md", "packages/suite.js"],
    });
    expect(result.focusPaths).toEqual([]);
    expect(result.droppedStale).toBe(2);
  });
});
