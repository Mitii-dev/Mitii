import type { RegisteredTool } from "../../internal/ToolRegistry";
import {
  defineTool,
  runCommandInputSchema,
  runCommandOutputSchema,
} from "../../internal/ToolCatalog";
import { DEFAULT_COMMAND_TIMEOUT_MS } from "../../defaults";
import { COMMAND_LIFETIME_NOTE } from "./commandLifetimeNote";
import { COMMAND_STDIN_MODEL_PROPERTY } from "./commandStdinProperty";
import { executeRunCommand } from "../ExecuteRunCommand";

/**
 * Mutating argv command. Decision Policy grants this only on agent execute
 * paths that need process verification; Tool Runtime still enforces write
 * authority, approval, argv-only prefixes, and workspace cwd.
 */
export const runCommandTool: RegisteredTool = {
  definition: defineTool({
    name: "run_command",
    effects: ["process_execute", "workspace_write"],
    backend: "local",
    status: "available",
    timeoutMs: DEFAULT_COMMAND_TIMEOUT_MS,
    description:
      "Run an authorized mutating command as argv (no shell). Requires write grant, approval when configured, and matching commandRules prefixes. Default git prefixes are read-only (git status/diff/log/show/blame/ls-files). For DCO / Signed-off-by history rewrite use git_signoff_range — do not attempt git commit/rebase/stash via this tool. " + COMMAND_LIFETIME_NOTE,
    inputSchema: runCommandInputSchema,
    outputSchema: runCommandOutputSchema,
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
        stdin: COMMAND_STDIN_MODEL_PROPERTY,
      },
      required: ["argv"],
    },
    executeSupported: true,
  }),
  async execute(ctx) {
    const result = await executeRunCommand({
      arguments: ctx.arguments,
      grant: ctx.grant,
      workspaceRoot: ctx.workspaceRoot,
      process: ctx.ports.process,
      timeoutMs: ctx.timeoutMs,
      maxOutputBytes: ctx.maxOutputBytes,
      signal: ctx.signal,
      onOutput: ctx.onOutput,
      softBlockMutatingCommands: ctx.softBlockMutatingCommands,
    });
    return {
      ...result,
      argv: Array.isArray((ctx.arguments as { argv?: unknown }).argv)
        ? (ctx.arguments as { argv: string[] }).argv
        : undefined,
    };
  },
};
