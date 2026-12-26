/**
 * Stable identifiers for Decision Policy.
 */
export const DECISION_POLICY_SCHEMA_VERSION = 1 as const;

/** Stable route identifiers; compare against these instead of inline strings. */
export const EXECUTION_ROUTE = {
  /** Canonical merged answer (ex direct_answer + repository_answer). */
  ANSWER: "answer",
  /** @deprecated One-release shim — normalize to answer. */
  DIRECT_ANSWER: "direct_answer",
  /** @deprecated One-release shim — normalize to answer. */
  REPOSITORY_ANSWER: "repository_answer",
  CLARIFY: "clarify",
  DIAGNOSE: "diagnose",
  PLAN: "plan",
  EXECUTE: "execute",
} as const;

export const EXECUTION_ROUTES = [
  EXECUTION_ROUTE.ANSWER,
  EXECUTION_ROUTE.DIRECT_ANSWER,
  EXECUTION_ROUTE.REPOSITORY_ANSWER,
  EXECUTION_ROUTE.CLARIFY,
  EXECUTION_ROUTE.DIAGNOSE,
  EXECUTION_ROUTE.PLAN,
  EXECUTION_ROUTE.EXECUTE,
] as const;

/** Legacy answer aliases accepted on parse; emitters use ANSWER. */
export const LEGACY_ANSWER_ROUTES = [
  EXECUTION_ROUTE.DIRECT_ANSWER,
  EXECUTION_ROUTE.REPOSITORY_ANSWER,
] as const;

export const PLANNING_DEPTHS = ["none", "internal", "visible"] as const;

/**
 * Whether execute must pause for plan approval before mutation.
 * Orthogonal to planningDepth (which controls plan visibility/detail).
 */
export const PLAN_GATES = ["none", "required_before_execute"] as const;

export const RUN_DISPOSITIONS = [
  "continue",
  "clarification_required",
] as const;

export const WORKSPACE_EFFECTS = ["none", "read", "write"] as const;

export const TOOL_EFFECTS = [
  "workspace_read",
  "workspace_write",
  "process_execute",
  "network_access",
  "git_write",
  "external_write",
  "secret_use",
] as const;

export const APPROVAL_MODES = [
  "never",
  "when_required",
  "every_mutation",
] as const;

/** Most exact argv lists one tool grant may carry as user-approved commands. */
export const MAX_APPROVED_COMMANDS = 8;

export const VERIFICATION_EVIDENCE_KINDS = [
  "diagnostics",
  "tests",
  "typecheck",
  "lint",
  "build",
  "diff_review",
  /** Executed test/smoke evidence; typecheck/build alone does not satisfy it. */
  "behavior",
] as const;

export {
  CHANGE_IMPACT_TOOL_IDS,
  CODE_INTELLIGENCE_TOOL_IDS,
  DIAGNOSTICS_TOOL_IDS,
  GITHUB_MUTATION_TOOL_IDS,
  GIT_MUTATION_TOOL_IDS,
  MUTATION_TOOL_IDS,
  NETWORK_TOOL_IDS,
  OPT_IN_MUTATION_TOOL_IDS,
  PROCESS_TOOL_IDS,
  READ_ONLY_TOOL_IDS,
  TOOL_FAMILIES,
  WORKSPACE_MUTATION_TOOL_IDS,
  expandToolFamilies,
} from "./rules/tool-families";
export type { ToolFamilyId } from "./rules/tool-families";

export const DECISION_REASON_CODES = [
  "mode_ask_readonly",
  "mode_database_readonly",
  "mode_plan_only",
  "clarification_material",
  "diagnosis_readonly",
  "review_pipeline_required",
  "review_findings_structured",
  "simple_localized_no_visible_plan",
  "multi_file_internal_plan",
  "architecture_visible_plan",
  /** Greenfield / full-package implementation treated as architecture-scale work. */
  "large_implementation_visible_plan",
  /** Package/multi-file repair execute gets a visible plan + live checklist seed. */
  "broad_repair_visible_plan",
  /** Long structured execute briefs get an internal plan (length alone never forces repository_answer). */
  "long_prompt_internal_plan",
  /** Long structured execute briefs get a visible plan when the window can afford it. */
  "long_prompt_visible_plan",
  /**
   * Multi-deliverable / campaign-shaped Agent ask — force a visible plan so
   * execute does not silently run an internal skeleton.
   */
  "multi_outcome_campaign_visible_plan",
  /** Prompt/engine should prefer analyze_change_impact before shared-surface mutations. */
  "change_impact_recommended",
  /**
   * Host reported code-navigation capability status for grant/prompt honesty
   * (`available` | `degraded` | `unavailable`).
   */
  "code_navigation_available",
  "code_navigation_degraded",
  "code_navigation_unavailable",
  /** Host injected a DiagnosticsPort for Problems / language-service diagnostics. */
  "diagnostics_port_available",
  /** Execute route should capture scoped build/typecheck evidence before planning. */
  "preflight_build_recommended",
  /** Understanding risk was low but shared-scope repair elevated effective grant risk. */
  "shared_scope_risk_elevated",
  "explicit_plan_request",
  "plan_gate_none",
  "plan_gate_required",
  "high_risk_approval",
  "repository_context_required",
  "repository_state_degraded",
  "repository_state_unavailable",
  "prompt_injection_ignored",
  "direct_knowledge_answer",
  "repository_grounded_answer",
  "mutation_execute",
  /** Dialogue continuity: prior open work + act/steer stance → execute. */
  "continuity_bias_execute",
  /** Dialogue continuity: prior open work + pure question → answer. */
  "continuity_bias_answer",
  /** Prior answered Q&A; defer to normal plate for a new act ask. */
  "continuity_answered_defer_plate",
  /** Tool grant profile selected by BuildToolGrant (audit / debug). */
  "grant_profile_none",
  "grant_profile_network_only",
  "grant_profile_readonly",
  "grant_profile_research",
  "grant_profile_agent_execute",
  /** ScopeVerdict protectedPaths dual-written onto grant (S2-SCOPE). */
  "grant_protected_paths_applied",
  "grant_mutation_fence_applied",
  "grant_from_plate",
  /** Workspace-grounded bug report promoted to execute (may still be diagnose-first). */
  "workspace_bug_execute",
  /** Agent reported a runtime symptom (loading/hang) — diagnose with tools, not tool-less chat. */
  "workspace_symptom_diagnose",
  "mutation_budget_relaxed",
  "mutation_budget_standard",
  "mutation_budget_tight",
  "process_execution_granted",
  /** Write grant with git_write effect includes restore/clean/stash argv prefixes. */
  "git_write_command_prefixes",
  /**
   * User asked to fix DCO / Signed-off-by / rewrite commit metadata.
   * Prefer `git_signoff_range` over apply_patch on workflow files.
   */
  "vcs_history_rewrite",
  "verification_required",
  "verification_not_required",
  /** Agent/ask asked to run tests or inspect pass/fail — diagnose with process tools. */
  "verification_run_requested",
  "grant_narrowed",
  /** Read/write scopes expanded after path_out_of_scope or compiler errors. */
  "grant_expanded",
  /** Grant expansion included network access (fetch_url/fetch_docs/web_search). */
  "network_access_granted",
  /** A host policy (planApproval: never) suppressed a plan gate risk analysis required. */
  "plan_gate_suppressed_by_policy",
  /** The window-derived mutation budget further tightened the profile-selected budget. */
  "mutation_budget_window_clamped",
  /** Request originated from automation (cron, CI, webhook) rather than an interactive user. */
  "automation_origin",
  /** Request originated from an API client rather than an interactive user. */
  "api_origin",
  /**
   * Intake turnKind is a continuation (steer / follow_up / continue / recover),
   * not a fresh new request — prefer acting over re-clarifying.
   */
  "turn_continuation",
  /**
   * Unattended origin would have clarified; Decision Policy continued with the
   * best-effort non-clarify route instead of suspending for interactive input.
   */
  "automation_clarify_suppressed",
  /** High-confidence understanding preferred over looksLike heuristics. */
  "policy_facts_first",
  /** Safety heuristic overrode facts-first (e.g. pasted runtime dump). */
  "policy_facts_safety_override",
  /** Heuristic vs ballot conflict with material grant impact → clarify. */
  "policy_facts_heuristic_conflict_clarify",
  /**
   * Soft read-only / soft plan / soft dump heuristics lost to a ≥70% LLM
   * act/mutation ballot (same authority rule as SuperIntent; follow-ups too).
   */
  "policy_llm_authority_write",
  /**
   * RU Officer taskSize / planningHint drove plan-then-finish depth
   * (medium and large → visible; not route=plan).
   */
  "officer_task_size_plan",
  /**
   * Host attached MCP server(s) (`requiredMcpServerIds` / `@mcp:` / Database
   * mode). Tool-less direct_answer is upgraded to repository_answer so pinned
   * MCP tools stay available for follow-up queries.
   */
  "mcp_attach_required",
  /**
   * Small, clear agent-execute ask naming explicit file paths: plan and
   * discovery are skipped (planningDepth none) and the mutate loop runs from
   * the execution seed.
   */
  "fast_path_explicit_paths",
  /**
   * The ask names HTTP behavior, runnable scripts, or tests, so verification
   * prefers executed test/smoke evidence over compile-only evidence.
   */
  "verification_behavior_evidence_preferred",
  /**
   * Agent-mode explicit "create X" ask: a plan-labelled ballot is overridden so
   * the run executes and mutates instead of completing plan-only.
   */
  "agent_create_ask_execute",
] as const;

export const DECISION_POLICY_ERROR_CODES = [
  "invalid_input",
  "incompatible_understanding",
] as const;

export const MUTATION_TASK_INTENTS = [
  "bugfix",
  "feature",
  "refactor",
  "optimize",
  "scaffold",
  "migrate",
  "schema",
  "mock",
  "config",
  "dependency",
  "style",
  "format",
  "security",
  "test",
] as const;

export const DIAGNOSIS_TASK_INTENTS = [
  "diagnose",
  "trace",
  "audit",
  "review",
] as const;

export const ANSWER_TASK_INTENTS = ["question", "docs"] as const;

export type DecisionReasonCodeConst =
  (typeof DECISION_REASON_CODES)[number];

/**
 * Named accessors for frequently logged reason codes.
 * Full catalog remains {@link DECISION_REASON_CODES}.
 */
export const DECISION_REASON = {
  turnContinuation: "turn_continuation",
  grantNarrowed: "grant_narrowed",
  grantExpanded: "grant_expanded",
  mutationBudgetTight: "mutation_budget_tight",
} as const satisfies Record<string, DecisionReasonCodeConst>;

export const DECISION_POLICY_MESSAGES = {
  inputInvalid: "Decision Policy input failed schema validation.",
} as const;

/** Ordered flow stage names (decide path + logger). */
export const DECISION_POLICY_STAGES = {
  normalizeAndGuard: "1-normalize-and-guard",
  resolveRouteAndGate: "2-resolve-route-and-gate",
  compileGrantAndFences: "3-compile-grant-and-fences",
  emitDecisionAndTrace: "4-emit-decision-and-trace",
  /** @deprecated Prefer normalizeAndGuard */
  scanInjection: "1-normalize-and-guard",
  /** @deprecated Prefer resolveRouteAndGate */
  planRoute: "2-resolve-route-and-gate",
  /** @deprecated Prefer compileGrantAndFences */
  compileGrant: "3-compile-grant-and-fences",
  /** @deprecated Prefer compileGrantAndFences */
  clampInjection: "3-compile-grant-and-fences",
  /** @deprecated Prefer compileGrantAndFences */
  intersectSafety: "3-compile-grant-and-fences",
  /** @deprecated Prefer emitDecisionAndTrace */
  resolveContext: "4-emit-decision-and-trace",
  /** @deprecated Prefer emitDecisionAndTrace */
  finalizeDecision: "4-emit-decision-and-trace",
} as const;

export type DecisionPolicyStageName =
  (typeof DECISION_POLICY_STAGES)[keyof typeof DECISION_POLICY_STAGES];

