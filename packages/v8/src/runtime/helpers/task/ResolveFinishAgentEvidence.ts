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
}): AgentVerifyEvidence | undefined {
  const declared = input.plan
    ? collectDeclaredVerifyCommands(input.plan)
    : [];
  if (declared.length === 0) {
    return extractAgentVerifyEvidence(input.journal);
  }

  const score = scoreFinishVerifyEvidence({
    journal: input.journal,
    plan: input.plan,
    ...(input.changedFiles ? { changedFiles: input.changedFiles } : {}),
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
    return {
      note: `Could not run \`${score.environmentLimitedCommand}\` here (environment)`,
      outcome: "could_not_run",
      command: score.environmentLimitedCommand,
      scope: "broad",
    };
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
