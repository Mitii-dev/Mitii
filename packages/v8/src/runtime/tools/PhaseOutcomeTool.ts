import type { ModelToolDefinition } from "../../modules/model-gateway";

/**
 * Runtime-owned control tool. The turn loop intercepts it and validates the
 * claim against recorded evidence (`evaluatePhaseOutcome`); it never reaches
 * tool-runtime and needs no grant entry.
 */
export const PHASE_OUTCOME_TOOL_NAME = "record_phase_outcome" as const;

export function isPhaseOutcomeToolName(toolId: string): boolean {
  return toolId === PHASE_OUTCOME_TOOL_NAME;
}

export const PHASE_OUTCOME_TOOL_DEFINITION: ModelToolDefinition = {
  name: PHASE_OUTCOME_TOOL_NAME,
  description:
    "Report the outcome of the ACTIVE phase. The runtime checks it against recorded edits, reads, and command results and either advances the phase or tells you exactly what is missing. " +
    "Use outcome=complete when every declared write target is edited, or when a target needs no edit (list it in `unchanged` with a reason; you must have inspected it this phase). " +
    "For a verification phase, run the verification command first and pass the exact command line in `verifiedBy`. " +
    "Use outcome=blocked only for a real blocker you cannot resolve with the granted tools.",
  inputSchema: {
    type: "object",
    properties: {
      outcome: { type: "string", enum: ["complete", "blocked"] },
      summary: {
        type: "string",
        description: "One or two sentences: what changed or what blocks.",
      },
      unchanged: {
        type: "array",
        description:
          "Declared write targets that need no edit, each with the reason.",
        items: {
          type: "object",
          properties: {
            path: { type: "string" },
            reason: { type: "string" },
          },
          required: ["path", "reason"],
        },
      },
      verifiedBy: {
        type: "string",
        description:
          "Exact command line that was run and passed (verification phases).",
      },
      blocker: {
        type: "string",
        description: "Short stable label for a blocked outcome.",
      },
    },
    required: ["outcome", "summary"],
  },
};
