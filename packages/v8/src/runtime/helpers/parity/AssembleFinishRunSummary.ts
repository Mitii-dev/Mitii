/**
 * End-of-run LLM Summary gate — validates via run-summary module.
 * Skips cleanly when no model port or parse fails (no heuristic rewrite).
 */

import { composeRunSummaryWithLlm } from "../../../modules/run-summary";
import type { RunSummaryOutput } from "../../../modules/run-summary";
import type { RuntimeDependencies } from "../../ports/RuntimeDependencies";
import type { AgentVerifyEvidence } from "../task/SummarizeAgentVerifyEvidence";
import {
  formatRunSummaryMarkdown,
  mergeAnswerWithSummary,
} from "./FormatRunSummaryMarkdown";

export async function assembleFinishRunSummary(input: {
  mode: "ask" | "plan" | "agent";
  finishStatus: "completed" | "cancelled" | "suspended" | "failed" | "partially_completed";
  userGoal: string;
  route?: string;
  maximumWorkspaceEffect?: "read" | "write" | "none";
  changedFiles: readonly string[];
  toolInvocations: readonly {
    toolId: string;
    status: string;
    summary?: string;
    exitCode?: number;
  }[];
  agentEvidence?: AgentVerifyEvidence;
  openTitles: readonly string[];
  draftAnswer?: string;
  deps?: RuntimeDependencies;
  abortSignal?: AbortSignal;
}): Promise<{
  summaryMarkdown?: string;
  mergedAnswer?: string;
  reasonCodes: string[];
  summary?: RunSummaryOutput;
}> {
  if (input.finishStatus !== "completed") {
    return { reasonCodes: ["run_summary_skipped_not_completed"] };
  }
  if (input.mode === "ask" && !input.draftAnswer?.trim()) {
    return { reasonCodes: ["run_summary_skipped_ask_empty"] };
  }

  const model = input.deps?.model;
  const summary = await composeRunSummaryWithLlm({
    raw: {
      schemaVersion: 1,
      userGoal: input.userGoal.slice(0, 4000),
      mode: input.mode,
      ...(input.route ? { route: input.route } : {}),
      ...(input.maximumWorkspaceEffect
        ? { maximumWorkspaceEffect: input.maximumWorkspaceEffect }
        : {}),
      changedFiles: [...input.changedFiles].slice(0, 64),
      toolSummaries: input.toolInvocations.slice(0, 48).map((item) => ({
        toolId: item.toolId,
        status: item.status,
        ...(item.summary ? { summary: item.summary.slice(0, 500) } : {}),
        ...(typeof item.exitCode === "number"
          ? { exitCode: item.exitCode }
          : {}),
      })),
      ...(input.agentEvidence
        ? {
            verify: {
              note: input.agentEvidence.note.slice(0, 2000),
              command: input.agentEvidence.command.slice(0, 500),
              outcome: input.agentEvidence.outcome,
            },
          }
        : {}),
      openTitles: [...input.openTitles].slice(0, 12),
      ...(input.draftAnswer
        ? { draftAnswer: input.draftAnswer.slice(0, 12000) }
        : {}),
    },
    ...(model
      ? {
          model: {
            complete: async ({ system, user }) => {
              const response = await model.complete(
                {
                  messages: [
                    { role: "system", content: system },
                    { role: "user", content: user },
                  ],
                  tools: [],
                },
                {
                  ...(input.abortSignal
                    ? { abortSignal: input.abortSignal }
                    : {}),
                },
              );
              return response.text;
            },
          },
        }
      : {}),
  });

  if (summary.kind !== "summary") {
    return { reasonCodes: summary.reasonCodes, summary };
  }

  const summaryMarkdown = formatRunSummaryMarkdown(summary);
  return {
    summaryMarkdown,
    mergedAnswer: mergeAnswerWithSummary(input.draftAnswer, summaryMarkdown),
    reasonCodes: summary.reasonCodes,
    summary,
  };
}
