import type { DiscoveredPlanDraft, DiscoveryBrief } from "../contracts";
import { extractDeclaredCommands } from "./extractDeclaredCommands";
import { extractRecordFields } from "./extractRecordFields";
import { bindIdentityValues } from "./bindIdentityValues";
import { checkCitedPaths } from "./checkCitedPaths";
import { cleanVerificationCommands } from "./cleanVerificationCommands";

const DEFERRED =
  /\b(?:to be confirmed|appear to|figure out later|decide later|may need manual verification|if the (?:cli|code|file) uses)\b/i;

const COMMON_FLAGS = new Set([
  "--filter",
  "--dir",
  "--help",
  "--version",
  "--watch",
]);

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

  const observedFlags = new Set(
    excerpts.flatMap((file) => extractDeclaredCommands(file.excerpt ?? "").flags),
  );
  if (observedFlags.size > 0 && hasInventedFlag(blob, observedFlags)) {
    reasonCodes.push("draft_invented_flag");
  }

  const commands = draft.verificationCommands ?? [];
  if (
    commands.length > 0 &&
    cleanVerificationCommands(commands).length < commands.filter((item) => item.trim()).length
  ) {
    const proseOnly = commands.some((command) =>
      /\b(?:passes|writes|reports|exits)\b/i.test(command),
    );
    if (proseOnly) reasonCodes.push("draft_verification_prose");
  }

  const identities = bindIdentityValues(excerpts);
  const observedIds = identities
    .filter((item) => item.field === "id")
    .map((item) => item.value);
  if (
    draft.outputShape &&
    observedIds.length > 0 &&
    !observedIds.some((value) => draft.outputShape?.includes(value))
  ) {
    reasonCodes.push("draft_identity_ungrounded");
  }

  const observedPaths = [
    ...excerpts.map((file) => file.path),
    ...(brief?.listings ?? []).flatMap((listing) =>
      listing.entries.map((entry) => `${listing.path}/${entry}`),
    ),
  ];
  if (checkCitedPaths(blob, observedPaths).length > 0) {
    reasonCodes.push("draft_cited_path_unobserved");
  }

  return { ok: reasonCodes.length === 0, reasonCodes };
}

function hasInventedFlag(blob: string, observed: ReadonlySet<string>): boolean {
  const flags = blob.match(/--[A-Za-z][\w-]*/g) ?? [];
  return flags.some((flag) => !observed.has(flag) && !COMMON_FLAGS.has(flag));
}

function draftBlob(draft: DiscoveredPlanDraft): string {
  return [
    draft.objective ?? "",
    ...(draft.findings ?? []),
    draft.proposedStructure ?? "",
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
