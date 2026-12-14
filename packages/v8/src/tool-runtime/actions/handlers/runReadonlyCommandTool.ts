import type { RegisteredTool } from "../../internal/ToolRegistry";
import { DEFAULT_COMMAND_TIMEOUT_MS } from "../../defaults";
import { COMMAND_LIFETIME_NOTE } from "./commandLifetimeNote";
import {
  defineTool,
  runReadonlyCommandInputSchema,
  runReadonlyCommandOutputSchema,
} from "../../internal/ToolCatalog";
import { executeRunReadonlyCommand } from "../ExecuteRunReadonlyCommand";

export const runReadonlyCommandTool: RegisteredTool = {
  definition: defineTool({
    name: "run_readonly_command",
    effects: ["process_execute", "workspace_read"],
    timeoutMs: DEFAULT_COMMAND_TIMEOUT_MS,
    description:
      "Run an authorized read-only command as argv (no shell). Grant prefixes typically include package managers (npm/pnpm/yarn/bun), common toolchains (pytest, cargo, go, …), and git read commands. Prefer package-manager scripts (e.g. pnpm run build) to reproduce build/typecheck/lint/test failures before editing. " + COMMAND_LIFETIME_NOTE,
    inputSchema: runReadonlyCommandInputSchema,
    outputSchema: runReadonlyCommandOutputSchema,
    modelInputSchema: {
      type: "object",
      properties: {
        argv: {
          type: "array",
          items: { type: "string" },
          minItems: 1,
        },
        timeoutSec: {
          type: "integer",
          minimum: 1,
          description:
            "Stop the command after this many seconds. Use a short window to observe a long-running program briefly.",
        },
      },
      required: ["argv"],
    },
    executeSupported: true,
  }),
  async execute(ctx) {
    const result = await executeRunReadonlyCommand({
      arguments: ctx.arguments,
      grant: ctx.grant,
      workspaceRoot: ctx.workspaceRoot,
      process: ctx.ports.process,
      timeoutMs: ctx.timeoutMs,
      maxOutputBytes: ctx.maxOutputBytes,
      signal: ctx.signal,
      onOutput: ctx.onOutput,
    });
    return {
      ...result,
      argv: Array.isArray((ctx.arguments as { argv?: unknown }).argv)
        ? (ctx.arguments as { argv: string[] }).argv
        : undefined,
    };
  },
};
