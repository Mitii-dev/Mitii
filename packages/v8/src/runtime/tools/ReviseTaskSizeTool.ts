import type { ModelToolDefinition } from "../../modules/model-gateway";

/**
 * Runtime-owned size proposal. The model may ask; the runtime decides.
 * Never reaches tool-runtime and needs no grant entry.
 */
export const REVISE_TASK_SIZE_TOOL_NAME = "revise_task_size" as const;

export function isReviseTaskSizeToolName(toolId: string): boolean {
  return toolId === REVISE_TASK_SIZE_TOOL_NAME;
}

export const REVISE_TASK_SIZE_TOOL_DEFINITION: ModelToolDefinition = {
  name: REVISE_TASK_SIZE_TOOL_NAME,
  description:
    "Propose raising the current task size when the work is bigger than the sealed path. " +
    "Only an upsize to medium or large is accepted, and only with evidence paths already read this run. " +
    "The runtime stores the request and promotes later; this call does not change the grant.",
  inputSchema: {
    type: "object",
    properties: {
      newSize: { type: "string", enum: ["medium", "large"] },
      reason: { type: "string" },
      evidencePaths: {
        type: "array",
        items: { type: "string" },
      },
    },
    required: ["newSize", "reason"],
  },
};
