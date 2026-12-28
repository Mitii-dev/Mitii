/**
 * Planning thresholds — dimension-driven, not plan-type-driven.
 */
export const PLANNING_THRESHOLDS = {
  /** Risk at or above this forces approvalRequired on the artifact. */
  approvalRiskFloor: "high" as const,
  /** Scope at or above this prefers discovery-first phases. */
  discoveryScopeFloor: "package" as const,
  /** Complexity at or above this prefers multi-phase plans. */
  multiPhaseComplexityFloor: "moderate" as const,
} as const;

/**
 * Skill playbook / task-breakdown methodology lines.
 * These may bias planning behavior but must not become executable plan steps.
 * Keep generic — no host, language, or repo names.
 */
export const PLANNING_PROCESS_META_STEP =
  /restate the goal|constraints from the spec|identify dependencies and risky areas|produce ordered tasks|with acceptance criteria|small enough to verify independently|clear done check|order respects dependencies|you have a spec|task feels too large|when not to use|do not write code during planning|operate in read-only mode|need to be parallelized|communicate scope to a human|implementable units|break (?:it|the (?:task|work)|this) (?:down|into)/i;

/**
 * discover_and_plan's model draft call. Not a generic
 * light/full enrichment mode — strategy-specific drafting.
 *
 * Plan MD under `.mitii/plans` is the durable artifact: prefer enough
 * concrete Change+Verify steps for execute — do not shrink for brevity.
 */
export const DISCOVERED_PLAN_POLICY = {
  /** Soft schema ceiling (2 phases × planPhaseSchema.steps.max). */
  maxSteps: 32,
  maxRepoEntries: 40,
  maxDiagnostics: 16,
} as const;

/**
 * Path-list sizes on one plan step. A step whose `write` list is longer is
 * split into "(part k/n)" steps instead of dropping paths.
 */
export const PLAN_STEP_PATH_LIMITS = {
  write: 16,
  targetRefs: 32,
  mustRead: 8,
  /** Ceiling on one path list of a model draft step, before splitting. */
  draftPaths: 96,
} as const;

/**
 * Hop-1 working-set annotation for follow_evidence only.
 * Engine walks the graph; Planning only compiles these caps onto Change steps.
 */
export const PLANNING_WORKING_SET_POLICY = {
  maxMustRead: 5,
  maxLikelyModify: 5,
  maxAffected: 5,
  maximumHops: 1,
  maximumAffectedNodes: 8,
  maxReports: 16,
  /** Write files per diagnostic Change step. Engine may pass the window cap. */
  maxWritePerBatch: 7,
  /**
   * Diagnostic batches kept on the PlanArtifact. The live task list is
   * smaller; leftover batches stream in as earlier items complete.
   * Must stay within planPhaseSchema.steps.max (20).
   */
  maxBatchesOnPlan: 20,
  /** Cap Verify phase steps when commands / check kinds expand the matrix. */
  maxVerifySteps: 8,
  dependencyEdgeTypes: ["imports", "depends_on"] as const,
  dependentEdgeTypes: ["imports", "calls", "references"] as const,
} as const;

/** A declared verify command that runs a test suite. */
export const TEST_COMMAND = /\b(?:test|vitest|jest|mocha|node\s+--test)\b/i;

/** Package script names that run tests (`test`, `test:unit`, `unit:test`). */
export const TEST_SCRIPT_NAME = /(?:^|:)test(?:$|:)/i;

/** Prose-only files; changing only these never calls for a test run. */
export const DOCUMENT_FILE = /\.(?:md|mdx|txt|rst|adoc)$/i;

export {
  PACKAGE_MANAGER_MUTATIONS,
  type PackageManagerMutation,
} from "./packageManagerMutations";

export { PLAN_REJECTION_HINTS, PLAN_REJECTION_CONCRETE_HINT } from "./planRejectionHints";
