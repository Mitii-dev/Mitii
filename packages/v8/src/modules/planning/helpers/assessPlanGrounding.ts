import type { DiscoveredPlanDraft, DiscoveryBrief } from "../contracts";
import { extractDeclaredCommands } from "./extractDeclaredCommands";
import { extractRecordFields } from "./extractRecordFields";

const DEFERRED =
  /\b(?:to be confirmed|appear to|figure out later|decide later|may need manual verification|if the (?:cli|code|file) uses)\b/i;

export type PlanGroundingResult = {
  ok: boolean;
  reasonCodes: string[];
};

/**
 * Reject a draft that leaves observed contracts undecided.
 * Runs only when discovery captured excerpts.
 */
export function assessPlanGrounding(
  draft: DiscoveredPlanDraft,
  brief: DiscoveryBrief | undefined,
): PlanGroundingResult {
  const excerpts = (brief?.filesRead ?? []).filter((file) => file.excerpt?.trim());
  if (excerpts.length === 0) {
    return { ok: true, reasonCodes: [] };
  }

  const reasonCodes: string[] = [];
  const blob = draftBlob(draft);
  if (DEFERRED.test(blob)) {
    reasonCodes.push("draft_deferred_decision");
  }

  const declaredCommands = unique(
    excerpts.flatMap((file) => extractDeclaredCommands(file.excerpt ?? "").commands),
  );
  if (declaredCommands.length > 0 && missesDeclaredCommand(blob, declaredCommands)) {
    reasonCodes.push("draft_missing_declared_command");
  }

  const fields = unique(
    excerpts.flatMap((file) => extractRecordFields(file.excerpt ?? "")),
  );
  if (
    draft.outputShape &&
    fields.includes("id") &&
    !/\bid\b/.test(draft.outputShape)
  ) {
    reasonCodes.push("draft_output_shape_ungrounded");
  }

  return { ok: reasonCodes.length === 0, reasonCodes };
}

function draftBlob(draft: DiscoveredPlanDraft): string {
  return [
    draft.objective ?? "",
    ...(draft.findings ?? []),
    draft.outputShape ?? "",
    ...(draft.outOfScope ?? []),
    ...(draft.verificationCommands ?? []),
    ...draft.steps.flatMap((step) => [
      step.intent,
      step.actionSummary,
      step.expectedOutcome,
    ]),
  ].join("\n");
}

function missesDeclaredCommand(
  blob: string,
  commands: readonly string[],
): boolean {
  const invokesEntry = /\b(?:node|pnpm|npm|yarn|bun)\b/.test(blob);
  if (!invokesEntry) return false;
  return !commands.some((command) =>
    new RegExp(`(?:^|[\\s"'/\`])${escapeRegExp(command)}(?:$|[\\s"'\`])`).test(
      blob,
    ),
  );
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
