import type { PlanClarifyDraft } from "../../../modules/planning";
import type { TaskDirectionAssessment } from "../../../modules/request-understanding";
import { buildClarificationPayloadFromAssessment } from "./BuildClarificationPayloadFromAssessment";
import { buildPlanClarifySuspension } from "./BuildPlanClarifySuspension";
import type { ClarificationPayload } from "./ClarificationTypes";
import { normalizeClarificationPayload } from "./NormalizeClarificationPayload";
import {
  filterUserFacingEvidenceGaps,
  type EvidenceGapReadiness,
} from "../gates/predicates/ShouldSuspendForEvidenceGap";

const GENERIC_HOLLOW_FINDING =
  /concrete files, symbols, and verify commands|which outcome is in scope this turn|how should I repair this plan/i;

/** Asks are quoted inside card text; long pasted asks stay readable. */
const QUOTED_ASK_MAX = 120;

function shortAsk(ask: string | undefined): string | undefined {
  const firstLine = ask
    ?.split("\n")
    .map((line) => line.replace(/^#+\s*/, "").trim())
    .find((line) => line.length > 0);
  if (!firstLine) return undefined;
  return firstLine.length > QUOTED_ASK_MAX
    ? `${firstLine.slice(0, QUOTED_ASK_MAX - 1)}…`
    : firstLine;
}

export function buildEarlyDecideClarificationPayload(
  assessment: TaskDirectionAssessment | undefined,
  fallbackQuestion?: string,
): ClarificationPayload {
  if (!assessment) {
    return normalizeClarificationPayload({
      clarificationPrompt: fallbackQuestion?.trim() || "What should I focus on?",
      clarificationOptions: [],
    });
  }
  return buildClarificationPayloadFromAssessment(assessment, fallbackQuestion);
}

export function buildScopeForkClarificationPayload(
  draft: PlanClarifyDraft | undefined,
): ClarificationPayload {
  if (!draft) {
    return normalizeClarificationPayload({
      clarificationPrompt: "Which scope should this plan cover?",
      clarificationContext: [
        "Discovery found more than one mutually exclusive scope.",
      ],
      clarificationOptions: [],
    });
  }
  const suspension = buildPlanClarifySuspension(draft);
  return normalizeClarificationPayload({
    clarificationPrompt: draft.findings[0] ?? suspension.clarificationPrompt,
    clarificationContext: draft.findings.slice(0, 2),
    clarificationOptions: suspension.clarificationOptions.map((option, index) => ({
      ...option,
      ...(index === 0
        ? {
            recommended: true,
            reason: option.description || "Narrowest grounded scope from discovery.",
          }
        : {}),
    })),
    clarificationSession: suspension.clarificationSession,
  });
}

export function collectHollowPlanObservedFiles(params: {
  filesRead?: ReadonlyArray<{ path?: string }>;
  surfaces?: ReadonlyArray<{ path?: string }>;
  contextReviewed?: ReadonlyArray<{ ref?: string }>;
}): string[] {
  const seen = new Set<string>();
  const files: string[] = [];
  for (const path of [
    ...(params.surfaces ?? []).map((item) => item.path),
    ...(params.filesRead ?? []).map((item) => item.path),
    ...(params.contextReviewed ?? []).map((item) => item.ref),
  ]) {
    const value = path?.trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    files.push(value);
  }
  return files.slice(0, 4);
}

export function buildHollowPlanClarificationPayload(params: {
  findings?: readonly string[];
  ask?: string;
  observedFiles?: readonly string[];
}): ClarificationPayload {
  const ask = shortAsk(params.ask);
  const observedFiles = (params.observedFiles ?? [])
    .map((path) => path.trim())
    .filter(Boolean)
    .slice(0, 3);
  const findings = (params.findings ?? [])
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !GENERIC_HOLLOW_FINDING.test(line))
    .slice(0, 2);
  const context = [
    ...(ask ? [`Ask: ${ask}`] : []),
    ...(observedFiles.length > 0
      ? [`Observed: ${observedFiles.join(", ")}`]
      : findings),
  ].slice(0, 2);

  if (observedFiles.length > 0) {
    const options = observedFiles.map((path, index) => ({
      id: `target:${path}`,
      label: path,
      description: `Plan the change in ${path}.`,
      ...(index === 0
        ? {
            recommended: true,
            reason: ask
              ? `This observed file can carry the ask: ${ask}`
              : "This file was already read during discovery.",
          }
        : {}),
    }));
    if (options.length === 1) {
      options.push({
        id: "outcome:research-ask",
        label: "Keep researching this ask",
        description: ask
          ? `Stay on "${ask}" and read the remaining observed files.`
          : "Stay on the current ask and read the remaining observed files.",
      });
    }
    return normalizeClarificationPayload({
      clarificationPrompt: ask
        ? `Which observed file should this plan change for "${ask}"?`
        : "Which observed file should this plan change?",
      clarificationContext:
        context.length > 0
          ? context
          : ["Discovery already read files that can ground this plan."],
      clarificationOptions: options,
    });
  }

  return normalizeClarificationPayload({
    clarificationPrompt: ask
      ? `How should I continue "${ask}" with the current evidence?`
      : "How should I continue with the current evidence?",
    clarificationContext:
      context.length > 0
        ? context
        : ["The current plan is missing a concrete change surface."],
    clarificationOptions: [
      {
        id: "outcome:research-ask",
        label: "Keep researching this ask",
        description: "Read the remaining surfaces before drafting Change steps.",
        recommended: true,
        reason: "A plan without observed files would guess the wrong surface.",
      },
      {
        id: "outcome:stop",
        label: "Stop for now",
        description: "Cancel this run and keep the workspace unchanged.",
      },
    ],
  });
}

export function buildEvidenceGapClarificationPayload(
  readiness?: EvidenceGapReadiness | null,
): ClarificationPayload {
  const gaps = filterUserFacingEvidenceGaps(readiness?.gaps ?? []).slice(0, 3);
  const options = gaps.map((gap, index) => ({
    id: `outcome:gap-${index + 1}`,
    label: gap.length > 72 ? `${gap.slice(0, 71)}…` : gap,
    description: gap,
    ...(index === 0
      ? {
          recommended: true,
          reason: "Smallest missing fact that unblocks planning.",
        }
      : {}),
  }));
  return normalizeClarificationPayload({
    clarificationPrompt:
      "Which missing fact should I use so planning can continue?",
    clarificationContext:
      gaps.length > 0
        ? ["Discovery stopped before a concrete plan could be drafted."]
        : ["Discovery could not finish with the current evidence."],
    clarificationOptions: options,
  });
}
