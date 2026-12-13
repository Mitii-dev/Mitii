import { buildTaskBrief, type TaskList } from "../../../modules/task-list";

export interface CarryTaskBriefContext {
  objective?: string;
  phaseName?: string;
  phaseIndex?: number;
  phaseCount?: number;
  phasePurpose?: string;
  planPath?: string;
  readPaths?: readonly string[];
  writtenPaths?: readonly string[];
  lastVerify?: string;
  rules?: readonly string[];
  constraints?: readonly string[];
  outOfScope?: readonly string[];
}

export interface CarryTaskBriefAllocation {
  modelCalls: number;
  toolCalls: number;
  loopIterations: number;
  startedAtMs?: number;
  limits: {
    maxModelCalls: number;
    maxToolCalls: number;
    maxLoopIterations: number;
    maxWallTimeMs?: number;
  };
}

function remainingWallMs(
  allocation: CarryTaskBriefAllocation,
  nowMs = Date.now(),
): number | undefined {
  if (
    typeof allocation.startedAtMs !== "number" ||
    typeof allocation.limits.maxWallTimeMs !== "number"
  ) {
    return undefined;
  }
  return Math.max(
    0,
    allocation.limits.maxWallTimeMs - (nowMs - allocation.startedAtMs),
  );
}

/** Carry the active brief as work text for the current turn. */
export function carryTaskBrief(
  taskList: TaskList | undefined,
  allocation?: CarryTaskBriefAllocation,
  nextPhase?: string,
  context?: CarryTaskBriefContext,
): string | undefined {
  const brief = buildTaskBrief(taskList);
  if (!brief) {
    return undefined;
  }
  const objective = context?.objective?.trim() || taskList?.title?.trim();
  const wallMs = allocation ? remainingWallMs(allocation) : undefined;
  const remainingAllocation = allocation
    ? `Remaining allocation: ${Math.max(0, allocation.limits.maxModelCalls - allocation.modelCalls)} model calls, ${Math.max(0, allocation.limits.maxToolCalls - allocation.toolCalls)} tool calls, ${Math.max(0, allocation.limits.maxLoopIterations - allocation.loopIterations)} loop iterations${
        wallMs !== undefined ? `, ${wallMs} ms wall time` : ""
      }.`
    : undefined;
  const remainingTitles = (taskList?.items ?? [])
    .filter((item) => item.status === "pending")
    .map((item) => item.title)
    .slice(0, 8);
  const previous = (taskList?.items ?? [])
    .filter((item) => item.status === "done")
    .map((item) =>
      item.write?.length
        ? `${item.title} (${item.write.slice(0, 4).join(", ")})`
        : item.title,
    )
    .slice(-4);
  const progress = (taskList?.items ?? [])
    .map((item) => `${item.id}:${item.status}`)
    .slice(0, 12);
  const blocked = (taskList?.items ?? [])
    .filter((item) => item.status === "blocked")
    .map((item) =>
      item.detail ? `${item.title}: ${item.detail}` : item.title,
    )
    .slice(0, 4);
  const alreadyRead = (context?.readPaths ?? []).map((path) => path.trim()).filter(Boolean).slice(0, 8);
  const alreadyWritten = (context?.writtenPaths ?? [])
    .map((path) => path.trim())
    .filter(Boolean)
    .slice(0, 8);
  const rules = (context?.rules ?? []).map((rule) => rule.trim()).filter(Boolean).slice(0, 8);
  const constraints = (context?.constraints ?? [])
    .map((rule) => rule.trim())
    .filter(Boolean)
    .slice(0, 8);
  const outOfScope = (context?.outOfScope ?? [])
    .map((rule) => rule.trim())
    .filter(Boolean)
    .slice(0, 8);
  const phaseLabel = context?.phaseName?.trim();
  const phaseIndex =
    typeof context?.phaseIndex === "number" && context.phaseIndex > 0
      ? context.phaseIndex
      : undefined;
  const phaseCount =
    typeof context?.phaseCount === "number" && context.phaseCount > 0
      ? context.phaseCount
      : undefined;
  return [
    objective ? `Objective: ${objective}` : undefined,
    phaseLabel
      ? `Phase: ${
          phaseIndex && phaseCount
            ? `${phaseIndex}/${phaseCount} `
            : ""
        }${phaseLabel}`
      : undefined,
    context?.phasePurpose?.trim()
      ? `Purpose: ${context.phasePurpose.trim()}`
      : undefined,
    context?.planPath?.trim() ? `Plan: ${context.planPath.trim()}` : undefined,
    rules.length > 0 ? `Rules: ${rules.join("; ")}` : undefined,
    constraints.length > 0 ? `Constraints: ${constraints.join("; ")}` : undefined,
    outOfScope.length > 0 ? `Out of scope: ${outOfScope.join("; ")}` : undefined,
    `Active task id: ${brief.id}`,
    `Active task: ${brief.title}`,
    brief.actionSummary ? `Action: ${brief.actionSummary}` : undefined,
    brief.doneWhen ? `Done when: ${brief.doneWhen}` : undefined,
    brief.verify ? `Verify: ${brief.verify}` : undefined,
    brief.write && brief.write.length > 0 ? `Write: ${brief.write.join(", ")}` : undefined,
    brief.likelyModify && brief.likelyModify.length > 0
      ? `Likely modify: ${brief.likelyModify.join(", ")}`
      : undefined,
    brief.mustRead && brief.mustRead.length > 0
      ? `Read: ${brief.mustRead.join(", ")}`
      : undefined,
    brief.affected && brief.affected.length > 0
      ? `Affected: ${brief.affected.join(", ")}`
      : undefined,
    alreadyRead.length > 0 ? `Already read: ${alreadyRead.join(", ")}` : undefined,
    alreadyWritten.length > 0
      ? `Already written: ${alreadyWritten.join(", ")}`
      : undefined,
    context?.lastVerify?.trim()
      ? `Last verify: ${context.lastVerify.trim()}`
      : undefined,
    blocked.length > 0 ? `Blocked: ${blocked.join("; ")}` : undefined,
    previous.length > 0 ? `Previous outcomes: ${previous.join("; ")}` : undefined,
    remainingTitles.length > 0
      ? `Remaining in this phase: ${remainingTitles.join("; ")}`
      : undefined,
    nextPhase ? `Next phase: ${nextPhase}` : undefined,
    progress.length > 0 ? `Progress: ${progress.join(", ")}` : undefined,
    "Stay on this phase. Write only the active brief paths until this phase is done.",
    remainingAllocation,
  ]
    .filter((line): line is string => Boolean(line))
    .join("\n");
}
