import type { PlanArtifact } from "../../../modules/planning";
import {
  commandLineSatisfies,
  verifyRunMeetsExpectation,
  type RecordedCommandRun,
  type TaskItem,
} from "../../../modules/task-list";
import {
  collectPhaseVerifyCommands,
  type DeclaredVerifyCommand,
} from "../task/ScoreFinishVerifyEvidence";

/**
 * Guidance for a verify claim with no passing evidence: name the active row's
 * command plus every other runnable command the phase declares that has not
 * passed yet, so the agent runs exactly those instead of exploring.
 */
export function verifyMissingGuidance(input: {
  item: TaskItem | undefined;
  commands: readonly RecordedCommandRun[];
  plan?: PlanArtifact;
  doneVerifyCommands?: readonly string[];
}): string {
  const { item, commands } = input;
  const declared = item?.verify?.trim();
  const others = otherMissingPhaseCommands(input);
  const othersNote =
    others.length > 0
      ? `The phase also declares, still without a passing run: ${others
          .map((entry) => `\`${entry.command}\` (${expectationText(entry)})`)
          .join("; ")}.`
      : "";
  if (!declared || /^check:/i.test(declared)) {
    return [
      "Run the verification command, then pass its exact command line in `verifiedBy`.",
      othersNote,
    ]
      .filter(Boolean)
      .join(" ");
  }
  const matched = runsFor(commands, declared);
  const expected = expectationText({
    command: declared,
    ...(typeof item?.expectedExit === "number"
      ? { expectedExit: item.expectedExit }
      : {}),
    ...(item?.expectOutput ? { expectOutput: item.expectOutput } : {}),
  });
  if (matched.length === 0) {
    return [
      `Run the declared verification command \`${declared}\` (${expected}), then pass its exact command line in \`verifiedBy\`.`,
      othersNote,
    ]
      .filter(Boolean)
      .join(" ");
  }
  const last = matched[matched.length - 1]!;
  const excerpt = (last.outputExcerpt ?? "").trim().slice(-180);
  const outputGap =
    item?.expectOutput &&
    last.exitCode === (item.expectedExit ?? 0) &&
    !(last.outputExcerpt ?? "").includes(item.expectOutput)
      ? `Exit ${last.exitCode} matched, but ${JSON.stringify(item.expectOutput)} is not in its output.`
      : "";
  return [
    `The declared command \`${declared}\` ran, but it did not meet ${expected}.`,
    outputGap,
    excerpt ? `Last recorded output: ${excerpt}` : "",
    othersNote,
    "Rerunning the same command with nothing changed gives the same result and will not be asked for again. Change the implementation first, then rerun that same command and report again, or report outcome `blocked`. Do not search engine files or paths outside the workspace.",
  ]
    .filter(Boolean)
    .join(" ");
}

function otherMissingPhaseCommands(input: {
  item: TaskItem | undefined;
  commands: readonly RecordedCommandRun[];
  plan?: PlanArtifact;
  doneVerifyCommands?: readonly string[];
}): DeclaredVerifyCommand[] {
  const phaseId = input.item?.phaseId;
  if (!input.plan || !phaseId) return [];
  const active = input.item?.verify?.trim();
  const done = input.doneVerifyCommands ?? [];
  return collectPhaseVerifyCommands(input.plan, phaseId).filter((entry) => {
    if (active && commandLineSatisfies(entry.command, active)) return false;
    if (done.some((line) => commandLineSatisfies(entry.command, line))) {
      return false;
    }
    return !runsFor(input.commands, entry.command).some((run) =>
      verifyRunMeetsExpectation({
        exitCode: run.exitCode,
        outputExcerpt: run.outputExcerpt,
        expectedExit: entry.expectedExit,
        expectOutput: entry.expectOutput,
      }),
    );
  });
}

function runsFor(
  commands: readonly RecordedCommandRun[],
  declared: string,
): RecordedCommandRun[] {
  return commands.filter((run) =>
    [run.commandLine, run.programLine]
      .filter((line): line is string => Boolean(line))
      .some((line) => commandLineSatisfies(line, declared)),
  );
}

function expectationText(entry: DeclaredVerifyCommand): string {
  return [
    `exit ${entry.expectedExit ?? 0}`,
    entry.expectOutput
      ? `output containing ${JSON.stringify(entry.expectOutput)}`
      : "",
  ]
    .filter(Boolean)
    .join(" and ");
}
