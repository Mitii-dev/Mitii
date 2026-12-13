/**
 * Mode × campaign CTA contract for all hosts.
 * Wraps resolveRunOffer so Ask/Plan/Agent never fork desk ownership locally.
 */

import type { TaskList } from "../../../modules/task-list";
import { isWeakSeededTaskList } from "../plan/DeriveTaskListAfterPlan";
import { resolveRunOffer, type RunOffer } from "./ResolveRunOffer";

export type CampaignEngineMode = "ask" | "plan" | "agent";

/** Host UI modes that map onto engine carry (database/review). */
export type CampaignUiMode = "database" | "review";

export type CampaignSurface = {
  /** Engine carry mode after uiMode mapping. */
  effectiveMode: CampaignEngineMode;
  /** Desk offer after mode gates (none in ask / plan execution). */
  offer: RunOffer;
  /** Show plan-follow strip with Continue for open campaign work. Leftover rows keep this off. */
  showPlanStripContinue: boolean;
  /** Show subtle Continue bar when strip is idle. */
  showContinueBar: boolean;
  /** Show Fix verification offer. */
  showVerifyRepair: boolean;
  /** Show Build for a pending approved plan. */
  showBuild: boolean;
  /** Host may persist / carry taskList into the next agent start. */
  allowPersistDesk: boolean;
  /** Host may hydrate taskList on start. */
  allowCarryDesk: boolean;
  /**
   * Show read-only plan follow strip while a plan is executing (or mid-run).
   * Never while the plan is merely pending approval/Build — ApprovalCard /
   * Build bar owns that surface (Cursor-like single panel).
   */
  showPlanFollowReadonly: boolean;
};

function mapEffectiveMode(input: {
  mode: CampaignEngineMode;
  uiMode?: CampaignUiMode | null;
  databaseReadwrite?: boolean;
}): CampaignEngineMode {
  if (input.uiMode === "review") return "ask";
  if (input.uiMode === "database") {
    return input.databaseReadwrite ? "agent" : "ask";
  }
  return input.mode;
}

const EMPTY_OFFER: RunOffer = { kind: "none", label: "", prompt: "" };

/**
 * Resolve which campaign CTAs a host may show for the current mode + desk.
 * Sticky pendingTaskList in Ask must yield no Continue / Fix / Build.
 */
export function resolveCampaignSurface(input: {
  mode: CampaignEngineMode;
  uiMode?: CampaignUiMode | null;
  /** When uiMode is database, true means readwrite → agent carry. */
  databaseReadwrite?: boolean;
  taskList?: TaskList | null;
  nextAction?: { kind?: string; prompt?: string } | null;
  /** True when a pending plan artifact is waiting to start. */
  hasPendingPlan?: boolean;
  /** True once campaign execution has begun (active/done rows or completed steps). */
  executionStarted?: boolean;
  busy?: boolean;
  /** Gate suspension that hides Build (plan approval card owns the turn). */
  suspensionKind?: string | null;
}): CampaignSurface {
  const effectiveMode = mapEffectiveMode(input);
  const busy = Boolean(input.busy);
  const hasPendingPlan = Boolean(input.hasPendingPlan);
  const executionStarted = Boolean(input.executionStarted);
  // Build is Plan→Agent handoff only after a ready plan — never during clarify/
  // approval / continue suspensions.
  const approvalBlocksBuild =
    input.suspensionKind === "plan_approval_required" ||
    input.suspensionKind === "clarification_required" ||
    input.suspensionKind === "continue_required";

  const rawOffer = resolveRunOffer({
    taskList: input.taskList,
    nextAction: input.nextAction,
  });

  if (effectiveMode === "ask") {
    return {
      effectiveMode,
      offer: EMPTY_OFFER,
      showPlanStripContinue: false,
      showContinueBar: false,
      showVerifyRepair: false,
      showBuild: false,
      allowPersistDesk: false,
      allowCarryDesk: false,
      showPlanFollowReadonly: false,
    };
  }

  if (effectiveMode === "plan") {
    const showBuild =
      !busy &&
      hasPendingPlan &&
      !executionStarted &&
      !approvalBlocksBuild;
    return {
      effectiveMode,
      offer: EMPTY_OFFER,
      showPlanStripContinue: false,
      showContinueBar: false,
      showVerifyRepair: false,
      showBuild,
      allowPersistDesk: false,
      allowCarryDesk: false,
      // Follow strip only while running / mid-execution — not stacked on
      // Plan-ready ApprovalCard or the idle Build bar.
      showPlanFollowReadonly: busy || executionStarted,
    };
  }

  // agent — leftover rows stay on the campaign. Continue is reserved for real walls.
  const showVerifyRepair =
    !busy && rawOffer.kind === "verify_repair";
  const hadContinueOffer =
    rawOffer.kind === "plan_continue" || rawOffer.kind === "subtle_continue";
  const discoveryDesk =
    input.taskList?.purpose === "discovery" ||
    input.taskList?.source === "discovery";
  const openDesk =
    !discoveryDesk &&
    !isWeakSeededTaskList(input.taskList ?? undefined) &&
    Boolean(
      input.taskList?.items.some(
        (item) => item.status === "pending" || item.status === "active",
      ),
    );
  const offer = hadContinueOffer ? EMPTY_OFFER : rawOffer;
  const showPlanStripContinue = false;
  const showContinueBar = false;
  const showBuild =
    !busy &&
    hasPendingPlan &&
    !executionStarted &&
    !approvalBlocksBuild &&
    !showVerifyRepair;

  return {
    effectiveMode,
    offer,
    showPlanStripContinue,
    showContinueBar,
    showVerifyRepair,
    showBuild,
    // Persist real campaign desks for Build → execute; path-dump/weak stay out.
    allowPersistDesk:
      offer.kind !== "none" || hasPendingPlan || hadContinueOffer || openDesk,
    allowCarryDesk: hasPendingPlan || hadContinueOffer || openDesk,
    showPlanFollowReadonly: false,
  };
}
