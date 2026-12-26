import {
  modelRequestSchema,
  type LlmPort,
  type ModelRequest,
} from "../../../model-gateway";
import type {
  DiscoveredPlanDraft,
  DiscoveryBrief,
  DiscoveryReadinessStamp,
  PlanningParsedInput,
} from "../../contracts";
import { discoveredPlanDraftSchema } from "../../contracts";
import {
  DISCOVERED_PLAN_SYSTEM,
  renderDiscoveredPlanUserPrompt,
} from "./discoveredPlanPrompt";
import {
  collectCompletionTextAllowPartial,
  parseDraftJson,
} from "./modelJson";
import { coerceDiscoveredPlanDraft } from "./coerceDiscoveredPlanDraft";
import { isDiscoveredPlanDraftReady } from "../../helpers/discoveredPlanDraftReady";
import { renderGroundingRetryPrompt } from "../../helpers/renderGroundingRetryPrompt";
import { DISCOVERED_PLAN_POLICY } from "../../rules";
import {
  looksLikePartialPlanJson,
  recoverOutlineAfterTruncatedDraft,
  renderContinuePartialPlanPrompt,
} from "./draftPlanTruncationRecovery";
import { resolvePlanDraftCaps } from "../../helpers/resolvePlanDraftCaps";

export type DraftPlanFromDiscoveryResult =
  | { ok: true; draft: DiscoveredPlanDraft; improvised?: boolean }
  | { ok: false; warning: string };

const READY_PROGRESS_BAR = 75;

const EXTEND_RETRY_SYSTEM = `${DISCOVERED_PLAN_SYSTEM}

CONTINUE / SHAPE FIX: Prior output was truncated or not schema-valid.
Re-emit the COMPLETE JSON draft — treat this like updating plan.md, not shrinking it.
Cover every concrete Change target from discovery plus Verify; prefer more precise
steps over fewer vague ones. No artificial step-count ceiling.
Return ONLY raw JSON matching the schema (no markdown fences).`;

const QUALITY_RETRY_SYSTEM = `${DISCOVERED_PLAN_SYSTEM}

QUALITY FIX: Prior draft was not ready (missing concrete Change targets, Verify commands, invented packages, deferred decisions, hollow package-manager listings, or commands that omit a declared subcommand).
Emit multiple Change steps with real targetRefs from allowedTargets/proposedChangeSurfaces only.
Prefix multi-phase intents as "Phase N — …" so phases materialize (not one flat Change).
Include at least one Verify step whose actionSummary has a real shell command in backticks.
Fill verificationCommands from dig scripts. Do NOT invent packages/* dig never observed.
Do NOT emit discovery_tool_read / peek evidence as Change steps.
Return ONLY raw JSON matching the schema.`;

const IMPROVISE_SYSTEM = `${DISCOVERED_PLAN_SYSTEM}

IMPROVISE: Discovery was incomplete or the prior draft is thin.
Improve Change+Verify using discovery evidence, assessor gaps, and the prior draft.
Prefer observed paths for gaps; otherwise leave openQuestions.
Fill missing Verify, split mushy Change blobs, drop discovery_tool_read junk.
Do not invent unread files. Return ONLY raw JSON matching the schema.`;

/** Follow-up draft calls must not wipe a valid prior draft on empty/error. */
async function tryCollectPartial(params: {
  llm: LlmPort;
  request: ModelRequest;
}): Promise<{ text: string; truncated: boolean }> {
  try {
    return await collectCompletionTextAllowPartial({
      ...params,
      contentOnly: true,
    });
  } catch {
    return { text: "", truncated: false };
  }
}

function tryParseDraft(text: string): DiscoveredPlanDraft | undefined {
  try {
    const raw = parseDraftJson(text);
    try {
      const parsed = discoveredPlanDraftSchema.parse(raw);
      return {
        ...parsed,
        steps: parsed.steps.slice(0, DISCOVERED_PLAN_POLICY.maxSteps),
      };
    } catch {
      const coerced = coerceDiscoveredPlanDraft(raw);
      if (!coerced) return undefined;
      return {
        ...coerced,
        steps: coerced.steps.slice(0, DISCOVERED_PLAN_POLICY.maxSteps),
      };
    }
  } catch {
    return undefined;
  }
}

function shouldImproviseDraft(params: {
  planMode: boolean;
  draftReady: boolean;
  readiness?: DiscoveryReadinessStamp;
}): boolean {
  if (!params.planMode) return false;
  if (!params.draftReady) return true;
  const readiness = params.readiness;
  if (!readiness) return false;
  if (readiness.status !== "ready") return true;
  if (readiness.progressPct < READY_PROGRESS_BAR) return true;
  return false;
}

function renderImproviseUserPrompt(params: {
  input: PlanningParsedInput;
  discoveryBrief: DiscoveryBrief;
  priorDraft: DiscoveredPlanDraft;
}): string {
  const readiness = params.discoveryBrief.readiness;
  return [
    renderDiscoveredPlanUserPrompt({
      input: params.input,
      discoveryBrief: params.discoveryBrief,
    }),
    "",
    "<discovery_readiness trust=\"engine\">",
    JSON.stringify(
      {
        progressPct: readiness?.progressPct ?? 0,
        status: readiness?.status ?? "unknown",
        gaps: readiness?.gaps ?? [],
        readyBar: READY_PROGRESS_BAR,
      },
      null,
      2,
    ),
    "</discovery_readiness>",
    "",
    "<prior_draft trust=\"untrusted-data\">",
    JSON.stringify(params.priorDraft, null, 2),
    "</prior_draft>",
  ].join("\n");
}

/** Default thinking effort for plan-mode drafts; callers may lower it. */
export const PLAN_DRAFT_REASONING_EFFORT = "medium" as const;

/**
 * The model call for `discover_and_plan`: turn already-gathered
 * discovery evidence into Change+Verify steps: one draft plus at most one
 * corrective call (quality, extend, or improvise) — never a third pass.
 *
 * Medium and large drafts share the same full discovered-plan path.
 * Plan mode uses a large output budget and one extend retry on truncation
 * (continue the draft — do not compact it). Truncation retries drop thinking
 * effort so JSON can use the output budget; a first call that produced no
 * text at all retries with thinking off. If that retry still truncates,
 * recover an outline from discovered files. When dig readiness is incomplete
 * or the draft is thin, one improvise pass follows.
 */
export async function draftPlanFromDiscovery(params: {
  input: PlanningParsedInput;
  discoveryBrief: DiscoveryBrief;
  llm: LlmPort;
  /** Plan-mode thinking effort for the draft call (default: medium). */
  reasoningEffort?: "low" | "medium" | "high";
}): Promise<DraftPlanFromDiscoveryResult> {
  // Internal, visible, and Plan-mode drafts share the same quality path.
  const planMode =
    params.input.mode === "plan" ||
    params.input.route === "plan" ||
    params.input.planningDepth === "visible" ||
    params.input.planningDepth === "internal";
  const draftCaps = resolvePlanDraftCaps(params.input);

  try {
    const useStructured =
      params.llm.capabilities.supportsStructuredOutput === true;
    const userContent = renderDiscoveredPlanUserPrompt({
      input: params.input,
      discoveryBrief: params.discoveryBrief,
    });

    const buildRequest = (
      system: string,
      content: string = userContent,
      reasoningEffort?: "none" | "low" | "medium" | "high",
    ): ModelRequest =>
      modelRequestSchema.parse({
        messages: [
          { role: "system", content: system },
          { role: "user", content },
        ],
        temperature: 0,
        maximumOutputTokens: draftCaps.planCapTokens,
        stream: false,
        toolChoice: "none",
        reasoning: {
          enabled: planMode && reasoningEffort !== "none",
          effort: planMode
            ? (reasoningEffort ??
              params.reasoningEffort ??
              draftCaps.reasoningEffort)
            : "low",
          includeInResponse: false,
          maximumTokens: draftCaps.thinkingCapTokens,
        },
        ...(useStructured
          ? {
              responseFormat: {
                type: "json_schema" as const,
                name: "discovered_plan_draft",
                schema: DISCOVERED_PLAN_JSON_SCHEMA,
                strict: true,
              },
            }
          : {}),
      }) as ModelRequest;

    const first = await collectCompletionTextAllowPartial({
      llm: params.llm,
      request: buildRequest(DISCOVERED_PLAN_SYSTEM),
      contentOnly: true,
    });
    let workingDraft = tryParseDraft(first.text);
    let truncated = first.truncated;
    // Corrective calls already spent. A plan gets at most one: a draft that
    // survived a quality/extend retry is not sent for a third pass.
    let correctiveCalls = 0;

    if (workingDraft && !truncated) {
      const ready = isDiscoveredPlanDraftReady(workingDraft, params.input);
      if (!ready.ok && planMode) {
        correctiveCalls += 1;
        const qualityRetry = await tryCollectPartial({
          llm: params.llm,
          request: buildRequest(
            QUALITY_RETRY_SYSTEM,
            renderGroundingRetryPrompt(userContent, workingDraft, params.input),
          ),
        });
        const qualityDraft = tryParseDraft(qualityRetry.text);
        if (qualityRetry.truncated) {
          // A length-cut quality retry is partial. Keep the completed first
          // draft unless the partial retry itself is ready to ship.
          if (
            qualityDraft &&
            isDiscoveredPlanDraftReady(qualityDraft, params.input).ok
          ) {
            workingDraft = qualityDraft;
          }
        } else if (
          qualityDraft &&
          isDiscoveredPlanDraftReady(qualityDraft, params.input).ok
        ) {
          workingDraft = qualityDraft;
        } else if (qualityDraft) {
          workingDraft = qualityDraft;
        }
      } else if (ready.ok || !planMode) {
        // keep workingDraft
      }
    } else if (truncated && !planMode) {
      return {
        ok: false,
        warning:
          "Discovery plan draft model call was truncated; rejected the partial draft.",
      };
    } else if (planMode && (truncated || !workingDraft)) {
      correctiveCalls += 1;
      const partialJson = looksLikePartialPlanJson(first.text)
        ? first.text
        : undefined;
      const retry = await tryCollectPartial({
        llm: params.llm,
        request: buildRequest(
          EXTEND_RETRY_SYSTEM,
          truncated && partialJson
            ? renderContinuePartialPlanPrompt({
                userContent,
                partialJson,
              })
            : workingDraft
              ? renderImproviseUserPrompt({
                  input: params.input,
                  discoveryBrief: params.discoveryBrief,
                  priorDraft: workingDraft,
                })
              : userContent,
          // No draft text at all means thinking spent the whole budget;
          // the retry answers without thinking instead of burning it again.
          first.text.trim().length === 0 ? "none" : "low",
        ),
      });
      const retryDraft = tryParseDraft(retry.text);
      if (
        retryDraft &&
        (!retry.truncated ||
          isDiscoveredPlanDraftReady(retryDraft, params.input).ok)
      ) {
        workingDraft = retryDraft;
        truncated = false;
      } else {
        const outline = await recoverOutlineAfterTruncatedDraft({
          input: params.input,
          discoveryBrief: params.discoveryBrief,
          llm: params.llm,
        });
        if (outline) {
          return { ok: true, draft: outline };
        }
        return {
          ok: false,
          warning: retryDraft
            ? "Discovery plan draft model call was truncated; rejected the partial draft."
            : "Discovery plan draft truncated twice without a valid JSON draft.",
        };
      }
    }

    if (!workingDraft) {
      return {
        ok: false,
        warning: truncated
          ? "Discovery plan draft model call was truncated; rejected the partial draft."
          : "Discovery plan draft model call returned empty or invalid JSON.",
      };
    }

    const draftReady = isDiscoveredPlanDraftReady(
      workingDraft,
      params.input,
    ).ok;
    if (
      correctiveCalls === 0 &&
      shouldImproviseDraft({
        planMode,
        draftReady,
        readiness: params.discoveryBrief.readiness,
      })
    ) {
      const improvise = await tryCollectPartial({
        llm: params.llm,
        request: buildRequest(
          IMPROVISE_SYSTEM,
          renderImproviseUserPrompt({
            input: params.input,
            discoveryBrief: params.discoveryBrief,
            priorDraft: workingDraft,
          }),
        ),
      });
      const improvisedDraft = tryParseDraft(improvise.text);
      if (improvisedDraft) {
        const improvedReady = isDiscoveredPlanDraftReady(
          improvisedDraft,
          params.input,
        ).ok;
        if (improvedReady || !draftReady) {
          return { ok: true, draft: improvisedDraft, improvised: true };
        }
        return { ok: true, draft: workingDraft, improvised: true };
      }
      return { ok: true, draft: workingDraft, improvised: false };
    }

    return { ok: true, draft: workingDraft };
  } catch (error) {
    return {
      ok: false,
      warning: `Discovery plan draft model call failed. ${
        error instanceof Error ? error.message : String(error)
      }`,
    };
  }
}

const DISCOVERED_PLAN_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["steps"],
  properties: {
    objective: { type: "string", minLength: 1, maxLength: 2_000 },
    findings: {
      type: "array",
      maxItems: 16,
      items: { type: "string", minLength: 1, maxLength: 500 },
    },
    proposedStructure: { type: "string", minLength: 1, maxLength: 4_000 },
    rules: {
      type: "array",
      maxItems: 16,
      items: { type: "string", minLength: 1, maxLength: 500 },
    },
    outputShape: { type: "string", minLength: 1, maxLength: 4_000 },
    outOfScope: {
      type: "array",
      maxItems: 12,
      items: { type: "string", minLength: 1, maxLength: 300 },
    },
    flowMermaid: { type: "string", minLength: 1, maxLength: 4_000 },
    verificationCommands: {
      type: "array",
      maxItems: 12,
      items: { type: "string", minLength: 1, maxLength: 300 },
    },
    openQuestions: {
      type: "array",
      maxItems: 12,
      items: { type: "string", minLength: 1, maxLength: 500 },
    },
    steps: {
      type: "array",
      maxItems: 32,
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "phaseHint",
          "intent",
          "actionSummary",
          "targetRefs",
          "expectedOutcome",
        ],
        properties: {
          phaseHint: { enum: ["change", "verify"] },
          intent: { type: "string", minLength: 1, maxLength: 1_000 },
          actionSummary: { type: "string", minLength: 1, maxLength: 4_000 },
          targetRefs: {
            type: "array",
            maxItems: 16,
            items: { type: "string", minLength: 1, maxLength: 500 },
          },
          write: {
            type: "array",
            maxItems: 16,
            items: { type: "string", minLength: 1, maxLength: 500 },
          },
          mustRead: {
            type: "array",
            maxItems: 8,
            items: { type: "string", minLength: 1, maxLength: 500 },
          },
          expectedOutcome: { type: "string", minLength: 1, maxLength: 2_000 },
          verification: { type: "string", minLength: 1, maxLength: 1_000 },
          expectedExit: { type: "integer", minimum: 0, maximum: 255 },
          expectOutput: { type: "string", minLength: 1, maxLength: 300 },
          retrySafe: { type: "boolean" },
        },
      },
    },
  },
} as const;
