/** Approve, deny, clarify, continue and stop suspended runs. */

import { useEffect, useRef } from 'react';
import { buildChallengePlanPrompt } from '@mitii/ui-react';
import type { useChatThreadState } from './useChatThreadState.js';
import type { useRunResume } from './useRunResume.js';
import type { useComposerState } from './useComposerState.js';
import type { useRunSubmit } from './useRunSubmit.js';
import { resolvePlanApprovalAction } from '../resolvePlanApprovalAction.js';
import { shouldAutoApproveTool } from '../autoApprove.js';

export function useSuspensionActions(deps: Pick<
    ReturnType<typeof useChatThreadState>,
    | 'suspension'
    | 'busy'
    | 'setSuspension'
    | 'pendingPlanPath'
  > &
  Pick<
    ReturnType<typeof useRunResume>,
    'runResume'
  > &
  Pick<
    ReturnType<typeof useComposerState>,
    | 'approvalMode'
    | 'pendingAutoContinue'
    | 'setPendingAutoContinue'
    | 'mode'
    | 'setMode'
  > &
  Pick<
    ReturnType<typeof useRunSubmit>,
    'onSubmit'
  >) {
  const {
    suspension,
    busy,
    setSuspension,
    pendingPlanPath,
    runResume,
    approvalMode,
    pendingAutoContinue,
    setPendingAutoContinue,
    mode,
    setMode,
    onSubmit,
  } = deps;

  const onApproveSuspension = () => {
    if (!suspension) return;
    if (suspension.kind === 'plan_approval_required') {
      // Build → agent + approve. keep_plan_only is unused for the primary CTA;
      // PendingPlanBanner still covers history-restored plans.
      if (resolvePlanApprovalAction(mode) === 'keep_plan_only') {
        setSuspension(null);
        void runResume({
          runId: suspension.runId,
          planDecision: { decision: 'rejected' },
        });
        return;
      }
      setMode('agent');
      const savedPlanPath =
        suspension.savedPlanPath?.trim() || pendingPlanPath?.trim() || '';
      void runResume({
        runId: suspension.runId,
        // D21 — Build from plan/`getPhase` only; dig chat stays out of execute.
        // W9 — opt-in one bounded living revise if implement discovers new targets.
        planDecision: {
          decision: 'approved',
          clearContextOnBuild: true,
          livingPlanReviseEnabled: true,
        },
        ...(savedPlanPath ? { savedPlanPath } : {}),
      });
      return;
    }
    if (suspension.kind === 'grant_expansion_required') {
      const expansionId = suspension.grantExpansion?.expansionId;
      if (!expansionId) return;
      void runResume({
        runId: suspension.runId,
        grantExpansion: { expansionId, decision: 'approved' },
      });
      return;
    }
    const approvalId = suspension.approval?.approvalId;
    if (!approvalId) return;
    void runResume({
      runId: suspension.runId,
      approval: { approvalId, decision: 'approved' },
      approvalPreset: approvalMode,
    });
  };

  const onDenySuspension = () => {
    if (!suspension) return;
    if (suspension.kind === 'plan_approval_required') {
      // Keep the pending plan so the user can replan in chat or use Switch to Agent later.
      setSuspension(null);
      void runResume({
        runId: suspension.runId,
        planDecision: { decision: 'rejected' },
      });
      return;
    }
    if (suspension.kind === 'grant_expansion_required') {
      const expansionId = suspension.grantExpansion?.expansionId;
      if (!expansionId) return;
      void runResume({
        runId: suspension.runId,
        grantExpansion: { expansionId, decision: 'denied' },
      });
      return;
    }
    const approvalId = suspension.approval?.approvalId;
    if (!approvalId) return;
    void runResume({
      runId: suspension.runId,
      approval: { approvalId, decision: 'denied' },
      approvalPreset: approvalMode,
    });
  };

  const onClarifySuspension = (answer: string) => {
    if (!suspension || !answer.trim()) return;
    void runResume({
      runId: suspension.runId,
      clarificationAnswer: answer,
    });
  };

  const onContinueSuspension = (guidance?: string) => {
    if (!suspension) return;
    void runResume({
      runId: suspension.runId,
      continueDecision: {
        decision: 'continue',
        ...(guidance ? { guidance } : {}),
      },
    });
  };

  // Full access: approve pending tool calls, including when the picker was
  // widened mid-run and the approval card is already (or about to be) shown.
  const autoApprovedIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (busy || !shouldAutoApproveTool(suspension, approvalMode)) return;
    const approvalId = suspension.approval.approvalId;
    if (autoApprovedIdRef.current === approvalId) return;
    autoApprovedIdRef.current = approvalId;
    onApproveSuspension();
  }, [suspension, approvalMode, busy]);

  // Pilot: auto-Continue stall walls without flashing the ApprovalCard.
  useEffect(() => {
    if (!pendingAutoContinue) return;
    if (pendingAutoContinue.kind !== 'continue_required') return;
    if (busy) return;
    const runId = pendingAutoContinue.runId;
    setPendingAutoContinue(null);
    void runResume({
      runId,
      continueDecision: { decision: 'continue' },
    });
  }, [pendingAutoContinue, busy, runResume]);

  const onStopSuspension = () => {
    if (!suspension) return;
    if (suspension.kind === 'clarification_required') {
      setSuspension(null);
      return;
    }
    if (suspension.kind === 'grant_expansion_required') {
      onDenySuspension();
      return;
    }
    if (
      suspension.kind === 'approval_required' ||
      (suspension.approval &&
        suspension.kind !== 'plan_approval_required' &&
        suspension.kind !== 'continue_required')
    ) {
      onDenySuspension();
      return;
    }
    void runResume({
      runId: suspension.runId,
      continueDecision: { decision: 'stop' },
    });
  };

  /** G3 / D23 — reject Build suspend, then run a plan-mode challenge turn. */
  const onChallengeSuspension = () => {
    if (!suspension || suspension.kind !== 'plan_approval_required' || busy) {
      return;
    }
    const objective = suspension.plan?.objective;
    const runId = suspension.runId;
    setSuspension(null);
    setMode('plan');
    void runResume({
      runId,
      planDecision: { decision: 'rejected' },
    });
    void onSubmit({
      prompt: buildChallengePlanPrompt(objective),
      mode: 'plan',
    });
  };

  return {
    onApproveSuspension,
    onDenySuspension,
    onChallengeSuspension,
    onClarifySuspension,
    onContinueSuspension,
    onStopSuspension,
  };
}
