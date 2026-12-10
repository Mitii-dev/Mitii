/**
 * Minimal readonly tool schemas for the runtime discovery model loop.
 */

import type { ModelToolDefinition } from "../../../modules/model-gateway";
import { DISCOVERY_TOOLS } from "./BuildReadonlyDiscoveryGrant";
import { DISCOVERY_PRECISION_SCHEMAS } from "./DiscoveryPrecisionToolSchemas";
import { planningDiscoveryHelperDefinitions } from "./planningDiscoveryHelperTools";

const PATH_PROP = { type: "string", minLength: 1 } as const;

const SCHEMAS: Record<string, ModelToolDefinition> = {
  read_file: {
    name: "read_file",
    description: "Read a workspace file (readonly).",
    inputSchema: {
      type: "object",
      properties: {
        path: PATH_PROP,
        startLine: { type: "integer", minimum: 1 },
      },
      required: ["path"],
      additionalProperties: false,
    },
  },
  list_directory: {
    name: "list_directory",
    description: "List entries in a directory (readonly).",
    inputSchema: {
      type: "object",
      properties: { path: PATH_PROP },
      required: ["path"],
      additionalProperties: false,
    },
  },
  glob_files: {
    name: "glob_files",
    description: "Find files by glob pattern (readonly).",
    inputSchema: {
      type: "object",
      properties: {
        pattern: { type: "string", minLength: 1 },
        path: PATH_PROP,
      },
      required: ["pattern"],
      additionalProperties: false,
    },
  },
  search_files: {
    name: "search_files",
    description: "Search file contents (readonly).",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", minLength: 1 },
        path: PATH_PROP,
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  directory_tree: {
    name: "directory_tree",
    description: "Show a shallow directory tree (readonly).",
    inputSchema: {
      type: "object",
      properties: { path: PATH_PROP },
      required: ["path"],
      additionalProperties: false,
    },
  },
  file_metadata: {
    name: "file_metadata",
    description: "Read file metadata (readonly).",
    inputSchema: {
      type: "object",
      properties: { path: PATH_PROP },
      required: ["path"],
      additionalProperties: false,
    },
  },
  read_many_files: {
    name: "read_many_files",
    description: "Read several workspace files (readonly).",
    inputSchema: {
      type: "object",
      properties: {
        paths: { type: "array", items: PATH_PROP, maxItems: 8 },
      },
      required: ["paths"],
      additionalProperties: false,
    },
  },
  structural_search: {
    name: "structural_search",
    description: "Structural/code search (readonly).",
    inputSchema: {
      type: "object",
      properties: { query: { type: "string", minLength: 1 } },
      required: ["query"],
      additionalProperties: false,
    },
  },
  ...DISCOVERY_PRECISION_SCHEMAS,
  run_readonly_command: {
    name: "run_readonly_command",
    description:
      "Run a non-mutating verification command (test / typecheck / lint / build that only writes caches). Failing checks become verification hints — dig continues.",
    inputSchema: {
      type: "object",
      properties: { command: { type: "string", minLength: 1 } },
      required: ["command"],
      additionalProperties: false,
    },
  },
};

/** Tool defs limited to the discovery grant surface. */
export function discoveryToolDefinitions(
  allowedTools: readonly string[] = DISCOVERY_TOOLS,
): ModelToolDefinition[] {
  const out: ModelToolDefinition[] = [];
  for (const name of allowedTools) {
    const schema = SCHEMAS[name];
    if (schema) out.push(schema);
  }
  out.push(...planningDiscoveryHelperDefinitions());
  return out;
}
