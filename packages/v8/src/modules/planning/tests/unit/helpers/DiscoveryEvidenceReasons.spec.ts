import { describe, expect, it } from "vitest";

import {
  isSurveyOnlyReadReason,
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
});
