import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION } from "../../../../modules/planning";
import type { DiscoveryObservation } from "../../../../modules/planning";
import { discoveryToolDefinitions } from "../../../helpers/plan-discovery/DiscoveryToolSchemas";
import { recordDiscoverySearchHits } from "../../../helpers/plan-discovery/recordDiscoverySearchHits";
import { recordDiscoveryPrecisionResult } from "../../../helpers/plan-discovery/recordDiscoveryPrecisionResult";
import { navigateDiscoverySymbols } from "../../../helpers/plan-discovery/navigateDiscoverySymbols";
import { buildReadonlyDiscoveryGrant } from "../../../helpers/plan-discovery/BuildReadonlyDiscoveryGrant";

describe("discovery precision tools", () => {
  it("exposes navigation and precision schemas on the discovery grant", () => {
    const grant = buildReadonlyDiscoveryGrant({ taskSize: "medium" });
    const names = discoveryToolDefinitions(grant.allowedTools).map(
      (tool) => tool.name,
    );
    expect(names).toContain("document_symbol");
    expect(names).toContain("goto_definition");
    expect(names).toContain("find_references");
    expect(names).toContain("read_package_scripts");
    expect(names).toContain("analyze_change_impact");
    expect(names).toContain("read_git_status");
  });

  it("records glob match paths instead of the pattern", () => {
    const observation = emptyObservation();
    recordDiscoverySearchHits(
      observation,
      JSON.stringify({
        matches: [
          { path: "cases/js/tasks/frontend/react/forms/todo-form/task.yaml" },
          { path: "cases/js/tasks/backend/node/data/todo-store/task.yaml" },
        ],
      }),
      "cases/js/**/task.yaml",
      "discovery_model_search",
    );
    expect(observation.searchHits?.map((hit) => hit.path)).toEqual([
      "cases/js/tasks/frontend/react/forms/todo-form/task.yaml",
      "cases/js/tasks/backend/node/data/todo-store/task.yaml",
    ]);
  });

  it("attaches document symbols to the file that was inspected", () => {
    const observation = emptyObservation();
    observation.filesRead = [
      {
        path: "packages/runner/src/catalog.js",
        reason: "discovery_tool_read",
      },
    ];
    recordDiscoveryPrecisionResult(
      observation,
      "document_symbol",
      "packages/runner/src/catalog.js",
      JSON.stringify({ symbols: [{ name: "collectCatalog" }, { name: "i" }] }),
    );
    expect(observation.filesRead[0]?.symbols).toEqual(["collectCatalog"]);
  });

  it("navigates document symbols for source files already read", async () => {
    const observation = emptyObservation();
    observation.filesRead = [
      {
        path: "packages/runner/src/catalog.js",
        reason: "discovery_tool_read",
        excerpt: "export function collectCatalog() {}",
      },
    ];
    const result = await navigateDiscoverySymbols({
      observation,
      tools: {
        execute: async (call) => {
          if (call.toolId === "document_symbol") {
            return {
              ok: true,
              output: { symbols: [{ name: "collectCatalog" }] },
            };
          }
          return { ok: true, output: { affected: [{ path: "packages/runner/src/cli.js" }] } };
        },
      } as never,
      grant: buildReadonlyDiscoveryGrant({ taskSize: "small" }),
      toolCalls: 0,
      maxToolCalls: 8,
    });
    expect(result.toolCalls).toBeGreaterThan(0);
    expect(observation.filesRead[0]?.symbols).toContain("collectCatalog");
    expect(observation.searchHits?.some((hit) => hit.path.endsWith("cli.js"))).toBe(
      true,
    );
  });
});

function emptyObservation(): DiscoveryObservation {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Canonicalize layout",
    filesRead: [],
    searchHits: [],
  };
}
