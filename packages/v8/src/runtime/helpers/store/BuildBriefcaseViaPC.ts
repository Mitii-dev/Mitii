/**
 * S11-BRIEF — Briefcase via PromptConstructionPipeline (modules own packing).
 * Tools always ⊆ grant; falls back to packTurn-shaped sketch on PC failure.
 */

import type { PlanArtifact } from "../../../modules/planning";
import type { ContextBundle } from "../../contracts/enrich/ContextBundle";
import type { RuntimeDecisionSketch } from "../../flow/steps/5-Decide";
import type { RuntimePromptConstructionPort } from "../../ports/RuntimePromptConstructionPort";
import type { TaskList } from "../../../modules/task-list";
import type { CampaignState } from "../campaign";
import type { CarryTaskBriefAllocation } from "../campaign/CarryTaskBrief";
import { toModelToolSurface } from "../../tools/ToModelToolSurface";
import type { GrantSurface } from "../../tools/CheckToolAgainstGrant";
import { buildBriefcase, type BriefcaseSketch } from "./BuildBriefcase";
import { estimateMcpToolTokens } from "../usage/estimatePlanningPromptBudget";
import { mapSketchToPromptConstructionInput } from "./MapSketchToPromptConstructionInput";
import type { PromptCacheCapability } from "./PromptCacheCapability";

export interface BuildBriefcaseViaPCInput {
  message: string;
  grant: GrantSurface;
  decision: RuntimeDecisionSketch;
  promptConstruction: RuntimePromptConstructionPort;
  contextBundle?: ContextBundle;
  taskList?: TaskList;
  systemPrefix?: string;
  priorMessages?: Array<{ role: string; content: string }>;
  contextWindowTokens?: number;
  promptCache?: PromptCacheCapability;
  supportsPromptCaching?: boolean;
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
}

/**
 * Pack via PromptConstructionPipeline; project to ModelRequestSketch for the pump.
 */
export function buildBriefcaseViaPC(
  input: BuildBriefcaseViaPCInput,
): BriefcaseSketch {
  const grantTools = new Set(toModelToolSurface(input.grant));
  try {
    const pcInput = mapSketchToPromptConstructionInput({
      message: input.message,
      decision: input.decision,
      contextBundle: input.contextBundle,
      taskList: input.taskList,
      contextWindowTokens: input.contextWindowTokens,
      conversation: input.priorMessages,
      ...(input.planArtifact ? { planArtifact: input.planArtifact } : {}),
      ...(input.campaignState ? { campaignState: input.campaignState } : {}),
      ...(input.phaseAllocation ? { phaseAllocation: input.phaseAllocation } : {}),
      ...(input.completedOutcomes
        ? { completedOutcomes: input.completedOutcomes }
        : {}),
      ...(input.taskEvidence ? { taskEvidence: input.taskEvidence } : {}),
      ...(input.savedPlanPath ? { savedPlanPath: input.savedPlanPath } : {}),
    });
    const result = input.promptConstruction.construct(pcInput);
    const request = result.request;
    const systemParts = (request.messages ?? [])
      .filter((m) => m.role === "system")
      .map((m) => m.content);
    const nonSystem = (request.messages ?? []).filter(
      (m) => m.role !== "system",
    );
    const tools = (request.tools ?? [])
      .map((t) => t.name)
      .filter((name) => grantTools.has(name));
    const budget = result.budget;

    return {
      systemPrefix:
        input.systemPrefix ??
        (systemParts.length > 0 ? systemParts.join("\n\n") : ""),
      messages:
        nonSystem.length > 0
          ? nonSystem.map((m) => ({ role: m.role, content: m.content }))
          : [{ role: "user", content: input.message }],
      tools,
      promptStatus: result.status,
      promptBudget: {
        contextWindowTokens: budget.contextWindowTokens,
        outputReservedTokens: budget.outputReservedTokens,
        inputBudgetTokens: budget.inputBudgetTokens,
        totalUsedTokens: budget.totalUsedTokens,
        totalOmittedTokens: budget.totalOmittedTokens,
        totalTruncatedTokens: budget.totalTruncatedTokens,
        withinLimits: budget.withinLimits,
        mcpTokens: estimateMcpToolTokens(
          (request.tools ?? []).filter((tool) => grantTools.has(tool.name)),
        ),
        sections: budget.sections.slice(0, 16).map((section) => ({
          section: section.section,
          allocatedTokens: section.allocatedTokens,
          usedTokens: section.usedTokens,
          omittedTokens: section.omittedTokens,
          truncatedTokens: section.truncatedTokens,
        })),
      },
      reasonCodes: [
        "briefcase_built",
        "briefcase_via_prompt_construction",
        `briefcase_pc_status_${result.status}`,
        ...result.reasonCodes.slice(0, 8).map(String),
      ],
    };
  } catch {
    const fallback = buildBriefcase({
      message: input.message,
      grant: input.grant,
      contextBundle: input.contextBundle,
      taskList: input.taskList,
      systemPrefix: input.systemPrefix,
      priorMessages: input.priorMessages,
      promptCache: input.promptCache,
      supportsPromptCaching: input.supportsPromptCaching,
    });
    return {
      ...fallback,
      reasonCodes: [
        ...fallback.reasonCodes,
        "briefcase_pc_fallback_pack_turn",
      ],
    };
  }
}
