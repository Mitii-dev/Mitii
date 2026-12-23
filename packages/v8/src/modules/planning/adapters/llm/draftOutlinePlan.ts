import {
  modelRequestSchema,
  type LlmPort,
  type ModelRequest,
} from "../../../model-gateway";
import type { DiscoveryBrief, DiscoveredPlanDraft, PlanningParsedInput } from "../../contracts";
import { collectCompletionTextAllowPartial, parseDraftJson } from "./modelJson";
import { coerceDiscoveredPlanDraft } from "./coerceDiscoveredPlanDraft";

const OUTLINE_SYSTEM = `Draft a plan OUTLINE only.
Return JSON: { "objective": string, "verificationCommands": string[], "phases": [{ "name": string, "files": string[] }] }.
Name Change phases and one Verify phase. List real files per phase. No full step prose.`;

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
        content: JSON.stringify({
          query: params.input.query,
          files: params.discoveryBrief.filesRead.map((file) => file.path),
          surfaces: params.discoveryBrief.proposedChangeSurfaces.map((s) => s.path),
          verify: params.discoveryBrief.verificationHints,
        }),
      },
    ],
    temperature: 0,
    maximumOutputTokens: 4_000,
    stream: false,
    toolChoice: "none",
  }) as ModelRequest;

  let collected = await collectCompletionTextAllowPartial({
    llm: params.llm,
    request,
  });
  if (collected.truncated || !collected.text) {
    collected = await collectCompletionTextAllowPartial({
      llm: params.llm,
      request,
    });
  }
  try {
    const raw = parseDraftJson(collected.text) as {
      objective?: string;
      verificationCommands?: string[];
      phases?: Array<{ name?: string; files?: string[] }>;
    };
    const steps = (raw.phases ?? []).flatMap((phase) => {
      const verify = /verify/i.test(phase.name ?? "");
      const files = (phase.files ?? []).filter(Boolean).slice(0, 16);
      if (files.length === 0) return [];
      return [
        {
          phaseHint: verify ? ("verify" as const) : ("change" as const),
          intent: `Outline — ${phase.name ?? (verify ? "Verify" : "Change")}`,
          actionSummary: verify
            ? `Verify with ${(raw.verificationCommands ?? ["declared verify command"]).join(", ")}`
            : `Apply outline work in ${files.join(", ")}`,
          targetRefs: files,
          expectedOutcome: verify ? "Verification passes" : "Phase files updated",
        },
      ];
    });
    if (steps.length === 0) return undefined;
    return coerceDiscoveredPlanDraft({
      objective: raw.objective ?? params.input.query,
      verificationCommands: raw.verificationCommands ?? [],
      steps,
    }) ?? undefined;
  } catch {
    return undefined;
  }
}

export function shouldDraftOutline(input: PlanningParsedInput): boolean {
  return input.evidence.taskSize === "large";
}
