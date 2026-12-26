import { describe, expect, it } from "vitest";

import {
  constraintExcludesSurface,
  isSurveyOnlyReadReason,
  isUnnamedFollowOrFocusEvidence,
  mentionsEvidenceOnlyProvenance,
} from "../../../helpers/DiscoveryEvidenceReasons";

describe("discovery evidence reasons", () => {
  it("treats survey reads as non-edit evidence", () => {
    for (const reason of [
      "discovery_root_peek",
      "discovery_root_glob",
      "discovery_sample_read",
    ]) {
      expect(isSurveyOnlyReadReason(reason)).toBe(true);
    }
    expect(isSurveyOnlyReadReason("discovery_tool_read")).toBe(false);
    expect(isSurveyOnlyReadReason("Preferred seed path")).toBe(false);
  });

  it("recognizes provenance text on draft steps", () => {
    expect(
      mentionsEvidenceOnlyProvenance("Configure a.json\n\ndiscovery_sample_read"),
    ).toBe(true);
    expect(mentionsEvidenceOnlyProvenance("Add loopback.js")).toBe(false);
  });

  it("treats unnamed focus peeks as evidence unless the ask named the path", () => {
    expect(
      isUnnamedFollowOrFocusEvidence(
        "discovery_focus_peek",
        ["test/Desktop/pages/NavigationPage.ts"],
        "Put profile definitions in config",
      ),
    ).toBe(true);
    expect(
      isUnnamedFollowOrFocusEvidence(
        "discovery_import_follow",
        ["test/Desktop/pages/NavigationPage.ts"],
        "Fix NavigationPage.ts so the sidebar stays open",
      ),
    ).toBe(false);
  });

  it("drops page-object leftovers when the ask forbids rewriting that framework", () => {
    expect(
      constraintExcludesSurface(
        ["Do not rewrite the page-object framework"],
        "test/Desktop/pages/NavigationPage.ts",
      ),
    ).toBe(true);
    expect(
      constraintExcludesSurface(
        ["Do not rewrite the page-object framework"],
        "test/shared/config/testConfig.ts",
      ),
    ).toBe(false);
  });
});
