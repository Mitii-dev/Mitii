import {
  modelRequestSchema,
  type LlmPort,
  type ModelRequest,
} from "../../../model-gateway";
import type { PlanArtifact, PlanPhase } from "../../contracts";
import { collectCompletionTextAllowPartial, parseDraftJson } from "./modelJson";

const DETAIL_SYSTEM = `Detail ONE plan phase.
Return JSON: { "steps": [{ "intent", "actionSummary", "targetRefs", "expectedOutcome" }] }.
Use only the files listed for this phase. Include a real verify command when this is Verify.`;

export function phaseNeedsDetail(phase: PlanPhase | undefined): boolean {
  return Boolean(
    phase?.steps.some((step) => (step.intent ?? "").startsWith("Outline —")),
  );
}

export async function detailPlanPhase(params: {
  plan: PlanArtifact;
  phaseId: string;
  llm: LlmPort;
}): Promise<PlanArtifact> {
  const phase = params.plan.phases.find(
    (item) => item.id === params.phaseId || item.name === params.phaseId,
  );
  if (!phaseNeedsDetail(phase) || !phase) return params.plan;

  const request = modelRequestSchema.parse({
    messages: [
      { role: "system", content: DETAIL_SYSTEM },
      {
        role: "user",
        content: JSON.stringify({
          objective: params.plan.objective,
          phase: phase.name,
          files: phase.steps.flatMap((step) => step.targetRefs ?? []),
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
  if (collected.truncated) {
    collected = await collectCompletionTextAllowPartial({
      llm: params.llm,
      request,
    });
  }
  try {
    const raw = parseDraftJson(collected.text) as {
      steps?: Array<{
        intent?: string;
        actionSummary?: string;
        targetRefs?: string[];
        expectedOutcome?: string;
      }>;
    };
    const steps = (raw.steps ?? [])
      .filter((step) => step.intent && step.actionSummary)
      .map((step, index) => ({
        id: `${phase.id ?? "phase"}_detail_${index + 1}`,
        intent: step.intent!,
        actionSummary: step.actionSummary!,
        targetRefs: step.targetRefs ?? [],
        expectedOutcome: step.expectedOutcome ?? "Phase step done",
        riskLevel: "low" as const,
      }));
    if (steps.length === 0) return params.plan;
    return {
      ...params.plan,
      phases: params.plan.phases.map((item) =>
        item === phase ? { ...item, steps } : item,
      ),
    };
  } catch {
    return params.plan;
  }
}
