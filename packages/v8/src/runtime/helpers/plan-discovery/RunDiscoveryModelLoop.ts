/**
 * Multi-turn readonly discovery loop (Agent-like research before drafting).
 * Plan keepDigging: per-turn LLM progress %, dig until ready or hard stop,
 * plus one final progress call after a hard cap.
 */

import type { LlmPort, ModelMessage } from "../../../modules/model-gateway";
import type { DiscoveryObservation } from "../../../modules/planning";
import type { DiscoveryPassBudget } from "../../../modules/window-budget";
import type { GrantSurface } from "../../tools/CheckToolAgainstGrant";
import type { RuntimeToolExecutorPort } from "../../ports/RuntimeToolExecutorPort";
import type { RuntimeEventSink } from "../events/RuntimeEventChannel";
import {
  pushRuntimeModelStreamEvent,
  pushRuntimeToolCompletedEvent,
  pushRuntimeToolStartedEvent,
} from "../events/PushRuntimeModelEvents";
import {
  assessDiscoveryProgress,
  formatDiscoveryProgressPreview,
  type DiscoveryProgressAssessment,
} from "./AssessDiscoveryProgress";
import {
  decideDiscoveryDigAction,
  isDiscoveryDigFloorMet,
  renderDiscoveryDigNudge,
  resolveDiscoveryDigFloor,
  resolveKeepDiggingSafetyLimits,
  type DigTaskSize,
  type DiscoveryLlmProgress,
} from "./DiscoveryDigPolicy";
import { allowsDiscoveryDryRunChecks } from "./BuildReadonlyDiscoveryGrant";
import {
  executeDiscoveryTool,
  recordDiscoveryDryRunCheck,
  summarizeDiscoveryToolArgs,
} from "./ExecuteDiscoveryTool";
import {
  countDigLoopReads,
  DISCOVERY_DIG_LOOP_READ_REASON,
} from "./PlanDiscoveryQuality";
import { discoveryToolDefinitions } from "./DiscoveryToolSchemas";
import { collectDiscoveryModelTurn } from "./CollectDiscoveryModelTurn";

export type DiscoveryProgressAssessor = (params: {
  llm: LlmPort;
  objective: string;
  filesRead: readonly { path: string }[];
  searchHits: readonly { path: string }[];
  notes?: readonly string[];
  afterHardCap?: boolean;
}) => Promise<DiscoveryProgressAssessment>;

export type RunDiscoveryModelLoopInput = {
  objective: string;
  observation: DiscoveryObservation;
  budget: DiscoveryPassBudget;
  llm: LlmPort;
  tools: RuntimeToolExecutorPort;
  grant: GrantSurface;
  toolCalls: number;
  fileReads: number;
  searches: number;
  requireToolsFirst?: boolean;
  /**
   * Plan mode: dig until LLM progress says ready (or stagnation / hard caps).
   * Emits a progress % assessment each dig turn + one after hard cap.
   */
  keepDiggingUntilFloor?: boolean;
  taskSize?: DigTaskSize | string;
  /** Test seam — defaults to assessDiscoveryProgress. */
  assessProgress?: DiscoveryProgressAssessor;
  eventSink?: RuntimeEventSink;
  runId?: string;
};

export type RunDiscoveryModelLoopResult = {
  observation: DiscoveryObservation;
  toolCalls: number;
  fileReads: number;
  searches: number;
  modelTurns: number;
  /** Last LLM progress percentage (0–100), if assessed. */
  progressPct?: number;
  readyToDraft?: boolean;
  gaps?: string[];
  reasonCodes: string[];
};

function discoverySystemPrompt(allowDryRun: boolean): string {
  const lines = [
    "You are Mitii discovery research for Plan mode.",
    "Use readonly tools to inspect the repository before any plan is drafted.",
    "Read concrete files named in the ask and in progress gaps with read_file.",
    "Prefer read_file and search_files / glob_files. Use list_directory or directory_tree at most once per new folder, then read files.",
    "Do NOT write a plan, Change/Verify steps, or markdown checklists.",
    "Keep calling tools until ownership, change surfaces, and verification approach are clear.",
    "A separate progress scorer decides when discovery is complete — prefer tools over stopping early.",
  ];
  if (allowDryRun) {
    lines.push(
      "After enough file/search evidence, you MAY run one non-mutating check via run_readonly_command (test / typecheck / lint / build that only writes caches).",
      "A failing check is a verification hint — never stop discovery as failed because of a flaky or red test; keep researching and note the failure.",
      "Never call formatters, codegen, or mutating MCP tools.",
    );
  }
  return lines.join("\n");
}

export async function runDiscoveryModelLoop(
  input: RunDiscoveryModelLoopInput,
): Promise<RunDiscoveryModelLoopResult> {
  const allowDryRun =
    allowsDiscoveryDryRunChecks(input.taskSize) ||
    (input.grant.allowedTools ?? []).includes("run_readonly_command");
  const tools = discoveryToolDefinitions(input.grant.allowedTools ?? []);
  const reasonCodes: string[] = ["discovery_model_loop_started"];
  if (allowDryRun) {
    reasonCodes.push("discovery_dry_run_checks_enabled");
  }
  if (tools.length === 0 || input.budget.maxModelTurns <= 0) {
    return {
      observation: input.observation,
      toolCalls: input.toolCalls,
      fileReads: input.fileReads,
      searches: input.searches,
      modelTurns: 0,
      reasonCodes: [...reasonCodes, "discovery_model_loop_skipped_no_tools"],
    };
  }

  const keepDigging = input.keepDiggingUntilFloor === true;
  const floor = resolveDiscoveryDigFloor(input.taskSize);
  const assess = input.assessProgress ?? assessDiscoveryProgress;
  // Soft DiscoveryPassBudget is guidance. keepDigging uses higher safety
  // ceilings so dig completes on readiness — not when the soft turn count hits.
  const limits = keepDigging
    ? resolveKeepDiggingSafetyLimits(input.budget)
    : input.budget;
  if (keepDigging) {
    reasonCodes.push("discovery_dig_until_floor");
    reasonCodes.push("discovery_dig_until_ready");
  }

  let toolCalls = input.toolCalls;
  let fileReads = input.fileReads;
  let searches = input.searches;
  const observation: DiscoveryObservation = {
    ...input.observation,
    filesRead: [...(input.observation.filesRead ?? [])],
    searchHits: [...(input.observation.searchHits ?? [])],
    notes: [...(input.observation.notes ?? [])],
    verificationHints: [...(input.observation.verificationHints ?? [])],
  };

  const seedPaths = (observation.filesRead ?? [])
    .map((file) => file.path)
    .slice(0, 12);
  const digLoopReads = countDigLoopReads(observation.filesRead ?? []);
  const explicitFolders = (observation.explicitTargets ?? [])
    .filter((target) => target.kind === "folder")
    .map((target) => target.value)
    .slice(0, 8);
  const messages: ModelMessage[] = [
    { role: "system", content: discoverySystemPrompt(allowDryRun) },
    {
      role: "user",
      content: [
        `Objective:\n${input.objective}`,
        seedPaths.length > 0
          ? [
              `Warm-start peeks (not dig-loop evidence yet):\n${seedPaths.join("\n")}`,
              digLoopReads === 0
                ? "Continue with read_file / search on unread paths from the objective and gaps — peeks alone do not finish discovery."
                : "Do not re-read peeked paths unless needed.",
            ].join("\n")
          : "No files peeked yet — start with paths named in the objective.",
        explicitFolders.length > 0
          ? `Folder targets from scope (list once, then read files inside):\n${explicitFolders.join("\n")}`
          : "",
        keepDigging
          ? `Keep digging until the progress scorer marks ready (≥${floor.readyProgressPct}%, ≥${floor.minProductiveReads} dig-loop productive reads). Soft guidance ~${input.budget.maxModelTurns} turns; safety ceiling ${limits.maxModelTurns}.`
          : `Budget: up to ${limits.maxModelTurns} research turns, ${limits.maxFileReads} file reads, ${limits.maxSearches} searches.`,
        keepDigging
          ? "Do not stop early because a turn count elapsed — stop when ready, or when research truly stagnates."
          : "When you have enough evidence to draft a concrete plan, stop calling tools.",
        "Call tools now to gather dig-loop evidence.",
      ]
        .filter(Boolean)
        .join("\n\n"),
    },
  ];

  let modelTurns = 0;
  let forcedOnce = false;
  let preferFileReadsNext = false;
  let idleTurns = 0;
  let lastProgress: DiscoveryLlmProgress | undefined;
  let lastGaps: string[] = [];
  let stoppedForHardCap = false;

  for (let turn = 0; turn < limits.maxModelTurns; turn += 1) {
    const evidenceBefore = snapshotEvidence(observation, searches);

    if (toolCalls >= limits.maxToolCalls) {
      reasonCodes.push("discovery_model_loop_tool_cap");
      stoppedForHardCap = true;
      break;
    }
    if (fileReads >= limits.maxFileReads) {
      reasonCodes.push("discovery_model_loop_read_cap");
      stoppedForHardCap = true;
      break;
    }
    if (searches >= limits.maxSearches) {
      reasonCodes.push("discovery_model_loop_search_cap");
      stoppedForHardCap = true;
      break;
    }

    const needForceReads =
      preferFileReadsNext &&
      evidenceBefore.productiveReads < floor.minProductiveReads &&
      tools.length > 0;
    const needForce =
      (Boolean(input.requireToolsFirst) &&
        !forcedOnce &&
        fileReads === 0 &&
        tools.length > 0) ||
      needForceReads;

    let turnResult;
    try {
      turnResult = await collectDiscoveryModelTurn({
        llm: input.llm,
        messages,
        tools,
        toolChoice: needForce ? "required" : "auto",
      });
    } catch {
      reasonCodes.push("discovery_model_loop_model_error");
      break;
    }
    modelTurns += 1;
    if (needForce && !needForceReads) forcedOnce = true;
    preferFileReadsNext = false;

    const allowed = new Set(tools.map((tool) => tool.name));
    const calls = turnResult.toolCalls.filter((call) => allowed.has(call.name));

    if (calls.length === 0) {
      if (turnResult.content) {
        observation.notes = [
          ...(observation.notes ?? []),
          turnResult.content.slice(0, 500),
        ].slice(0, 12);
      }

      idleTurns += 1;
      const scored = keepDigging
        ? await scoreProgress({
            assess,
            llm: input.llm,
            objective: input.objective,
            observation,
            eventSink: input.eventSink,
            runId: input.runId,
            reasonCodes,
          })
        : undefined;
      if (scored) {
        lastProgress = scored.progress;
        lastGaps = scored.gaps;
      }

      const evidence = snapshotEvidence(observation, searches);
      const decision = decideDiscoveryDigAction({
        keepDigging,
        floorMet: isDiscoveryDigFloorMet(evidence, floor),
        evidence,
        modelSaidStop: true,
        idleTurns,
        floor,
        turnsUsed: modelTurns,
        maxModelTurns: limits.maxModelTurns,
        fileReads,
        maxFileReads: limits.maxFileReads,
        toolCalls,
        maxToolCalls: limits.maxToolCalls,
        searches,
        maxSearches: limits.maxSearches,
        llmProgress: lastProgress,
      });
      reasonCodes.push(decision.reasonCode);
      if (decision.action === "stop") {
        if (decision.reasonCode.endsWith("_cap")) stoppedForHardCap = true;
        break;
      }
      const preferReads =
        decision.reasonCode === "discovery_dig_idle_need_reads" ||
        evidence.productiveReads < floor.minProductiveReads;
      if (preferReads) preferFileReadsNext = true;
      messages.push({
        role: "assistant",
        content: turnResult.content || "",
      });
      messages.push({
        role: "user",
        content: renderDiscoveryDigNudge(floor, lastGaps, {
          preferFileReads: preferReads,
        }),
      });
      continue;
    }

    messages.push({
      role: "assistant",
      content: turnResult.content || "",
      toolCalls: calls,
    });

    for (const call of calls) {
      if (toolCalls >= limits.maxToolCalls) break;
      const invocationId = call.id || `discovery_loop_${toolCalls + 1}`;
      const argSummary = summarizeDiscoveryToolArgs(call);
      pushRuntimeToolStartedEvent(input.eventSink, {
        runId: input.runId ?? "discovery",
        callId: invocationId,
        toolName: call.name,
        summary: argSummary,
      });
      const executed = await executeDiscoveryTool({
        call,
        tools: input.tools,
        grant: input.grant,
        invocationId,
      });
      toolCalls += 1;
      const ok = !executed.outputText.startsWith("error:");
      pushRuntimeToolCompletedEvent(input.eventSink, {
        runId: input.runId ?? "discovery",
        callId: invocationId,
        toolName: call.name,
        status: ok ? "succeeded" : "failed",
        summary: argSummary,
        outputPreview: executed.outputText.slice(0, 240),
      });
      messages.push({
        role: "tool",
        toolCallId: call.id,
        content: executed.outputText.slice(0, 6_000),
      });

      if (executed.kind === "read" && executed.path) {
        fileReads += 1;
        observation.filesRead = [
          ...(observation.filesRead ?? []).filter(
            (file) => file.path !== executed.path,
          ),
          { path: executed.path, reason: DISCOVERY_DIG_LOOP_READ_REASON },
        ];
        reasonCodes.push("discovery_model_loop_read_ok");
      } else if (executed.kind === "search") {
        searches += 1;
        const searchRef = executed.path ?? executed.queryRef;
        if (searchRef) {
          observation.searchHits = [
            ...(observation.searchHits ?? []),
            { path: searchRef, reason: "discovery_model_search" },
          ].slice(0, 40);
        }
        reasonCodes.push("discovery_model_loop_search_ok");
      } else if (executed.kind === "list" && executed.path) {
        observation.notes = [
          ...(observation.notes ?? []),
          `listed:${executed.path}`,
        ].slice(0, 12);
        reasonCodes.push("discovery_model_loop_list_ok");
      } else if (executed.kind === "check") {
        // W8b / D20: dry-run checks are soft — never dig hard-fail.
        recordDiscoveryDryRunCheck({
          observation,
          reasonCodes,
          command: executed.command,
          ok,
          outputPreview: executed.outputText.slice(0, 240),
        });
        if (!ok) {
          lastGaps = [
            ...lastGaps.filter((g) => !g.startsWith("dry_run_failed:")),
            `dry_run_failed:${(executed.command ?? "check").slice(0, 80)}`,
          ].slice(0, 8);
        }
      }
    }

    const evidenceAfter = snapshotEvidence(observation, searches);
    if (evidenceGrew(evidenceBefore, evidenceAfter)) {
      idleTurns = 0;
    } else {
      idleTurns += 1;
    }

    const scored = keepDigging
      ? await scoreProgress({
          assess,
          llm: input.llm,
          objective: input.objective,
          observation,
          eventSink: input.eventSink,
          runId: input.runId,
          reasonCodes,
        })
      : undefined;
    if (scored) {
      lastProgress = scored.progress;
      lastGaps = scored.gaps;
    }

    const decision = decideDiscoveryDigAction({
      keepDigging,
      floorMet: isDiscoveryDigFloorMet(evidenceAfter, floor),
      evidence: evidenceAfter,
      modelSaidStop: false,
      idleTurns,
      floor,
      turnsUsed: modelTurns,
      maxModelTurns: limits.maxModelTurns,
      fileReads,
      maxFileReads: limits.maxFileReads,
      toolCalls,
      maxToolCalls: limits.maxToolCalls,
      searches,
      maxSearches: limits.maxSearches,
      llmProgress: lastProgress,
    });
    reasonCodes.push(decision.reasonCode);
    if (decision.action === "stop") {
      if (decision.reasonCode.endsWith("_cap")) stoppedForHardCap = true;
      break;
    }
    const preferReads =
      decision.reasonCode === "discovery_dig_idle_need_reads" ||
      evidenceAfter.productiveReads < floor.minProductiveReads ||
      (lastProgress != null &&
        (!lastProgress.readyToDraft ||
          lastProgress.progressPct < floor.readyProgressPct));
    if (preferReads) {
      preferFileReadsNext = true;
      messages.push({
        role: "user",
        content: renderDiscoveryDigNudge(floor, lastGaps, {
          preferFileReads: true,
        }),
      });
    }
  }

  if (modelTurns >= limits.maxModelTurns) {
    reasonCodes.push("discovery_model_loop_turn_cap");
    stoppedForHardCap = true;
  }

  // After hard cap or stagnation: one final LLM progress score for gaps + %.
  const needsPostCapAssess =
    keepDigging &&
    (stoppedForHardCap ||
      reasonCodes.includes("discovery_dig_stagnation_stop"));
  if (needsPostCapAssess) {
    const finalAssess = await assess({
      llm: input.llm,
      objective: input.objective,
      filesRead: observation.filesRead ?? [],
      searchHits: observation.searchHits ?? [],
      notes: observation.notes,
      afterHardCap: true,
    });
    reasonCodes.push(...finalAssess.reasonCodes);
    lastProgress = {
      progressPct: finalAssess.progressPct,
      readyToDraft: finalAssess.readyToDraft,
    };
    emitProgress(input.eventSink, input.runId, finalAssess);
    if (finalAssess.gaps.length > 0) {
      observation.notes = [
        ...(observation.notes ?? []),
        `discovery_progress_${finalAssess.progressPct}%: ${finalAssess.gaps.join(
          "; ",
        )}`.slice(0, 500),
      ].slice(0, 12);
    }
  }

  reasonCodes.push("discovery_model_loop_finished");

  return {
    observation,
    toolCalls,
    fileReads,
    searches,
    modelTurns,
    ...(lastProgress
      ? {
          progressPct: lastProgress.progressPct,
          readyToDraft: lastProgress.readyToDraft,
          gaps: lastGaps,
        }
      : {}),
    reasonCodes: [...new Set(reasonCodes)],
  };
}

async function scoreProgress(params: {
  assess: DiscoveryProgressAssessor;
  llm: LlmPort;
  objective: string;
  observation: DiscoveryObservation;
  eventSink?: RuntimeEventSink;
  runId?: string;
  reasonCodes: string[];
}): Promise<{ progress: DiscoveryLlmProgress; gaps: string[] } | undefined> {
  const assessment = await params.assess({
    llm: params.llm,
    objective: params.objective,
    filesRead: params.observation.filesRead ?? [],
    searchHits: params.observation.searchHits ?? [],
    notes: params.observation.notes,
  });
  params.reasonCodes.push(...assessment.reasonCodes);
  params.reasonCodes.push(`discovery_progress_${assessment.progressPct}`);
  emitProgress(params.eventSink, params.runId, assessment);
  return {
    progress: {
      progressPct: assessment.progressPct,
      readyToDraft: assessment.readyToDraft,
    },
    gaps: assessment.gaps,
  };
}

function emitProgress(
  sink: RuntimeEventSink | undefined,
  runId: string | undefined,
  assessment: DiscoveryProgressAssessment,
): void {
  pushRuntimeModelStreamEvent(sink, {
    runId: runId ?? "discovery",
    event: {
      type: "reasoning_delta",
      reasoning: formatDiscoveryProgressPreview(assessment),
    },
  });
}

function snapshotEvidence(
  observation: DiscoveryObservation,
  searches: number,
): { productiveReads: number; searches: number } {
  return {
    // Dig floors / idle use dig-loop provenance only — peeks do not count.
    productiveReads: countDigLoopReads(observation.filesRead ?? []),
    searches,
  };
}

function evidenceGrew(
  before: { productiveReads: number; searches: number },
  after: { productiveReads: number; searches: number },
): boolean {
  return (
    after.productiveReads > before.productiveReads ||
    after.searches > before.searches
  );
}

