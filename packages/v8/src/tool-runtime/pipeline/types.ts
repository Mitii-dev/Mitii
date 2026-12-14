import type { ProcessOutputChunk } from "../contracts";
import type { SessionBudget } from "../internal/SessionBudget";
import type { ToolRegistry } from "../internal/ToolRegistry";
import type { ToolApprovalToken } from "../internal/mutation/assertApprovalSatisfied";
import type {
  ShadowAuthorizeResult,
  ShadowGrantAuthorizer,
} from "../internal/shadow/ShadowGrantAuthorizer";
import type {
  AdversaryEvaluateResult,
  AdversaryFailMode,
  ToolAdversaryPort,
} from "../internal/adversary";

export interface ToolExecuteOptions {
  signal?: AbortSignal;
  /** Live process output while a command runs. Observational only. */
  onOutput?: (chunk: ProcessOutputChunk) => void;
  /** When provided, tracks grant limits across calls. */
  budget?: SessionBudget;
  /** Satisfies grant.approvalMode for mutation tools. */
  approval?: ToolApprovalToken;
  /** Workspace-relative paths dirty before the agent mutation (user edits). */
  dirtyPaths?: readonly string[];
  /** Paths already mutated earlier in this run's transaction set. */
  alreadyMutatedPaths?: readonly string[];
  /**
   * Optional model-facing content budget (WindowPolicy.toolResultContentChars).
   * Forwarded into tool execution so read tools can window early.
   */
  maxContentChars?: number;
  /**
   * Optional shadow authorizer. Default is structural forbid-wins shadow
   * that logs disagreements without overriding ValidateGrant.
   */
  shadowAuthorizer?: ShadowGrantAuthorizer;
  /** When true, shadow Deny overrides primary grant allow (kill-switch). */
  enforceShadowAuthorization?: boolean;
  /** Receives shadow audit events (disagreement / cedar snapshot). */
  onShadowAuthorize?: (event: {
    toolName: string;
    primaryAllowed: boolean;
    shadow: ShadowAuthorizeResult;
    disagreed: boolean;
  }) => void;
  /**
 * Optional ToolAdversaryPort. Consulted after grant + shadow,
   * before approval. Restrict-only — never widens grants. Unset = no-op.
   */
  adversary?: ToolAdversaryPort;
  /** How to treat adversary errors. Default fail_closed. */
  adversaryFailMode?: AdversaryFailMode;
  /** Audit callback for adversary decisions. */
  onAdversary?: (event: {
    toolName: string;
    result: AdversaryEvaluateResult;
  }) => void;
  /**
   * Soft file-edit command guard for run_command (plan-mode defense).
   * run_readonly_command always applies the same heuristic.
   */
  softBlockMutatingCommands?: boolean;
}

export interface ToolRuntimePipelineOptions {
  /**
   * Tool catalog + executors. Defaults to built-in tools.
   * Pass a custom registry (or clone + register) to add tools without
   * modifying this pipeline.
   */
  registry?: ToolRegistry;
  /**
   * Default for apply_patch fuzzy recovery when a patch omits fuzzyMatch.
   * Hosts map mitii.tools.applyPatch.fuzzyMatch here (default false).
   */
  fuzzyMatchDefault?: boolean;
}

/** Timing anchors shared across preflight, execute, and result builders. */
export interface CallClock {
  startedAt: Date;
  startedMs: number;
}

export type { ToolApprovalToken };
