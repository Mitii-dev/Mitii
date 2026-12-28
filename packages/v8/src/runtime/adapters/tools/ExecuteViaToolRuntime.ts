import type { ToolRuntimePipeline } from "../../../tool-runtime";
import {
  TOOL_RUNTIME_SCHEMA_VERSION,
  ToolRuntimeError,
} from "../../../tool-runtime";
import type { RuntimeToolExecutorPort } from "../../ports/RuntimeToolExecutorPort";
import { checkToolAgainstGrant } from "../../tools/CheckToolAgainstGrant";
import { classifyToolEffect } from "../../tools/ClassifyToolEffect";
import { needsMutationApproval } from "../../tools/NeedsMutationApproval";
import { grantSurfaceToToolGrant } from "./GrantSurfaceToToolGrant";

/**
 * Adapt engine ToolRuntimePipeline → RuntimeToolExecutorPort (P8 cutover).
 * Pre-checks grant via runtime/tools, then delegates execute.
 */
export function executeViaToolRuntime(params: {
  pipeline: ToolRuntimePipeline;
  workspaceRoot: string;
}): RuntimeToolExecutorPort {
  const { pipeline, workspaceRoot } = params;
  return {
    async execute(input) {
      const effect = classifyToolEffect(input.toolId);
      const check = checkToolAgainstGrant({
        toolId: input.toolId,
        grant: input.grant,
        effect,
      });
      if (!check.ok) {
        return { ok: false, reasonCode: check.reason ?? "tool_not_allowed" };
      }
      if (
        needsMutationApproval({
          effect,
          grant: input.grant,
          toolId: input.toolId,
        })
      ) {
        return { ok: false, reasonCode: "approval_required" };
      }

      // Turn-loop hub is the approval authority — do not double-gate in
      // ToolRuntime when the hub already cleared this call.
      const grant = {
        ...grantSurfaceToToolGrant(input.grant),
        approvalMode: "never" as const,
      };
      let result: Awaited<ReturnType<ToolRuntimePipeline["execute"]>>;
      try {
        result = await pipeline.execute(
          {
            schemaVersion: TOOL_RUNTIME_SCHEMA_VERSION,
            callId: input.invocationId,
            toolName: input.toolId,
            arguments: input.args ?? {},
            grant,
            workspaceRoot,
          },
          {
            signal: input.signal,
            onOutput: input.onOutput,
            ...(input.maxContentChars !== undefined
              ? { maxContentChars: input.maxContentChars }
              : {}),
          },
        );
      } catch (error) {
        // A malformed invocation is one failed tool call, not a dead run.
        if (!(error instanceof ToolRuntimeError)) throw error;
        const cause =
          typeof error.details?.cause === "string" ? error.details.cause : "";
        return {
          ok: false,
          reasonCode: error.code,
          warnings: [`${error.message} ${cause}`.trim().slice(0, 600)],
        };
      }

      const ok = result.status === "succeeded";
      const warnings = (result.warnings ?? [])
        .filter((w) => w.trim().length > 0)
        .slice(0, 4)
        .map((w) => w.slice(0, 600));
      return {
        ok,
        output: result.output,
        reasonCode: result.reasonCode,
        ...(warnings.length > 0 ? { warnings } : {}),
      };
    },
  };
}
