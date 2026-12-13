/** Pure view-state derivations for the shell and chat panel. */

import type { useChatThreadState } from '../chat/hooks/useChatThreadState.js';
import type { useShellUiState } from '../shell/hooks/useShellUiState.js';
import type { useComposerState } from '../chat/hooks/useComposerState.js';
import type { useEngineSnapshot } from '../shell/hooks/useEngineSnapshot.js';
import { planArtifactToFollowView } from '../chat/planFollowView.js';
import { planFollowNeedsContinue } from '../chat/PlanFollowStrip.js';
import { resolveCampaignSurface } from '../../shared/hostOffer.js';

export function deriveViewState(deps: Pick<
    ReturnType<typeof useChatThreadState>,
    'history' | 'pendingPlan' | 'pendingPlanPath' | 'busy' | 'pendingTaskList' | 'completedPlanStepIds'
    | 'pendingPlanProgress'
    | 'messages' | 'reviewDismissed' | 'reviewFindings' | 'pendingNextActionPrompt'
    | 'pendingConverge' | 'pendingAskPlanHint' | 'suspension'
  > &
  Pick<
    ReturnType<typeof useShellUiState>,
    'view' | 'chatLayout' | 'workspaceSide'
  > &
  Pick<
    ReturnType<typeof useComposerState>,
    'mode' | 'dbAccess'
  > &
  Pick<
    ReturnType<typeof useEngineSnapshot>,
    'settings'
  >) {
  const {
    history,
    pendingPlan,
    pendingPlanPath,
    busy,
    pendingTaskList,
    completedPlanStepIds,
    pendingPlanProgress,
    messages,
    reviewDismissed,
    reviewFindings,
    pendingNextActionPrompt,
    pendingConverge,
    pendingAskPlanHint,
    suspension,
    view,
    chatLayout,
    workspaceSide,
    mode,
    dbAccess,
    settings,
  } = deps;

  const recentHistory = [...history]
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
    .slice(0, 5);

  const hasMoreHistory = history.length > 5;

  const inCodeMode = view === 'chat' && chatLayout === 'code';

  const showHistorySide = view === 'chat' && chatLayout === 'chat';

  const showActivityBar = inCodeMode || view === 'settings';

  /** Hide chat chrome in Code mode for extension sides — keep DOM mounted. */
  const hideCodeChat =
    chatLayout === 'code' &&
    (workspaceSide === 'mcp' ||
      workspaceSide === 'skills' ||
      workspaceSide === 'recipes');

  const settingsOpen = view === 'settings';

  const engineMode =
    mode === 'plan' || mode === 'agent' ? mode : 'ask';
  const uiMode =
    mode === 'database' ? ('database' as const) : undefined;

  // Rough executionStarted before surface (surface uses it for Build).
  const roughExecutionStarted = Boolean(
    pendingTaskList?.items.some(
      (item) => item.status === 'active' || item.status === 'done',
    ) ||
      (completedPlanStepIds && completedPlanStepIds.size > 0),
  );

  const surface = resolveCampaignSurface({
    mode: engineMode,
    ...(uiMode ? { uiMode } : {}),
    databaseReadwrite: dbAccess === 'readwrite',
    taskList: pendingTaskList,
    ...(pendingNextActionPrompt
      ? {
          nextAction: {
            kind: pendingNextActionPrompt.startsWith('Fix verification')
              ? 'verify_repair'
              : 'continue_checklist',
            prompt: pendingNextActionPrompt,
          },
        }
      : {}),
    hasPendingPlan: Boolean(pendingPlan),
    executionStarted: roughExecutionStarted,
    busy,
    suspensionKind: suspension?.kind ?? null,
  });

  const runOffer = surface.offer;
  const verifyRepairDesk = surface.showVerifyRepair;

  const rawPlanFollowView = planArtifactToFollowView(
    pendingPlan,
    busy && (surface.effectiveMode === 'plan' || surface.effectiveMode === 'agent'),
    // Ask / plan execution Continue must not paint sticky desks.
    surface.effectiveMode === 'agent' || surface.showPlanFollowReadonly
      ? pendingTaskList
      : null,
    completedPlanStepIds,
    pendingPlanPath,
    pendingPlanProgress,
  );

  // Plan mode: readonly follow only while executing. Agent: strip when busy /
  // Continue needed. Repair owns Fix — hide strip that would disagree.
  const followPausedOrBlocked = Boolean(
    rawPlanFollowView?.steps?.some(
      (step) => step.status === 'paused' || step.status === 'blocked',
    ),
  );
  let planFollowView =
    verifyRepairDesk || !rawPlanFollowView
      ? null
      : surface.showPlanFollowReadonly
        ? rawPlanFollowView
        : busy || followPausedOrBlocked
          ? rawPlanFollowView
          : null;

  // Ask never shows campaign strip even if a dormant desk remains in state.
  if (surface.effectiveMode === 'ask') {
    planFollowView = null;
  }

  // Cursor-like single panel: ApprovalCard owns plan-ready / clarify / continue.
  // Never stack a second "Plan ready" follow strip underneath it.
  if (
    suspension?.kind === 'plan_approval_required' ||
    suspension?.kind === 'clarification_required' ||
    suspension?.kind === 'continue_required'
  ) {
    planFollowView = null;
  }

  // Idle Build bar also owns the pending-plan CTA — hide the follow strip so
  // Plan-ready + Build don't paint as two stacked cards.
  if (surface.showBuild && !busy) {
    planFollowView = null;
  }

  // Cursor-like: file changes track the latest assistant turn only.
  const latestAssistant = [...messages]
    .reverse()
    .find((m) => m.role === 'assistant');

  const latestFileChanges =
    !latestAssistant ||
    reviewDismissed ||
    !(
      (latestAssistant.fileChanges?.totalCount ??
        latestAssistant.fileChanges?.files?.length ??
        0) > 0
    )
      ? undefined
      : latestAssistant.fileChanges;

  const latestReviewRunId =
    latestFileChanges?.runId ?? latestAssistant?.id;

  const latestAssistantWithChanges =
    latestFileChanges && latestAssistant ? latestAssistant : undefined;

  const latestFileChangeCount =
    latestFileChanges?.totalCount ?? latestFileChanges?.files.length ?? 0;

  const codeReviewEnabled = Boolean(
    settings.ui?.features?.codeReviewButton,
  );

  const activeReviewFindings =
    codeReviewEnabled && !reviewDismissed ? reviewFindings : [];

  const showComposerReview =
    latestFileChangeCount > 0 || activeReviewFindings.length > 0;

  const showOnboarding = settings.onboarding?.completed === false;

  const followNeedsContinue =
    surface.showPlanStripContinue &&
    planFollowNeedsContinue(planFollowView, busy);

  const showPendingPlanBuild = surface.showBuild;
  const showVerifyRepairOffer = surface.showVerifyRepair;
  // W10 — show after finish when desk/campaign closed (engine already skipped mid-run).
  const showConvergeOffer =
    Boolean(pendingConverge) &&
    !busy &&
    !showPendingPlanBuild &&
    suspension?.kind !== 'plan_approval_required' &&
    suspension?.kind !== 'continue_required';
  const showAskPlanHint =
    mode === 'ask' &&
    Boolean(pendingAskPlanHint) &&
    !busy &&
    !showPendingPlanBuild &&
    !showConvergeOffer &&
    !suspension;
  // Mutual exclusion: strip Continue owns mid-campaign; bar is fallback only.
  const showContinueSliceBar =
    surface.showContinueBar &&
    !followNeedsContinue &&
    !showVerifyRepairOffer &&
    !showConvergeOffer &&
    !showAskPlanHint;

  return {
    planFollowView,
    showPendingPlanBuild,
    followNeedsContinue,
    showComposerReview,
    activeReviewFindings,
    latestFileChanges,
    latestFileChangeCount,
    latestReviewRunId,
    latestAssistantWithChanges,
    showContinueSliceBar,
    showVerifyRepairOffer,
    showConvergeOffer,
    showAskPlanHint,
    runOffer,
    campaignSurface: surface,
    inCodeMode,
    recentHistory,
    hasMoreHistory,
    showHistorySide,
    showActivityBar,
    settingsOpen,
    hideCodeChat,
    codeReviewEnabled,
    showOnboarding,
  };
}
