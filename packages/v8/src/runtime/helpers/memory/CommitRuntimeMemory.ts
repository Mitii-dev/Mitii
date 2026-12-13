import { commitMemoryOnFinish } from "../verify/CommitMemoryOnFinish";
import type { RuntimeMemoryCommitPort } from "../../ports/RuntimeMemoryCommitPort";
import { buildFinishMemoryContent } from "./BuildFinishMemoryContent";
import { realChangedFiles } from "./BuildEpisodeMemoryContent";
import { hashFocusFiles } from "./HashFocusFiles";

/** Thin finish-time memory commit sketch (full memory module still owns storage). */
export interface RuntimeMemoryCommitSketch {
  committed: boolean;
  factCount: number;
  memoryId?: string;
  reasonCodes: string[];
}

export interface CommitRuntimeMemoryParams {
  mode: "ask" | "plan" | "agent";
  status: "completed" | "cancelled" | "failed" | "suspended" | "partially_completed";
  route?: string;
  verify?: {
    ranVerify: boolean;
    invalidated: boolean;
    outcomeStatus?: string;
    repairPass?: number;
    summary?: string;
  };
  memoryEnabled?: boolean;
  /** When set, policy-allowed commits go through the memory module. */
  commitPort?: RuntimeMemoryCommitPort;
  objective?: string;
  answerSummary?: string;
  changedPaths?: readonly string[];
  commands?: readonly string[];
  phaseId?: string;
  phaseStatus?: string;
  workspaceId?: string;
  workspaceRoot?: string;
  projectId?: string;
  runId?: string;
  hadMutations?: boolean;
  completedPhases?: ReadonlyArray<{
    phaseId: string;
    files: readonly string[];
    outcomes: readonly string[];
    commands: readonly string[];
  }>;
  campaignComplete?: boolean;
}

/**
 * Default policy: agent execute success only; skip when verify invalidated.
 * Uses S12-MEM `commitMemoryOnFinish` for status/verify gates; optional
 * RuntimeMemoryCommitPort persists via modules/memory (S11-MEM).
 */
export function commitRuntimeMemory(
  params: CommitRuntimeMemoryParams,
): RuntimeMemoryCommitSketch {
  const gated = gateCommit(params);
  if (!gated.shouldCommit) {
    return {
      committed: false,
      factCount: 0,
      reasonCodes: gated.reasonCodes,
    };
  }
  return {
    committed: true,
    factCount: 1,
    reasonCodes: [...gated.reasonCodes, "memory_commit_shell"],
  };
}

/**
 * Async finish commit — policy then optional MemoryPipeline port.
 */
export async function commitRuntimeMemoryAsync(
  params: CommitRuntimeMemoryParams,
): Promise<RuntimeMemoryCommitSketch> {
  const gated = gateCommit(params);
  if (!gated.shouldCommit) {
    const unfinished =
      params.phaseStatus === "blocked" || params.phaseStatus === "paused";
    if (
      unfinished &&
      params.commitPort &&
      params.mode === "agent" &&
      params.verify?.invalidated !== true &&
      (params.completedPhases?.length ?? 0) > 0
    ) {
      return commitCompletedPhaseEpisodes(params, gated.reasonCodes);
    }
    return {
      committed: false,
      factCount: 0,
      reasonCodes: gated.reasonCodes,
    };
  }

  if (!params.commitPort) {
    return {
      committed: true,
      factCount: 1,
      reasonCodes: [...gated.reasonCodes, "memory_commit_shell"],
    };
  }

  const written = await commitCompletedPhaseEpisodes(params, gated.reasonCodes);
  let factCount = written.factCount;
  const phaseReasonCodes = written.reasonCodes;

  if (
    params.phaseStatus === "blocked" ||
    params.phaseStatus === "paused" ||
    params.status === "partially_completed"
  ) {
    return {
      committed: factCount > 0,
      factCount,
      reasonCodes: [
        ...phaseReasonCodes,
        "memory_commit_skipped_unfinished_phase",
      ],
    };
  }

  const files = realChangedFiles(params.changedPaths);
  const content = buildFinishMemoryContent({
    route: params.route,
    objective: params.objective,
    answerSummary: params.answerSummary,
    changedPaths: files,
    verifyStatus: params.verify?.outcomeStatus,
    phaseId: params.phaseId,
    phaseStatus: params.phaseStatus,
    commands: params.commands,
  });

  const fileHashes = await hashFocusFiles(
    params.workspaceRoot ?? params.workspaceId,
    files,
  );
  const result = await params.commitPort.commit({
    content,
    workspaceId: params.workspaceId,
    projectId: params.projectId,
    files,
    title: params.objective?.slice(0, 80),
    runId: params.runId,
    type: "fact",
    claimKey: params.phaseId
      ? `phase:${params.phaseId}`
      : `run:${params.runId ?? "finish"}`,
    tags: ["runtime_finish", "episode", params.route ?? "execute"].filter(Boolean),
    ...(fileHashes ? { applicability: { fileHashes } } : {}),
  });

  if (!result.ok) {
    return {
      committed: factCount > 0,
      factCount,
      reasonCodes: [...gated.reasonCodes, ...phaseReasonCodes, ...result.reasonCodes],
    };
  }

  factCount += 1;
  const reasonCodes = [
    ...gated.reasonCodes,
    ...phaseReasonCodes,
    "memory_commit_module",
    ...result.reasonCodes,
  ];

  if (params.campaignComplete && params.phaseId) {
    const runEpisode = await params.commitPort.commit({
      content: buildFinishMemoryContent({
        route: params.route,
        objective: params.objective,
        answerSummary: params.answerSummary,
        changedPaths: files,
        verifyStatus: params.verify?.outcomeStatus,
        phaseStatus: "done",
        commands: params.commands,
      }),
      workspaceId: params.workspaceId,
      projectId: params.projectId,
      files,
      title: params.objective?.slice(0, 80),
      runId: params.runId,
      type: "fact",
      claimKey: `run:${params.runId ?? "finish"}`,
      tags: ["runtime_finish", "episode", "campaign", params.route ?? "execute"],
      ...(fileHashes ? { applicability: { fileHashes } } : {}),
    });
    if (runEpisode.ok) factCount += 1;
    reasonCodes.push(...runEpisode.reasonCodes);
  }

  if (params.verify?.outcomeStatus === "passed" && files.length > 0) {
    const state = await params.commitPort.commit({
      content: `Verification baseline passed for ${files.slice(0, 4).join(", ")}.`,
      workspaceId: params.workspaceId,
      projectId: params.projectId,
      files,
      title: params.objective?.slice(0, 80),
      runId: params.runId,
      type: "fact",
      claimKey: "state:verify",
      tags: ["state", "verify"],
      ...(fileHashes ? { applicability: { fileHashes } } : {}),
    });
    if (state.ok) factCount += 1;
  }

  if (params.verify?.outcomeStatus === "passed" && files.length > 0) {
    const workflow = await params.commitPort.commit({
      content: `Verified sequence for ${files.slice(0, 4).join(", ")}.`,
      workspaceId: params.workspaceId,
      projectId: params.projectId,
      files,
      title: params.objective?.slice(0, 80),
      runId: params.runId,
      type: "workflow",
      claimKey: `workflow:verify:${params.phaseId ?? params.runId ?? "run"}`,
      tags: ["verified_sequence", params.route ?? "execute"],
    });
    if (workflow.ok) factCount += 1;
  }

  if (
    params.verify?.outcomeStatus === "passed" &&
    (params.verify.repairPass ?? 0) > 0
  ) {
    const pitfall = await params.commitPort.commit({
      content: `Later-fixed failure: ${params.verify.summary ?? params.objective ?? "verification"}`.slice(
        0,
        480,
      ),
      workspaceId: params.workspaceId,
      projectId: params.projectId,
      files,
      title: params.objective?.slice(0, 80),
      runId: params.runId,
      type: "bug",
      claimKey: `pitfall:verify:${params.phaseId ?? params.runId ?? "run"}`,
      tags: ["pitfall", "runtime_finish"],
    });
    if (pitfall.ok) factCount += 1;
  }

  return {
    committed: true,
    factCount,
    memoryId: result.memoryId,
    reasonCodes,
  };
}

async function commitCompletedPhaseEpisodes(
  params: CommitRuntimeMemoryParams,
  priorReasons: readonly string[],
): Promise<RuntimeMemoryCommitSketch> {
  if (!params.commitPort) {
    return { committed: false, factCount: 0, reasonCodes: [...priorReasons] };
  }
  let factCount = 0;
  const phaseReasonCodes: string[] = [];
  const currentPhaseWillCommit =
    params.phaseStatus !== "blocked" && params.phaseStatus !== "paused";
  for (const phase of params.completedPhases ?? []) {
    if (currentPhaseWillCommit && phase.phaseId === params.phaseId) continue;
    const files = realChangedFiles(phase.files);
    const content = buildFinishMemoryContent({
      route: params.route,
      objective: params.objective,
      answerSummary: phase.outcomes.join("; "),
      changedPaths: files,
      verifyStatus: params.verify?.outcomeStatus,
      phaseId: phase.phaseId,
      phaseStatus: "done",
      commands: phase.commands,
    });
    const fileHashes = await hashFocusFiles(
      params.workspaceRoot ?? params.workspaceId,
      files,
    );
    const committedPhase = await params.commitPort.commit({
      content,
      workspaceId: params.workspaceId,
      projectId: params.projectId,
      files,
      title: params.objective?.slice(0, 80),
      runId: params.runId,
      type: "fact",
      claimKey: `phase:${phase.phaseId}`,
      tags: ["runtime_finish", "episode", "phase", params.route ?? "execute"],
      ...(fileHashes ? { applicability: { fileHashes } } : {}),
    });
    if (committedPhase.ok) factCount += 1;
    phaseReasonCodes.push(...committedPhase.reasonCodes);
  }
  return {
    committed: factCount > 0,
    factCount,
    reasonCodes: [...priorReasons, ...phaseReasonCodes],
  };
}

function gateCommit(params: CommitRuntimeMemoryParams): {
  shouldCommit: boolean;
  reasonCodes: string[];
} {
  if (params.mode !== "agent") {
    return {
      shouldCommit: false,
      reasonCodes: ["memory_commit_skipped"],
    };
  }

  const executeLike =
    params.route === "execute" ||
    params.route === "agent_execute" ||
    params.route === undefined;

  if (!executeLike) {
    return {
      shouldCommit: false,
      reasonCodes: ["memory_commit_skipped_non_execute"],
    };
  }

  if (params.verify?.invalidated) {
    return {
      shouldCommit: false,
      reasonCodes: ["memory_commit_skipped_verify_invalidated"],
    };
  }

  return commitMemoryOnFinish({
    runStatus: params.status,
    verificationStatus: params.verify?.outcomeStatus,
    hadMutations: params.hadMutations !== false,
    memoryEnabled: params.memoryEnabled !== false,
  });
}
