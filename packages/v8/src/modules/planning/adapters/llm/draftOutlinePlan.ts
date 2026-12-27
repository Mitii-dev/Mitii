import {
  modelRequestSchema,
  type LlmPort,
  type ModelRequest,
} from "../../../model-gateway";
import type { DiscoveryBrief, DiscoveredPlanDraft, PlanningParsedInput } from "../../contracts";
import { PLAN_JSON_REASONING } from "../../defaults";
import { PLAN_STEP_PATH_LIMITS } from "../../rules";
import { collectPlanJson, parseDraftJson } from "./modelJson";
import { coerceDiscoveredPlanDraft } from "./coerceDiscoveredPlanDraft";
import { isNonTerminatingCommand } from "../../helpers/nonTerminatingCommand";
import { renderPlanRejectionPrompt } from "../../helpers/renderPlanRejectionPrompt";
import { namesPackageManagerMutation } from "../../helpers/concretePlanStep";

const OUTLINE_SYSTEM = `Draft a plan OUTLINE only.
Return JSON: { "objective": string, "verificationCommands": string[], "phases": [{ "name": string, "files": string[], "action": string }] }.
Name Change phases and one Verify phase. List real files per phase.
"action" is one sentence naming the concrete change (what is added or edited and why), not "update files".
verificationCommands are commands that exit on their own (tests, list, dry-run, typecheck) — not dev servers, watchers, or report viewers.`;

export async function draftOutlinePlan(params: {
  input: PlanningParsedInput;
  discoveryBrief: DiscoveryBrief;
  llm: LlmPort;
}): Promise<DiscoveredPlanDraft | undefined> {
  const request = modelRequestSchema.parse({
    messages: [
      { role: "system", content: OUTLINE_SYSTEM },
      {
        role: "user",
        content: renderPlanRejectionPrompt(
          JSON.stringify({
            query: params.input.query,
            files: params.discoveryBrief.filesRead.map((file) => file.path),
            surfaces: params.discoveryBrief.proposedChangeSurfaces.map((s) => s.path),
            verify: params.discoveryBrief.verificationHints,
          }),
          params.input,
        ),
      },
    ],
    temperature: 0,
    maximumOutputTokens: 4_000,
    stream: false,
    toolChoice: "none",
    reasoning: PLAN_JSON_REASONING,
  }) as ModelRequest;

  let collected = await collectPlanJson(params.llm, request);
  if (!collected || collected.truncated || !collected.text) {
    collected = await collectPlanJson(params.llm, request);
  }
  if (!collected?.text) return undefined;
  try {
    const raw = parseDraftJson(collected.text) as {
      objective?: string;
      verificationCommands?: string[];
      phases?: Array<{ name?: string; files?: string[]; action?: string }>;
    };
    let changeIndex = 0;
    const verifyCommands = (raw.verificationCommands ?? []).filter(
      (command) => !isNonTerminatingCommand(command),
    );
    const steps = (raw.phases ?? []).flatMap((phase) => {
      const verify = /verify/i.test(phase.name ?? "");
      const files = (phase.files ?? [])
        .filter(Boolean)
        .slice(0, PLAN_STEP_PATH_LIMITS.draftPaths);
      const action = (phase.action ?? "").trim().slice(0, 600);
      if (files.length === 0 && (verify || !namesPackageManagerMutation(action))) return [];
      const label = outlinePhaseLabel(phase.name, verify);
      if (!verify) changeIndex += 1;
      return [
        {
          phaseHint: verify ? ("verify" as const) : ("change" as const),
          intent: verify
            ? `Outline — ${label}`
            : `Outline — Phase ${changeIndex} — ${label}`,
          actionSummary: verify
            ? `Verify with ${(verifyCommands.length > 0 ? verifyCommands : ["declared verify command"]).join(", ")}`
            : action
              ? files.length > 0
                ? `${action} (${files.join(", ")})`
                : action
              : `Apply outline work in ${files.join(", ")}`,
          targetRefs: files,
          expectedOutcome: verify
            ? "Verification passes"
            : action || "Phase files updated",
        },
      ];
    });
    if (steps.length === 0) return undefined;
    return coerceDiscoveredPlanDraft({
      objective: raw.objective ?? params.input.query,
      verificationCommands: verifyCommands,
      steps,
    }) ?? undefined;
  } catch {
    return undefined;
  }
}

function outlinePhaseLabel(name: string | undefined, verify: boolean): string {
  const raw = (name ?? (verify ? "Verify" : "Change")).trim();
  const stripped = raw
    .replace(/^change\s*[—:\-–]\s*/i, "")
    .replace(/^phase\s*\d+\s*[—:\-–]\s*/i, "")
    .trim();
  return stripped || (verify ? "Verify" : "Change");
}
