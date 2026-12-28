import type { RegisteredTool } from "../../internal/ToolRegistry";
import {
  defineTool,
  readDiagnosticsInputSchema,
  readDiagnosticsOutputSchema,
} from "../../internal/ToolCatalog";
import { executeReadDiagnostics } from "../ExecuteReadDiagnostics";

export const readDiagnosticsTool: RegisteredTool = {
  definition: defineTool({
    name: "read_diagnostics",
    effects: ["workspace_read"],
    description:
      "Read workspace diagnostics for optional paths. `uncheckedPaths` lists requested files no analyzer covers: no diagnostics for them means unknown, not clean.",
    inputSchema: readDiagnosticsInputSchema,
    outputSchema: readDiagnosticsOutputSchema,
    modelInputSchema: {
      type: "object",
      properties: {
        paths: {
          type: "array",
          items: { type: "string" },
          description:
            "Optional relative paths to filter diagnostics. Prefer this array form.",
        },
        path: {
          type: "string",
          description:
            "Optional single relative path (alias for paths: [path]).",
        },
      },
    },
    executeSupported: true,
  }),
  execute(ctx) {
    return executeReadDiagnostics({
      arguments: ctx.arguments,
      grant: ctx.grant,
      workspaceRoot: ctx.workspaceRoot,
      fileSystem: ctx.ports.fileSystem,
      diagnostics: ctx.ports.diagnostics,
      signal: ctx.signal,
    });
  },
};
