import { describe, expect, it } from "vitest";

import { captureDiscoveryExcerpt, mergeDiscoveryFileRead } from "../../../../runtime/helpers/plan-discovery/captureDiscoveryExcerpt";
import { recordDiscoveryListing } from "../../../../runtime/helpers/plan-discovery/recordDiscoveryListing";
import { recordDiscoveryRead } from "../../../../runtime/helpers/plan-discovery/recordDiscoveryRead";
import {
  isPlanningDiscoveryHelper,
  planningDiscoveryHelperDefinitions,
  runPlanningDiscoveryHelper,
} from "../../../../runtime/helpers/plan-discovery/planningDiscoveryHelperTools";
import { discoveryToolDefinitions } from "../../../../runtime/helpers/plan-discovery/DiscoveryToolSchemas";
import { PLANNING_SCHEMA_VERSION } from "../../../../modules/planning";
import type { DiscoveryObservation } from "../../../../modules/planning";

describe("discovery excerpt capture", () => {
  it("keeps content, truncation, and the continuation cursor", () => {
    const captured = captureDiscoveryExcerpt(
      JSON.stringify({
        path: "src/cli.js",
        content: "case \"cases\": {}",
        truncated: true,
        eof: false,
        nextStartLine: 80,
      }),
    );
    expect(captured.path).toBe("src/cli.js");
    expect(captured.excerpt).toContain("cases");
    expect(captured.truncated).toBe(true);
    expect(captured.nextStartLine).toBe(80);

    const merged = mergeDiscoveryFileRead(
      [],
      captured,
      "discovery_model_loop_read",
    );
    expect(merged[0]?.excerpt).toContain("cases");
  });

  it("records listings and exposes planning helper tools", () => {
    const observation: DiscoveryObservation = {
      schemaVersion: PLANNING_SCHEMA_VERSION,
      objective: "Add JSON inventory",
      filesRead: [
        {
          path: "package.json",
          reason: "discovery_tool_read",
          excerpt: `{ "scripts": { "test": "vitest run" } }`,
        },
      ],
    };
    recordDiscoveryListing(
      observation,
      "src",
      JSON.stringify({ entries: [{ name: "cli.test.js" }, { name: "cli.js" }] }),
    );
    expect(observation.listings?.[0]?.entries).toContain("cli.test.js");
    recordDiscoveryRead(
      observation,
      { path: "src/cli.js", content: "case \"cases\": {}", eof: true },
      "src/cli.js",
      "discovery_tool_read",
    );
    expect(
      observation.filesRead?.some((file) => file.excerpt?.includes("cases")),
    ).toBe(true);
    expect(isPlanningDiscoveryHelper("inspect_package_scripts")).toBe(true);
    expect(planningDiscoveryHelperDefinitions().map((tool) => tool.name)).toEqual(
      [
        "summarize_observed_facts",
        "inspect_package_scripts",
        "list_observed_tests",
        "continue_file_read",
      ],
    );
    expect(
      JSON.parse(runPlanningDiscoveryHelper("inspect_package_scripts", observation))
        .scripts,
    ).toContain("test: vitest run");
    expect(discoveryToolDefinitions(["read_file"]).map((tool) => tool.name)).toContain(
      "summarize_observed_facts",
    );
  });
});
