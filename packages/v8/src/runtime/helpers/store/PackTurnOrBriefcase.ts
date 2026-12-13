/**
 * Prefer PromptConstruction briefcase when port + decision are present (S11-BRIEF).
 */

import type { PlanArtifact } from "../../../modules/planning";
import type { ContextBundle } from "../../contracts/enrich/ContextBundle";
import type { RuntimeDecisionSketch } from "../../flow/steps/5-Decide";
import type { RuntimePromptConstructionPort } from "../../ports/RuntimePromptConstructionPort";
import type { TaskList } from "../../../modules/task-list";
import type { CampaignState } from "../campaign";
import type { CarryTaskBriefAllocation } from "../campaign/CarryTaskBrief";
import { nextPhaseTitle } from "../campaign/NextPhaseTitle";
import { buildCarryBriefContext } from "../campaign/BuildCarryBriefContext";
import type { GrantSurface } from "../../tools/CheckToolAgainstGrant";
import { buildBriefcaseViaPC } from "./BuildBriefcaseViaPC";
import { packTurn, type ModelRequestSketch } from "./PackTurn";

function priorMessagesForPack(
  conversation: Array<{ role: string; content: string }> | undefined,
  currentMessage: string,
): Array<{ role: string; content: string }> {
  if (!conversation || conversation.length === 0) return [];
  const prior = conversation.filter(
    (m) =>
      (m.role === "user" || m.role === "assistant" || m.role === "system") &&
      m.content.trim().length > 0,
  );
  const last = prior[prior.length - 1];
  if (
    last?.role === "user" &&
    last.content.trim() === currentMessage.trim()
  ) {
    return prior.slice(0, -1);
  }
  return prior;
}

export function packTurnOrBriefcase(input: {
  message: string;
  grant: GrantSurface;
  decision?: RuntimeDecisionSketch;
  promptConstruction?: RuntimePromptConstructionPort;
  contextBundle?: ContextBundle;
  contextBundleSummary?: string;
  taskList?: TaskList;
  contextWindowTokens?: number;
  conversation?: Array<{ role: string; content: string }>;
  planArtifact?: PlanArtifact;
  campaignState?: CampaignState;
  phaseAllocation?: CarryTaskBriefAllocation;
  completedOutcomes?: ReadonlyArray<{
    phaseId: string;
    notes?: readonly string[];
    keyOutcomes?: readonly string[];
  }>;
  savedPlanPath?: string;
  taskEvidence?: {
    readPaths?: readonly string[];
    writtenPaths?: readonly string[];
    lastVerify?: string;
  };
}): ModelRequestSketch {
  const priorMessages = priorMessagesForPack(
    input.conversation,
    input.message,
  );
  if (input.promptConstruction && input.decision) {
    return buildBriefcaseViaPC({
      message: input.message,
      grant: input.grant,
      decision: input.decision,
      promptConstruction: input.promptConstruction,
      contextBundle: input.contextBundle,
      taskList: input.taskList,
      contextWindowTokens: input.contextWindowTokens,
      ...(priorMessages.length > 0 ? { priorMessages } : {}),
      ...(input.planArtifact ? { planArtifact: input.planArtifact } : {}),
      ...(input.campaignState ? { campaignState: input.campaignState } : {}),
      ...(input.phaseAllocation ? { phaseAllocation: input.phaseAllocation } : {}),
      ...(input.completedOutcomes
        ? { completedOutcomes: input.completedOutcomes }
        : {}),
      ...(input.taskEvidence ? { taskEvidence: input.taskEvidence } : {}),
      ...(input.savedPlanPath ? { savedPlanPath: input.savedPlanPath } : {}),
    });
  }
  const upcoming = nextPhaseTitle(input.planArtifact, input.campaignState);
  return packTurn({
    messages: [
      ...priorMessages.map((m) => ({
        role: m.role as "user" | "assistant" | "system",
        content: m.content,
      })),
      { role: "user", content: input.message },
    ],
    grant: input.grant,
    contextBundleSummary: input.contextBundleSummary,
    ...(input.contextBundle ? { contextBundle: input.contextBundle } : {}),
    ...(input.taskList ? { taskList: input.taskList } : {}),
    ...(input.phaseAllocation ? { phaseAllocation: input.phaseAllocation } : {}),
    ...(upcoming ? { nextPhaseTitle: upcoming } : {}),
    ...(input.planArtifact ? { hasPlanArtifact: true } : {}),
    briefContext: buildCarryBriefContext({
      campaign: input.campaignState,
      plan: input.planArtifact,
      savedPlanPath: input.savedPlanPath,
      evidence: input.taskEvidence,
    }),
  });
}
