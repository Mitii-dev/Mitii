import {
  modelRequestSchema,
  type LlmPort,
  type ModelRequest,
} from "../../../model-gateway";
import type { PlanArtifact, PlanPhase } from "../../contracts";
import { PLAN_JSON_REASONING } from "../../defaults";
import { collectPlanJson, parseDraftJson } from "./modelJson";
import { isNonTerminatingCommand } from "../../helpers/nonTerminatingCommand";
import { uniquePlanStepPaths } from "../../helpers/sanitizePlanStepPaths";
import { splitOversizedWriteStep } from "../../helpers/splitOversizedWriteSteps";

const DETAIL_SYSTEM = `Detail ONE plan phase.
Return JSON: { "steps": [{ "intent", "actionSummary", "targetRefs", "expectedOutcome" }] }.
Use only the files listed for this phase. Each Change step names the concrete edit, not "update files".
For Verify, put one command per step in backticks, chosen from verificationCommands when given.
Every verify command must exit on its own: tests, list, dry-run, or a typecheck of touched files.
Never use dev servers, watchers, report viewers, or runs that launch browsers, devices, or the app.`;

function isVerifyPhase(phase: PlanPhase): boolean {
  return /verify/i.test(phase.id ?? "") || /^verify\b/i.test(phase.name ?? "");
}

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
          ...(isVerifyPhase(phase)
            ? {
                verificationCommands: params.plan.verification.commands.filter(
                  (command) => !isNonTerminatingCommand(command),
                ),
              }
            : {}),
        }),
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
  if (!collected?.text) return params.plan;
  try {
    const raw = parseDraftJson(collected.text) as {
      steps?: Array<{
        intent?: string;
        actionSummary?: string;
        targetRefs?: string[];
        expectedOutcome?: string;
      }>;
    };
    const steps = retainOutlinePhaseFiles(
      phase,
      (raw.steps ?? [])
        .filter((step) => step.intent && step.actionSummary)
        .map((step, index) => ({
          id: `${phase.id ?? "phase"}_detail_${index + 1}`,
          intent: step.intent!,
          actionSummary: step.actionSummary!,
          targetRefs: uniquePlanStepPaths(step.targetRefs ?? []),
          expectedOutcome: step.expectedOutcome ?? "Phase step done",
          riskLevel: "low" as const,
        })),
    );
    if (steps.length === 0) return params.plan;
    // The plan is executing: split long write lists, but keep the phase list.
    const detailed = isVerifyPhase(phase)
      ? steps
      : steps.flatMap((step) => splitOversizedWriteStep(step));
    return {
      ...params.plan,
      phases: params.plan.phases.map((item) =>
        item === phase ? { ...item, steps: detailed } : item,
      ),
    };
  } catch {
    return params.plan;
  }
}

function phaseFileRefs(phase: PlanPhase): string[] {
  const refs: string[] = [];
  const seen = new Set<string>();
  for (const step of phase.steps) {
    for (const ref of [
      ...(step.targetRefs ?? []),
      ...(step.write ?? []),
      ...(step.likelyModify ?? []),
    ]) {
      const trimmed = uniquePlanStepPaths([ref])[0];
      if (!trimmed || seen.has(trimmed)) continue;
      seen.add(trimmed);
      refs.push(trimmed);
    }
  }
  return refs;
}

/** Keep outline write files when a detailed step omitted them. */
function retainOutlinePhaseFiles<
  T extends { targetRefs: string[] },
>(phase: PlanPhase, steps: T[]): T[] {
  if (steps.length === 0) return steps;
  const outline = phaseFileRefs(phase);
  if (outline.length === 0) return steps;
  const covered = new Set(
    steps.flatMap((step) => step.targetRefs.map((ref) => ref.trim()).filter(Boolean)),
  );
  const missing = outline.filter((ref) => !covered.has(ref));
  if (missing.length === 0) return steps;
  const next = steps.map((step) => ({ ...step, targetRefs: [...step.targetRefs] }));
  for (const step of next) {
    if (step.targetRefs.length === 0 && missing.length > 0) {
      step.targetRefs.push(missing.shift()!);
    }
  }
  if (missing.length > 0) {
    next[next.length - 1]!.targetRefs.push(...missing);
  }
  return next;
}
