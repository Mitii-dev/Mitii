import type { ModelToolDefinition } from "../../../modules/model-gateway";
import {
  collectObservedFacts,
  inspectPackageScripts,
  listObservedTests,
  type DiscoveryObservation,
} from "../../../modules/planning";

export const PLANNING_DISCOVERY_HELPER_TOOLS = [
  "summarize_observed_facts",
  "inspect_package_scripts",
  "list_observed_tests",
  "continue_file_read",
] as const;

export function planningDiscoveryHelperDefinitions(): ModelToolDefinition[] {
  return PLANNING_DISCOVERY_HELPER_TOOLS.map((name) => ({
    name,
    description: helperDescription(name),
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  }));
}

export function isPlanningDiscoveryHelper(name: string): boolean {
  return (PLANNING_DISCOVERY_HELPER_TOOLS as readonly string[]).includes(name);
}

/**
 * Run a local planning helper against evidence already captured.
 */
export function runPlanningDiscoveryHelper(
  name: string,
  observation: DiscoveryObservation,
): string {
  const filesRead = observation.filesRead ?? [];
  if (name === "inspect_package_scripts") {
    return JSON.stringify({ scripts: inspectPackageScripts(filesRead) });
  }
  if (name === "list_observed_tests") {
    return JSON.stringify({
      tests: listObservedTests({
        filesRead,
        listings: observation.listings,
        searchHits: observation.searchHits,
      }),
    });
  }
  return JSON.stringify({
    facts: collectObservedFacts({
      filesRead,
      listings: observation.listings,
    }),
  });
}

function helperDescription(name: string): string {
  if (name === "inspect_package_scripts") {
    return "List package scripts already read during discovery.";
  }
  if (name === "list_observed_tests") {
    return "List test files already read or listed during discovery.";
  }
  if (name === "continue_file_read") {
    return "Continue reading files whose earlier window was truncated.";
  }
  return "Summarize commands, flags, fields, scripts, and tests from files already read.";
}
