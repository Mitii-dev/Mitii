/**
 * Pack the turn prompt from live store state. Pure over the store, so the loop
 * can re-run it at a phase boundary and get the same shape a fresh segment gets.
 */

import { packTurnOrBriefcase } from "../store/PackTurnOrBriefcase";
import type { ModelRequestSketch } from "../store/PackTurn";
import { notebookOutcomesFromStore } from "../campaign";
import type { CampaignState, PhaseAllocationState } from "../campaign";
import type { PlanArtifact } from "../../../modules/planning";
import type { TaskList } from "../../../modules/task-list";
import type { RuntimeDependencies } from "../../ports/RuntimeDependencies";
import type { RuntimeModelMessage } from "../../ports/RuntimeModelPort";
import type { GrantSurface } from "../../tools/CheckToolAgainstGrant";
import type { ContextBundleSketch } from "../../flow/steps/9-EnrichContext";
import type { RuntimeDecisionSketch } from "../../flow/steps/5-Decide";
import type { StepContext } from "../../flow/steps/StepContext";

export function buildTurnPack(input: {
  ctx: StepContext;
  deps: RuntimeDependencies;
  grant: GrantSurface;
  decision: RuntimeDecisionSketch | undefined;
}): ModelRequestSketch {
  const { ctx, deps, grant, decision } = input;
  const store = ctx.store;
  const bundle = store.getSlice<ContextBundleSketch>("contextBundle");
  const taskList = store.getSlice<TaskList>("taskList");
  const windowTokens = (
    store.getSlice<{ contextWindowTokens?: number }>("windowPolicy") ??
    undefined
  )?.contextWindowTokens;
  const planArtifact = store.getSlice<PlanArtifact>("planArtifact");
  const campaignState = store.getSlice<CampaignState>("campaignState");
  const phaseAllocation = store.getSlice<PhaseAllocationState>("phaseAllocation");
  const savedPlanPath =
    ctx.input.savedPlanPath ?? store.getSlice<string>("savedPlanPath");
  const verifyStatus = store.getSlice<{ outcome?: { status?: string } }>(
    "verifyFinish",
  )?.outcome?.status;
  const evidence = store.getSlice<{ read?: string[]; written?: string[] }>(
    "activeTaskEvidence",
  );
  return packTurnOrBriefcase({
    message: ctx.input.message,
    grant,
    decision,
    promptConstruction: deps.promptConstruction,
    contextBundleSummary: bundle?.summary,
    ...(bundle ? { contextBundle: bundle } : {}),
    ...(taskList ? { taskList } : {}),
    contextWindowTokens: windowTokens,
    ...(ctx.input.conversation?.length
      ? { conversation: ctx.input.conversation }
      : {}),
    ...(planArtifact ? { planArtifact } : {}),
    ...(campaignState ? { campaignState } : {}),
    ...(phaseAllocation ? { phaseAllocation } : {}),
    completedOutcomes: notebookOutcomesFromStore(store),
    ...(savedPlanPath ? { savedPlanPath } : {}),
    taskEvidence: {
      readPaths: evidence?.read ?? [],
      writtenPaths: evidence?.written ?? [],
      ...(verifyStatus ? { lastVerify: verifyStatus } : {}),
    },
  });
}

/** System prefix + packed turn messages in the shape the model port takes. */
export function toPackedMessages(
  packed: ModelRequestSketch,
): RuntimeModelMessage[] {
  return [
    ...(packed.systemPrefix
      ? [{ role: "system" as const, content: packed.systemPrefix }]
      : []),
    ...packed.messages.map((m) => ({
      role: m.role as RuntimeModelMessage["role"],
      content: m.content,
    })),
  ];
}
