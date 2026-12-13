/**
 * Map runtime decision + briefcase materials → PromptConstructionInput.
 */

import {
  DECISION_POLICY_SCHEMA_VERSION,
  type ExecutionDecision,
  type ToolGrant,
  type VerificationRequirement,
} from "../../../modules/decision-policy";
import type { PlanArtifact } from "../../../modules/planning";
import { PROMPT_CONSTRUCTION_SCHEMA_VERSION } from "../../../modules/prompt-construction";
import type { PromptConstructionInput } from "../../../modules/prompt-construction";
import type { ContextBundle } from "../../contracts/enrich/ContextBundle";
import type { RuntimeDecisionSketch } from "../../flow/steps/5-Decide";
import type { TaskList } from "../../../modules/task-list";
import {
  getPhase,
  nextPhaseTitle,
  serializePlanExecutionPack,
  type CampaignState,
} from "../campaign";
import { formatTaskListForBriefcase } from "../task/FormatTaskListForBriefcase";
import { buildCarryBriefContext } from "../campaign/BuildCarryBriefContext";
import { executeMessageForApprovedPlan } from "../plan/BuildApprovedPlanExecuteMessage";

const EVIDENCE = new Set([
  "diagnostics",
  "tests",
  "typecheck",
  "lint",
  "build",
  "diff_review",
  "behavior",
] as const);

type EvidenceKind = VerificationRequirement["minimumEvidence"][number];

function mapRoute(route: string): ExecutionDecision["route"] {
  if (route === "direct_answer" || route === "repository_answer") {
    return "answer";
  }
  if (
    route === "answer" ||
    route === "clarify" ||
    route === "diagnose" ||
    route === "plan" ||
    route === "execute"
  ) {
    return route;
  }
  return "execute";
}

function mapEvidence(raw: readonly string[] | undefined): EvidenceKind[] {
  const out: EvidenceKind[] = [];
  for (const item of raw ?? []) {
    if (EVIDENCE.has(item as EvidenceKind)) {
      out.push(item as EvidenceKind);
    }
  }
  return out.length > 0 ? out : ["diagnostics"];
}

function defaultReadGrant(): ToolGrant {
  return {
    maximumWorkspaceEffect: "read",
    allowedTools: ["read_file"],
    allowedEffects: ["workspace_read"],
    pathScopes: ["."],
    approvalMode: "when_required",
    limits: {
      maxToolCalls: 32,
      maxWallTimeMs: 120_000,
      maxOutputBytes: 1_048_576,
    },
  };
}

export function mapSketchToPromptConstructionInput(input: {
  message: string;
  decision: RuntimeDecisionSketch;
  contextBundle?: ContextBundle;
  taskList?: TaskList;
  contextWindowTokens?: number;
  conversation?: Array<{ role: string; content: string }>;
  /** Plan mode / route=plan: never pressure update_todos (W3b). */
  allowTodoTool?: boolean;
  hasPlanArtifact?: boolean;
  /** When present on execute, prefer getPhase mini-pack over full desk dump (W8). */
  planArtifact?: PlanArtifact;
  campaignState?: CampaignState;
  phaseAllocation?: import("../campaign/CarryTaskBrief").CarryTaskBriefAllocation;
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
}): PromptConstructionInput {
  const route = mapRoute(input.decision.route);
  const evidence = mapEvidence(
    input.decision.verification?.checks ??
      input.decision.verification?.minimumEvidence,
  );
  const grant = input.decision.toolGrant ?? defaultReadGrant();

  const decision: ExecutionDecision = {
    schemaVersion: DECISION_POLICY_SCHEMA_VERSION,
    route,
    planningDepth:
      input.decision.planningDepth === "visible" ||
      input.decision.planningDepth === "internal" ||
      input.decision.planningDepth === "none"
        ? input.decision.planningDepth
        : "none",
    planGate:
      input.decision.planGate === "required_before_execute"
        ? "required_before_execute"
        : "none",
    runDisposition: input.decision.runDisposition,
    repositoryContextRequired: input.decision.repositoryContextRequired,
    toolGrant: grant,
    verification: {
      required: input.decision.verification.required,
      minimumEvidence: evidence,
      checks: evidence,
      allowUnavailable: input.decision.verification.allowUnavailable,
      onFailure: input.decision.verification.onFailure ?? "report",
    },
    reasonCodes: ["simple_localized_no_visible_plan"],
    rationale: input.decision.rationale || "runtime briefcase pack",
    warnings: [],
  };

  const taskFmt = formatTaskListForBriefcase(input.taskList, {
    allowTodoTool: input.allowTodoTool,
    hasPlanArtifact: input.hasPlanArtifact,
    ...(input.phaseAllocation ? { allocation: input.phaseAllocation } : {}),
    ...(nextPhaseTitle(input.planArtifact, input.campaignState)
      ? {
          nextPhaseTitle: nextPhaseTitle(
            input.planArtifact,
            input.campaignState,
          ),
        }
      : {}),
    briefContext: buildCarryBriefContext({
      campaign: input.campaignState,
      plan: input.planArtifact,
      savedPlanPath: input.savedPlanPath,
      evidence: input.taskEvidence,
    }),
  });
  const pinnedPaths = input.contextBundle?.pinnedPaths ?? [];
  const focusPaths = input.contextBundle?.focusPaths ?? [];
  const repoItems = input.contextBundle?.repoContext?.items ?? [];
  const environmentParts: string[] = [];
  if (pinnedPaths.length > 0) {
    environmentParts.push(
      `User pinned these paths for this turn:\n${pinnedPaths
        .slice(0, 32)
        .map((path) => `- ${path}`)
        .join("\n")}`,
    );
  }
  const extraFocus = focusPaths.filter(
    (path) =>
      !pinnedPaths.some(
        (pin) =>
          pin === path || path.startsWith(`${pin}/`) || pin.startsWith(`${path}/`),
      ),
  );
  if (extraFocus.length > 0) {
    environmentParts.push(
      `Other focus (not pins):\n${extraFocus
        .slice(0, 16)
        .map((path) => `- ${path}`)
        .join("\n")}`,
    );
  }
  const environment =
    environmentParts.length > 0
      ? [
          {
            id: "pinned_focus_paths",
            content: environmentParts.join("\n\n"),
            priority: 20,
          },
        ]
      : undefined;
  const instructions = {
    ...(input.contextBundle?.projectRules?.text
      ? {
          projectRules: [
            {
              id: "project_rules",
              content: input.contextBundle.projectRules.text,
              priority: 10,
            },
          ],
        }
      : {}),
    skills: (input.contextBundle?.skills?.items ?? []).map((content, i) => ({
      id: `skill_${i}`,
      content,
      priority: 50,
    })),
    memory: (input.contextBundle?.memory?.items ?? []).map((content, i) => ({
      id: `memory_${i}`,
      content,
      priority: 80,
    })),
    ...(environment ? { environment } : {}),
  };

  const repoBlocks = [
    ...pinnedPaths.slice(0, 16).map((path, index) => ({
      id: `pin_${index}`,
      relativePath: path,
      content: `User-pinned path: ${path}`,
      priority: 10 + index,
      truncated: false,
      omittedCharacters: 0,
    })),
    ...extraFocus.slice(0, 12).map((path, index) => ({
      id: `focus_${index}`,
      relativePath: path,
      content: `Focus path: ${path}`,
      priority: 40 + index,
      truncated: false,
      omittedCharacters: 0,
    })),
    ...repoItems.slice(0, 16).map((item, index) => ({
      id: `repo_${index}`,
      relativePath: item.slice(0, 200) || `repo_${index}`,
      content: item,
      priority: 80 + index,
      truncated: false,
      omittedCharacters: 0,
    })),
  ];
  const repositoryContext =
    repoBlocks.length > 0
      ? {
          stateToken: `runtime-focus:${(pinnedPaths[0] ?? focusPaths[0] ?? "repo").slice(0, 64)}`,
          blocks: repoBlocks,
        }
      : undefined;

  const pack =
    input.planArtifact && mapRoute(input.decision.route) === "execute"
      ? getPhase({
          plan: input.planArtifact,
          campaign: input.campaignState,
          n: "active",
          completedOutcomes: input.completedOutcomes,
        })
      : undefined;
  const packText = pack
    ? serializePlanExecutionPack(pack, input.savedPlanPath)
    : undefined;
  const planText = [packText, taskFmt.promptBlock]
    .filter((part): part is string => Boolean(part))
    .join("\n\n") || undefined;
  const tokens = Math.max(4_096, input.contextWindowTokens ?? 80_000);
  const maxOut = Math.min(8_192, Math.max(256, Math.floor(tokens * 0.1)));

  return {
    schemaVersion: PROMPT_CONSTRUCTION_SCHEMA_VERSION,
    decision,
    userMessage: executeMessageForApprovedPlan({
      message: input.message,
      route: mapRoute(input.decision.route),
      ...(input.planArtifact ? { plan: input.planArtifact } : {}),
    }),
    conversation: (input.conversation ?? []).map((m) => ({
      role: (m.role === "assistant" || m.role === "system" || m.role === "tool"
        ? m.role
        : "user") as "user" | "assistant" | "system" | "tool",
      content: m.content,
    })),
    instructions,
    ...(repositoryContext ? { repositoryContext } : {}),
    ...(input.contextBundle?.decisionBrief
      ? { decisionBriefText: input.contextBundle.decisionBrief }
      : {}),
    ...(planText ? { planText } : {}),
    capabilities: {
      modelId: "runtime-default",
      contextWindowTokens: tokens,
      maximumOutputTokens: maxOut,
      supportsTools: true,
      supportsStreaming: true,
      supportsParallelToolCalls: false,
      supportsStructuredOutput: false,
      supportsVision: false,
      supportsReasoning: false,
      supportsPromptCaching: false,
      supportsEmbeddings: false,
    },
    tools: (grant.allowedTools ?? []).map((name) => ({
      name,
      description: name,
      inputSchema: { type: "object", properties: {} },
    })),
    injectSkillCatalogL1: false,
  };
}
