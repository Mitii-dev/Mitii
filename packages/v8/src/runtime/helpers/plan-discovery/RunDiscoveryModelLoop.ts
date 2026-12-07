/**
 * Multi-turn readonly discovery loop (Agent-like research before drafting).
 * Uses planning LlmPort + RuntimeToolExecutorPort under the discovery budget.
 */

import type {
  LlmPort,
  ModelMessage,
  ModelToolCall,
} from "../../../modules/model-gateway";
import type { DiscoveryObservation } from "../../../modules/planning";
import type { DiscoveryPassBudget } from "../../../modules/window-budget";
import type { GrantSurface } from "../../tools/CheckToolAgainstGrant";
import type { RuntimeToolExecutorPort } from "../../ports/RuntimeToolExecutorPort";
import type { RuntimeEventSink } from "../events/RuntimeEventChannel";
import {
  pushRuntimeToolCompletedEvent,
  pushRuntimeToolStartedEvent,
} from "../events/PushRuntimeModelEvents";
import { discoveryToolDefinitions } from "./DiscoveryToolSchemas";
import { collectDiscoveryModelTurn } from "./CollectDiscoveryModelTurn";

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
  /** Force at least one tool round when no productive reads yet. */
  requireToolsFirst?: boolean;
  /** Live host stream — same tool_started/completed as Agent turn loop. */
  eventSink?: RuntimeEventSink;
  runId?: string;
};

export type RunDiscoveryModelLoopResult = {
  observation: DiscoveryObservation;
  toolCalls: number;
  fileReads: number;
  searches: number;
  modelTurns: number;
  reasonCodes: string[];
};

const DISCOVERY_SYSTEM = [
  "You are Mitii discovery research for Plan mode.",
  "Use readonly tools to inspect the repository before any plan is drafted.",
  "Read the files named in the ask, nearby tests/configs, and list relevant folders.",
  "Prefer read_file, glob_files, list_directory, and search_files.",
  "Do NOT write a plan, Change/Verify steps, or markdown checklists.",
  "When you have enough evidence to draft a concrete plan, stop calling tools.",
].join("\n");

export async function runDiscoveryModelLoop(
  input: RunDiscoveryModelLoopInput,
): Promise<RunDiscoveryModelLoopResult> {
  const tools = discoveryToolDefinitions(input.grant.allowedTools ?? []);
  const reasonCodes: string[] = ["discovery_model_loop_started"];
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

  let toolCalls = input.toolCalls;
  let fileReads = input.fileReads;
  let searches = input.searches;
  const observation: DiscoveryObservation = {
    ...input.observation,
    filesRead: [...(input.observation.filesRead ?? [])],
    searchHits: [...(input.observation.searchHits ?? [])],
    notes: [...(input.observation.notes ?? [])],
  };

  const seedPaths = (observation.filesRead ?? [])
    .map((file) => file.path)
    .slice(0, 12);
  const messages: ModelMessage[] = [
    { role: "system", content: DISCOVERY_SYSTEM },
    {
      role: "user",
      content: [
        `Objective:\n${input.objective}`,
        seedPaths.length > 0
          ? `Already peeked (do not re-read unless needed):\n${seedPaths.join("\n")}`
          : "No files peeked yet — start with paths named in the objective.",
        `Budget: up to ${input.budget.maxModelTurns} research turns, ${input.budget.maxFileReads} file reads, ${input.budget.maxSearches} searches.`,
        "Call tools now to gather evidence.",
      ].join("\n\n"),
    },
  ];

  let modelTurns = 0;
  let forcedOnce = false;

  for (let turn = 0; turn < input.budget.maxModelTurns; turn += 1) {
    if (toolCalls >= input.budget.maxToolCalls) {
      reasonCodes.push("discovery_model_loop_tool_cap");
      break;
    }
    if (fileReads >= input.budget.maxFileReads) {
      reasonCodes.push("discovery_model_loop_read_cap");
      break;
    }

    const needForce =
      Boolean(input.requireToolsFirst) &&
      !forcedOnce &&
      fileReads === 0 &&
      tools.length > 0;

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
    if (needForce) forcedOnce = true;

    const allowed = new Set(tools.map((tool) => tool.name));
    const calls = turnResult.toolCalls.filter((call) => allowed.has(call.name));

    if (calls.length === 0) {
      if (turnResult.content) {
        observation.notes = [
          ...(observation.notes ?? []),
          turnResult.content.slice(0, 500),
        ].slice(0, 12);
      }
      reasonCodes.push("discovery_model_loop_natural_stop");
      break;
    }

    messages.push({
      role: "assistant",
      content: turnResult.content || "",
      toolCalls: calls,
    });

    for (const call of calls) {
      if (toolCalls >= input.budget.maxToolCalls) break;
      const invocationId = call.id || `discovery_loop_${toolCalls + 1}`;
      const argSummary = summarizeToolArgs(call);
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
          ...(observation.filesRead ?? []).filter((f) => f.path !== executed.path),
          { path: executed.path, reason: "discovery_tool_read" },
        ];
        reasonCodes.push("discovery_model_loop_read_ok");
      } else if (executed.kind === "search") {
        searches += 1;
        if (executed.path) {
          observation.searchHits = [
            ...(observation.searchHits ?? []),
            { path: executed.path, reason: "discovery_model_search" },
          ].slice(0, 40);
        }
        reasonCodes.push("discovery_model_loop_search_ok");
      } else if (executed.kind === "list" && executed.path) {
        observation.notes = [
          ...(observation.notes ?? []),
          `listed:${executed.path}`,
        ].slice(0, 12);
        reasonCodes.push("discovery_model_loop_list_ok");
      }
    }
  }

  if (modelTurns >= input.budget.maxModelTurns) {
    reasonCodes.push("discovery_model_loop_turn_cap");
  }
  reasonCodes.push("discovery_model_loop_finished");

  return {
    observation,
    toolCalls,
    fileReads,
    searches,
    modelTurns,
    reasonCodes: [...new Set(reasonCodes)],
  };
}

async function executeDiscoveryTool(params: {
  call: ModelToolCall;
  tools: RuntimeToolExecutorPort;
  grant: GrantSurface;
  invocationId: string;
}): Promise<{
  kind: "read" | "search" | "list" | "other";
  path?: string;
  outputText: string;
}> {
  let args: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(params.call.arguments) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      args = parsed as Record<string, unknown>;
    }
  } catch {
    args = {};
  }

  const result = await params.tools.execute({
    toolId: params.call.name,
    args,
    grant: params.grant,
    invocationId: params.invocationId,
  });

  const path =
    typeof args.path === "string"
      ? args.path
      : Array.isArray(args.paths) && typeof args.paths[0] === "string"
        ? args.paths[0]
        : undefined;

  const outputText = result.ok
    ? stringifyOutput(result.output)
    : `error:${result.reasonCode ?? "tool_failed"}`;

  if (
    params.call.name === "read_file" ||
    params.call.name === "read_many_files" ||
    params.call.name === "file_metadata"
  ) {
    return { kind: "read", path, outputText };
  }
  if (
    params.call.name === "search_files" ||
    params.call.name === "structural_search" ||
    params.call.name === "glob_files"
  ) {
    return { kind: "search", path, outputText };
  }
  if (
    params.call.name === "list_directory" ||
    params.call.name === "directory_tree"
  ) {
    return { kind: "list", path, outputText };
  }
  return { kind: "other", path, outputText };
}

function stringifyOutput(value: unknown): string {
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function summarizeToolArgs(call: ModelToolCall): string {
  try {
    const parsed = JSON.parse(call.arguments) as Record<string, unknown>;
    const path =
      typeof parsed.path === "string"
        ? parsed.path
        : typeof parsed.pattern === "string"
          ? parsed.pattern
          : typeof parsed.query === "string"
            ? parsed.query
            : undefined;
    return path ? `${call.name} ${path}` : call.name;
  } catch {
    return call.name;
  }
}
