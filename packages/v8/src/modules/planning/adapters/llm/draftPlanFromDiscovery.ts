import {
  modelRequestSchema,
  type LlmPort,
  type ModelRequest,
} from "../../../model-gateway";
import type {
  DiscoveredPlanDraft,
  DiscoveryBrief,
  PlanningParsedInput,
} from "../../contracts";
import { discoveredPlanDraftSchema } from "../../contracts";
import {
  DISCOVERED_PLAN_SYSTEM,
  renderDiscoveredPlanUserPrompt,
} from "./discoveredPlanPrompt";
import {
  collectCompletionTextAllowPartial,
  parseLastJsonObject,
} from "./modelJson";
import { coerceDiscoveredPlanDraft } from "./coerceDiscoveredPlanDraft";
import { DISCOVERED_PLAN_POLICY } from "../../rules";

export type DraftPlanFromDiscoveryResult =
  | { ok: true; draft: DiscoveredPlanDraft }
  | { ok: false; warning: string };

const AGENT_DRAFT_MAX_OUTPUT_TOKENS = 2_000;
/** Plan mode needs room for multi-phase Change+Verify JSON (providers often spend the first budget on reasoning). */
const PLAN_MODE_DRAFT_MAX_OUTPUT_TOKENS = 8_000;

const COMPACT_RETRY_SYSTEM = `${DISCOVERED_PLAN_SYSTEM}

COMPACTION / SHAPE FIX: Prior output was truncated or not schema-valid.
Return ONLY this JSON shape (no markdown fences, no top-level phaseHint):
{"steps":[{"phaseHint":"change","intent":"...","actionSummary":"...","targetRefs":["src/App.jsx"],"expectedOutcome":"..."},{"phaseHint":"verify","intent":"...","actionSummary":"...","targetRefs":["src/App.jsx"],"expectedOutcome":"..."}]}
Max 8 steps. phaseHint must be exactly "change" or "verify".`;

function tryParseDraft(text: string): DiscoveredPlanDraft | undefined {
  try {
    const raw = parseLastJsonObject(text);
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

/**
 * The single model call for `discover_and_plan`: turn already-gathered
 * discovery evidence into Change+Verify steps. Runs at most once per plan —
 * this is not a generic enrichment layer, it is strategy-specific drafting.
 *
 * Plan mode uses a higher output cap and one compaction retry on truncation
 * so clear plan asks do not hollow-clarify from an empty draft.
 */
export async function draftPlanFromDiscovery(params: {
  input: PlanningParsedInput;
  discoveryBrief: DiscoveryBrief;
  llm: LlmPort;
}): Promise<DraftPlanFromDiscoveryResult> {
  const planMode = params.input.mode === "plan";
  const maximumOutputTokens = planMode
    ? PLAN_MODE_DRAFT_MAX_OUTPUT_TOKENS
    : AGENT_DRAFT_MAX_OUTPUT_TOKENS;

  try {
    const useStructured =
      params.llm.capabilities.supportsStructuredOutput === true;
    const userContent = renderDiscoveredPlanUserPrompt({
      input: params.input,
      discoveryBrief: params.discoveryBrief,
    });

    const buildRequest = (system: string): ModelRequest =>
      modelRequestSchema.parse({
        messages: [
          { role: "system", content: system },
          { role: "user", content: userContent },
        ],
        temperature: 0,
        maximumOutputTokens,
        stream: false,
        toolChoice: "none",
        reasoning: {
          enabled: false,
          effort: "low",
          includeInResponse: false,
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
    });
    const firstDraft = tryParseDraft(first.text);
    if (firstDraft && !first.truncated) {
      return { ok: true, draft: firstDraft };
    }
    if (first.truncated && !planMode) {
      return {
        ok: false,
        warning:
          "Discovery plan draft model call was truncated; rejected the partial draft.",
      };
    }

    if (planMode && (first.truncated || !firstDraft)) {
      const retry = await collectCompletionTextAllowPartial({
        llm: params.llm,
        request: buildRequest(COMPACT_RETRY_SYSTEM),
      });
      const retryDraft = tryParseDraft(retry.text);
      if (retryDraft) {
        return { ok: true, draft: retryDraft };
      }
      // Fall back to a schema-valid partial from the first call when present.
      if (firstDraft) {
        return { ok: true, draft: firstDraft };
      }
      return {
        ok: false,
        warning:
          "Discovery plan draft truncated twice without a valid JSON draft.",
      };
    }

    return {
      ok: false,
      warning: first.truncated
        ? "Discovery plan draft model call was truncated; rejected the partial draft."
        : "Discovery plan draft model call returned empty or invalid JSON.",
    };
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
    objective: { type: "string", minLength: 1, maxLength: 1_000 },
    openQuestions: {
      type: "array",
      maxItems: 8,
      items: { type: "string", minLength: 1, maxLength: 500 },
    },
    steps: {
      type: "array",
      maxItems: 12,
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
          intent: { type: "string", minLength: 1, maxLength: 500 },
          actionSummary: { type: "string", minLength: 1, maxLength: 1_000 },
          targetRefs: {
            type: "array",
            maxItems: 8,
            items: { type: "string", minLength: 1, maxLength: 500 },
          },
          expectedOutcome: { type: "string", minLength: 1, maxLength: 500 },
        },
      },
    },
  },
} as const;
