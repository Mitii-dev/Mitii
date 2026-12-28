import {
  dropPlanExpectOutputFor,
  expectOutputWrittenByPlan,
  type PlanArtifact,
} from "../../../modules/planning";
import {
  commandLineSatisfies,
  expectedVerifyExit,
  latestDeclaredRun,
  type RecordedCommandRun,
  type TaskItem,
  type TaskList,
} from "../../../modules/task-list";
import type { EvidenceStore } from "../task/ActiveTaskEvidence";

/** Store slice remembering the declared run a verify rejection was judged on. */
export const VERIFY_RERUN_SLICE = "verifyRerun" as const;

export const SETTLE_VERIFY_IDENTICAL_RERUN = "settle_verify_identical_rerun";

export interface VerifyRerunRecord {
  taskId: string;
  /** Exit code, output, and mutation count of the judged run. */
  signature: string;
  /** Recorded runs of the declared command at that rejection. */
  declaredRuns: number;
}

export type IdenticalVerifyRerunDecision =
  /** Not an identical rerun: reject as usual (the guidance explains the gap). */
  | { kind: "explain" }
  /** Same exit as expected; the expected text was never seen anywhere: exit code proves it. */
  | { kind: "accept_on_exit"; command: string; expectOutput: string }
  /** Same result again with nothing changed: stop asking for the rerun. */
  | { kind: "block"; command: string };

const lines = (run: RecordedCommandRun): string[] =>
  [run.commandLine, run.programLine].filter((line): line is string => Boolean(line));

function signatureOf(run: RecordedCommandRun, mutationCount: number): string {
  const output = (run.outputExcerpt ?? "").replace(/\s+/g, " ").trim();
  return `${run.exitCode ?? "none"}\u0000${output}\u0000${mutationCount}`;
}

/**
 * Judge a `verify_missing` rejection of a row with a declared command. The
 * first rejection records the declared run it saw. When the next rejection
 * sees a newer run of that command with the same exit code and output and no
 * edit in between, asking again cannot help: accept on the exit code when the
 * expected text was never observed and no Change step writes it, otherwise
 * block the row.
 */
export function judgeIdenticalVerifyRerun(input: {
  store: EvidenceStore;
  item: TaskItem;
  commands: readonly RecordedCommandRun[];
  mutationCount: number;
  plan?: PlanArtifact;
}): IdenticalVerifyRerunDecision {
  const declared = input.item.verify?.trim();
  if (!declared) return { kind: "explain" };
  const latest = latestDeclaredRun(input.commands, declared, lines);
  if (!latest || latest.exitCode === null || latest.environmentDenied !== undefined) {
    return { kind: "explain" };
  }
  const declaredRuns = input.commands.filter((run) =>
    lines(run).some((line) => commandLineSatisfies(line, declared)),
  ).length;
  const signature = signatureOf(latest, input.mutationCount);
  const prior = input.store.getSlice<VerifyRerunRecord>(VERIFY_RERUN_SLICE);
  const identical =
    prior !== undefined &&
    prior.taskId === input.item.id &&
    prior.signature === signature &&
    declaredRuns > prior.declaredRuns;
  if (!identical) {
    input.store.setSlice(VERIFY_RERUN_SLICE, {
      taskId: input.item.id,
      signature,
      declaredRuns,
    } satisfies VerifyRerunRecord);
    return { kind: "explain" };
  }
  input.store.setSlice(VERIFY_RERUN_SLICE, undefined);
  const expectOutput = input.item.expectOutput?.trim();
  const exitMet = latest.exitCode === expectedVerifyExit(input.item.expectedExit);
  const seen =
    expectOutput !== undefined &&
    input.commands.some((run) => (run.outputExcerpt ?? "").includes(expectOutput));
  const written =
    expectOutput !== undefined &&
    input.plan !== undefined &&
    expectOutputWrittenByPlan(input.plan, expectOutput);
  if (exitMet && expectOutput && !seen && !written) {
    return { kind: "accept_on_exit", command: declared, expectOutput };
  }
  return { kind: "block", command: declared };
}

/**
 * Drop an unobserved expectation from the row and the plan, so settle and
 * finish both judge the declared command by its exit code.
 */
export function waiveUnobservedExpectation(input: {
  store: EvidenceStore;
  taskList: TaskList;
  taskId: string;
  command: string;
}): void {
  input.store.setSlice("taskList", {
    ...input.taskList,
    items: input.taskList.items.map((item) => {
      if (item.id !== input.taskId) return item;
      const { expectOutput: _expectOutput, ...rest } = item;
      return rest;
    }),
  } satisfies TaskList);
  const plan = input.store.getSlice<PlanArtifact>("planArtifact");
  if (plan) {
    input.store.setSlice(
      "planArtifact",
      dropPlanExpectOutputFor(plan, (verification) =>
        commandLineSatisfies(verification, input.command) ||
        commandLineSatisfies(input.command, verification),
      ),
    );
  }
}
