import type { ModelToolDefinition } from "../../../modules/model-gateway";

const PATH_PROP = { type: "string", minLength: 1 } as const;
const LINE_PROP = { type: "integer", minimum: 1 } as const;

const LOCATION_PROPS = {
  path: PATH_PROP,
  line: LINE_PROP,
  column: LINE_PROP,
  symbolName: { type: "string" },
} as const;

function locationTool(
  name: string,
  description: string,
  extra: Record<string, unknown> = {},
): ModelToolDefinition {
  return {
    name,
    description,
    inputSchema: {
      type: "object",
      properties: { ...LOCATION_PROPS, ...extra },
      required: ["path", "line"],
      additionalProperties: false,
    },
  };
}

/** Model schemas for navigation and other readonly precision tools. */
export const DISCOVERY_PRECISION_SCHEMAS: Record<string, ModelToolDefinition> = {
  goto_definition: locationTool(
    "goto_definition",
    "Resolve the definition of a symbol at a file path and 1-based line.",
  ),
  find_type_definition: locationTool(
    "find_type_definition",
    "Resolve the type definition of a symbol at a file path and 1-based line.",
  ),
  find_references: locationTool(
    "find_references",
    "Find references and callers for a symbol at a file path and 1-based line.",
    { includeDeclaration: { type: "boolean" } },
  ),
  hover_symbol: locationTool(
    "hover_symbol",
    "Get hover type or documentation for a symbol at a file path and 1-based line.",
  ),
  find_implementation: locationTool(
    "find_implementation",
    "Find implementations of a symbol at a file path and 1-based line.",
  ),
  call_hierarchy: locationTool(
    "call_hierarchy",
    "List callers or callees of a symbol at a file path and 1-based line.",
    { direction: { type: "string", enum: ["incoming", "outgoing"] } },
  ),
  document_symbol: {
    name: "document_symbol",
    description: "List symbols declared in one workspace-relative file.",
    inputSchema: {
      type: "object",
      properties: { path: PATH_PROP },
      required: ["path"],
      additionalProperties: false,
    },
  },
  workspace_symbol: {
    name: "workspace_symbol",
    description: "Search symbols across the workspace by name fragment.",
    inputSchema: {
      type: "object",
      properties: { query: { type: "string", minLength: 1 } },
      required: ["query"],
      additionalProperties: false,
    },
  },
  read_diagnostics: {
    name: "read_diagnostics",
    description:
      "Read workspace diagnostics for optional paths. `uncheckedPaths` lists requested files no analyzer covers: no diagnostics for them means unknown, not clean.",
    inputSchema: {
      type: "object",
      properties: {
        paths: { type: "array", items: PATH_PROP },
        path: PATH_PROP,
      },
      additionalProperties: false,
    },
  },
  analyze_change_impact: {
    name: "analyze_change_impact",
    description:
      "Estimate dependents or dependencies of a file or symbol from the repository graph.",
    inputSchema: {
      type: "object",
      properties: {
        path: PATH_PROP,
        line: LINE_PROP,
        column: LINE_PROP,
        symbolName: { type: "string" },
        direction: { type: "string", enum: ["dependents", "dependencies"] },
      },
      required: ["path"],
      additionalProperties: false,
    },
  },
  plan_check_change_impact: {
    name: "plan_check_change_impact",
    description:
      "Report blast radius for proposed file paths before any write happens.",
    inputSchema: {
      type: "object",
      properties: {
        proposedPaths: { type: "array", items: PATH_PROP, maxItems: 16 },
        direction: { type: "string", enum: ["dependents", "dependencies"] },
      },
      required: ["proposedPaths"],
      additionalProperties: false,
    },
  },
  read_package_scripts: {
    name: "read_package_scripts",
    description: "Read declared scripts from a package manifest.",
    inputSchema: {
      type: "object",
      properties: { path: PATH_PROP },
      additionalProperties: false,
    },
  },
  read_git_status: {
    name: "read_git_status",
    description: "Read Git status and an optional diff summary.",
    inputSchema: {
      type: "object",
      properties: {
        includeDiff: { type: "boolean" },
        paths: { type: "array", items: PATH_PROP },
      },
      additionalProperties: false,
    },
  },
  read_git_log: {
    name: "read_git_log",
    description: "Read recent git commits, optionally filtered by path.",
    inputSchema: {
      type: "object",
      properties: {
        maxCount: { type: "integer", minimum: 1, maximum: 100 },
        paths: { type: "array", items: PATH_PROP },
      },
      additionalProperties: false,
    },
  },
  read_git_show: {
    name: "read_git_show",
    description: "Show a git revision or a file at that revision.",
    inputSchema: {
      type: "object",
      properties: {
        revision: { type: "string", minLength: 1 },
        path: PATH_PROP,
      },
      required: ["revision"],
      additionalProperties: false,
    },
  },
  read_git_branches: {
    name: "read_git_branches",
    description: "List local git branches and the current branch.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  describe_tool: {
    name: "describe_tool",
    description: "Load the parameter schema for one granted tool by name.",
    inputSchema: {
      type: "object",
      properties: { name: { type: "string", minLength: 1 } },
      required: ["name"],
      additionalProperties: false,
    },
  },
  memory_graph_search: {
    name: "memory_graph_search",
    description: "Search the workspace knowledge graph by substring.",
    inputSchema: {
      type: "object",
      properties: { query: { type: "string", minLength: 1 } },
      required: ["query"],
      additionalProperties: false,
    },
  },
  memory_graph_open: {
    name: "memory_graph_open",
    description: "Open knowledge-graph entities by exact name.",
    inputSchema: {
      type: "object",
      properties: {
        names: { type: "array", items: { type: "string" }, maxItems: 16 },
      },
      required: ["names"],
      additionalProperties: false,
    },
  },
};
