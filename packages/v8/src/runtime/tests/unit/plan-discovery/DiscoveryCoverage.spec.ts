import { describe, expect, it } from "vitest";

import { discoveryCoverageIncomplete } from "../../../helpers/plan-discovery/DiscoveryCoverage";
import { formatDiscoveryProgressPreview } from "../../../helpers/plan-discovery/AssessDiscoveryProgress";

describe("discoveryCoverageIncomplete", () => {
  it("stays incomplete when package.json was seen and tests were not", () => {
    expect(
      discoveryCoverageIncomplete({
        filesRead: [
          { path: "package.json" },
          { path: "packages/runner/src/cli.js" },
        ],
      }),
    ).toBe(true);
  });

  it("treats a listed neighboring test as observed", () => {
    expect(
      discoveryCoverageIncomplete({
        filesRead: [{ path: "package.json" }],
        listings: [{ path: "src", entries: ["cli.js", "cli.test.js"] }],
      }),
    ).toBe(false);
  });

  it("is complete once a neighboring test path is observed", () => {
    expect(
      discoveryCoverageIncomplete({
        filesRead: [{ path: "package.json" }],
        searchHits: [{ path: "packages/runner/test/loader.test.js" }],
      }),
    ).toBe(false);
  });
});

describe("formatDiscoveryProgressPreview", () => {
  it("reports reading state without a percent", () => {
    const text = formatDiscoveryProgressPreview({
      progressPct: 40,
      readyToDraft: false,
      gaps: ["packages/runner/src/catalog.js"],
    });
    expect(text).toContain("still reading");
    expect(text).not.toContain("40%");
  });
});
