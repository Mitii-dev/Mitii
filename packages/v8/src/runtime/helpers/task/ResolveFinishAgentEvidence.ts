/**
 * Finish desk evidence. When a plan declared verify commands, those commands
 * own the outcome. An extra probe the agent ran afterwards must not seal a
 * repair desk over a declared pass, including an expected leftover failure.
 */

import type { PlanArtifact } from "../../../modules/planning";
import {
  collectDeclaredVerifyCommands,
  scoreFinishVerifyEvidence,
  type FinishVerifyJournalEntry,
} from "./ScoreFinishVerifyEvidence";
import {
  extractAgentVerifyEvidence,
  type AgentVerifyEvidence,
} from "./SummarizeAgentVerifyEvidence";

export function resolveFinishAgentEvidence(input: {
  journal: readonly FinishVerifyJournalEntry[];
  plan?: PlanArtifact;
  changedFiles?: readonly string[];
  environmentLimitedCommands?: readonly string[];
}): AgentVerifyEvidence | undefined {
  const declared = input.plan
    ? collectDeclaredVerifyCommands(input.plan)
    : [];
  const limited = input.environmentLimitedCommands?.[0];
  if (declared.length === 0) {
    const extracted = extractAgentVerifyEvidence(input.journal);
    if (!limited || extracted?.outcome === "failed") return extracted;
    return couldNotRun(limited);
  }

  const score = scoreFinishVerifyEvidence({
    journal: input.journal,
    plan: input.plan,
    ...(input.changedFiles ? { changedFiles: input.changedFiles } : {}),
    ...(input.environmentLimitedCommands
      ? { environmentLimitedCommands: input.environmentLimitedCommands }
      : {}),
  });
  if (score.failed) {
    const command = score.failedCommand ?? declared[declared.length - 1]!.command;
    return {
      note: `Failed via \`${command}\``,
      outcome: "failed",
      command,
      scope: "broad",
    };
  }
  if (score.environmentLimitedCommand) {
    return couldNotRun(score.environmentLimitedCommand);
  }
  if (score.unavailable) {
    return extractAgentVerifyEvidence(input.journal);
  }
  const command = declared[declared.length - 1]!.command;
  return {
    note: `Passed via \`${command}\``,
    outcome: "passed",
    command,
    exitCode: 0,
    scope: "broad",
  };
}

function couldNotRun(command: string): AgentVerifyEvidence {
  return {
    note: `Could not run \`${command}\` here (environment)`,
    outcome: "could_not_run",
    command,
    scope: "broad",
  };
}
