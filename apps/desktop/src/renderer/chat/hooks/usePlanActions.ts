/** Execute or dismiss the pending plan. */

import { useCallback } from 'react';
import {
  buildAuditDiffAgainstPlanPrompt,
  buildChallengePlanPrompt,
  buildContinueFromConvergeGapsPrompt,
  buildFreshContextVerifierPrompt,
  buildResearchMorePrompt,
  buildReviewPlanInNewChatPrompt,
  buildSendSelectedTodosPrompt,
  buildSwitchToPlanPrompt,
  collectPlanWriteTargets,
  planReadinessGaps,
  shouldOfferResearchMore,
} from '@mitii/ui-react';
import { resolveRunOffer } from '../../../shared/hostOffer.js';
import { postHistory } from '../../api.js';
import type { useChatThreadState } from './useChatThreadState.js';
import type { useComposerState } from './useComposerState.js';
import type { useRunSubmit } from './useRunSubmit.js';
import type { useEngineSnapshot } from '../../shell/hooks/useEngineSnapshot.js';
import { type HistoryThread } from '../chatTypes.js';

export function usePlanActions(deps: Pick<
    ReturnType<typeof useChatThreadState>,
    'pendingPlan' | 'pendingPlanPath' | 'busy' | 'pendingPlanStrategy' | 'pendingTaskList'
    |     'pendingNextActionPrompt' | 'pendingConverge' | 'pendingAskPlanHint'
    | 'setPendingPlan'
    | 'setPendingPlanPath' | 'setPendingPlanStrategy' | 'setPendingTaskList'
    | 'setCompletedPlanStepIds' | 'setPendingNextActionPrompt'
    | 'setPendingConverge' | 'setPendingAskPlanHint' | 'threadId' | 'setHistory'
  > &
  Pick<
    ReturnType<typeof useComposerState>,
    'setMode'
  > &
  Pick<
    ReturnType<typeof useRunSubmit>,
    'onSubmit'
  > &
  Pick<
    ReturnType<typeof useEngineSnapshot>,
    'engine'
  > & {
    /** Multi-agent split: create a fresh thread before scoped Agent submit. */
    onNewChat?: () => Promise<void> | void;
    /** Optional working-tree paths for G9 Check vs plan. */
    changedPaths?: readonly string[];
  }) {
  const {
    pendingPlan,
    pendingPlanPath,
    busy,
    pendingPlanStrategy,
    pendingTaskList,
    pendingNextActionPrompt,
    pendingConverge,
    pendingAskPlanHint,
    setPendingPlan,
    setPendingPlanPath,
    setPendingPlanStrategy,
    setPendingTaskList,
    setCompletedPlanStepIds,
    setPendingNextActionPrompt,
    setPendingConverge,
    setPendingAskPlanHint,
    threadId,
    setHistory,
    setMode,
    onSubmit,
    engine,
    onNewChat,
    changedPaths,
  } = deps;

  const executePendingPlan = useCallback(() => {
    if (!pendingPlan || busy) return;
    setMode('agent');
    void onSubmit({
      prompt: `Implement the approved plan.\n\nObjective: ${pendingPlan.objective}`,
      mode: 'agent',
      approvedPlan: pendingPlan,
      approvedPlanStrategy: pendingPlanStrategy,
      taskList: pendingTaskList,
      clearPendingPlanAfter: true,
    });
  }, [
    busy,
    onSubmit,
    pendingPlan,
    pendingPlanStrategy,
    pendingTaskList,
    setMode,
  ]);

  /** G3 / D23 — staff-review the pending plan; stay in Plan (no Build). */
  const challengePendingPlan = useCallback(() => {
    if (!pendingPlan || busy) return;
    setMode('plan');
    void onSubmit({
      prompt: buildChallengePlanPrompt(pendingPlan.objective),
      mode: 'plan',
    });
  }, [busy, onSubmit, pendingPlan, setMode]);

  /** G6 — second-agent review in a fresh Ask chat (original Plan thread keeps Build). */
  const reviewPendingPlanInNewChat = useCallback(async () => {
    if (!pendingPlan || busy) return;
    const prompt = buildReviewPlanInNewChatPrompt({
      objective: pendingPlan.objective,
      ...(pendingPlanPath ? { savedPlanPath: pendingPlanPath } : {}),
    });
    const plan = pendingPlan;
    if (onNewChat) {
      await onNewChat();
    }
    setMode('ask');
    void onSubmit({
      prompt,
      mode: 'ask',
      approvedPlan: plan,
    });
  }, [busy, onNewChat, onSubmit, pendingPlan, pendingPlanPath, setMode]);

  /** G9 — audit working tree / known changes against plan write targets. */
  const auditPendingPlanVsWorkingTree = useCallback(
    (paths?: readonly string[]) => {
      if (!pendingPlan || busy) return;
      setMode('ask');
      void onSubmit({
        prompt: buildAuditDiffAgainstPlanPrompt({
          objective: pendingPlan.objective,
          ...(pendingPlanPath ? { savedPlanPath: pendingPlanPath } : {}),
          planTargets: collectPlanWriteTargets(pendingPlan),
          changedPaths: paths ?? changedPaths ?? [],
        }),
        mode: 'ask',
        approvedPlan: pendingPlan,
      });
    },
    [
      busy,
      changedPaths,
      onSubmit,
      pendingPlan,
      pendingPlanPath,
      setMode,
    ],
  );

  /** Host Research more — re-dig from readiness gaps; stay in Plan. */
  const researchMorePendingPlan = useCallback(() => {
    if (!pendingPlan || busy || !shouldOfferResearchMore(pendingPlan)) return;
    setMode('plan');
    void onSubmit({
      prompt: buildResearchMorePrompt({
        objective: pendingPlan.objective,
        gaps: planReadinessGaps(pendingPlan),
      }),
      mode: 'plan',
    });
  }, [busy, onSubmit, pendingPlan, setMode]);

  const continueNextSlice = useCallback(() => {
    if (busy) return;
    const offer = resolveRunOffer({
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
    });
    if (offer.kind !== 'plan_continue' && offer.kind !== 'subtle_continue') {
      return;
    }
    setMode('agent');
    void onSubmit({
      prompt: offer.prompt,
      mode: 'agent',
      ...(pendingPlan ? { approvedPlan: pendingPlan } : {}),
      ...(pendingPlanStrategy
        ? { approvedPlanStrategy: pendingPlanStrategy }
        : {}),
      ...(pendingTaskList ? { taskList: pendingTaskList } : {}),
    });
  }, [
    busy,
    onSubmit,
    pendingNextActionPrompt,
    pendingPlan,
    pendingPlanStrategy,
    pendingTaskList,
    setMode,
  ]);

  const continueVerifyRepair = useCallback(() => {
    if (busy) return;
    const offer = resolveRunOffer({
      taskList: pendingTaskList,
      ...(pendingNextActionPrompt
        ? {
            nextAction: {
              kind: 'verify_repair',
              prompt: pendingNextActionPrompt,
            },
          }
        : {}),
    });
    if (offer.kind !== 'verify_repair') return;
    setMode('agent');
    void onSubmit({
      prompt: offer.prompt,
      mode: 'agent',
      ...(pendingPlan ? { approvedPlan: pendingPlan } : {}),
      ...(pendingPlanStrategy
        ? { approvedPlanStrategy: pendingPlanStrategy }
        : {}),
      ...(pendingTaskList ? { taskList: pendingTaskList } : {}),
    });
  }, [
    busy,
    onSubmit,
    pendingNextActionPrompt,
    pendingPlan,
    pendingPlanStrategy,
    pendingTaskList,
    setMode,
  ]);

  const dismissPendingPlan = useCallback(() => {
    setPendingPlan(null);
    setPendingPlanPath(null);
    setPendingPlanStrategy(null);
    setPendingTaskList(null);
    setCompletedPlanStepIds(new Set());
    setPendingNextActionPrompt(null);
    if (!engine || !threadId) return;
    void postHistory({
      ...engine,
      body: {
        action: 'save',
        threadId,
        clearPendingPlan: true,
      },
    }).then((store) => {
      setHistory(store.threads as HistoryThread[]);
    });
  }, [engine, threadId]);

  const dismissVerifyRepair = useCallback(() => {
    setPendingTaskList(null);
    setPendingNextActionPrompt(null);
  }, [setPendingNextActionPrompt, setPendingTaskList]);

  /** W10 — continue Agent from converge suggested gaps (no auto Steer). */
  const continueFromConvergeGaps = useCallback(() => {
    if (!pendingConverge || pendingConverge.status !== 'gaps' || busy) return;
    const prompt = buildContinueFromConvergeGapsPrompt(pendingConverge);
    setPendingConverge(null);
    setMode('agent');
    void onSubmit({
      prompt,
      mode: 'agent',
      ...(pendingPlan ? { approvedPlan: pendingPlan } : {}),
      ...(pendingPlanStrategy
        ? { approvedPlanStrategy: pendingPlanStrategy }
        : {}),
      ...(pendingTaskList ? { taskList: pendingTaskList } : {}),
    });
  }, [
    busy,
    onSubmit,
    pendingConverge,
    pendingPlan,
    pendingPlanStrategy,
    pendingTaskList,
    setMode,
    setPendingConverge,
  ]);

  /** G11 — fresh-context adversarial review from converge evidence. */
  const adversarialReviewFromConverge = useCallback(() => {
    if (!pendingConverge || busy) return;
    const prompt = buildFreshContextVerifierPrompt({
      offer: pendingConverge,
      objective: pendingPlan?.objective,
    });
    setPendingConverge(null);
    setMode('agent');
    void onSubmit({
      prompt,
      mode: 'agent',
      ...(pendingPlan ? { approvedPlan: pendingPlan } : {}),
      ...(pendingPlanStrategy
        ? { approvedPlanStrategy: pendingPlanStrategy }
        : {}),
      ...(pendingTaskList ? { taskList: pendingTaskList } : {}),
    });
  }, [
    busy,
    onSubmit,
    pendingConverge,
    pendingPlan,
    pendingPlanStrategy,
    pendingTaskList,
    setMode,
    setPendingConverge,
  ]);

  const dismissConverge = useCallback(() => {
    setPendingConverge(null);
  }, [setPendingConverge]);

  /** Ask-mode planning hint — re-run the ask in Plan mode. */
  const acceptAskPlanHint = useCallback(() => {
    if (!pendingAskPlanHint || busy) return;
    const prompt = buildSwitchToPlanPrompt(pendingAskPlanHint);
    setPendingAskPlanHint(null);
    setMode('plan');
    void onSubmit({ prompt, mode: 'plan' });
  }, [busy, onSubmit, pendingAskPlanHint, setMode, setPendingAskPlanHint]);

  const dismissAskPlanHint = useCallback(() => {
    setPendingAskPlanHint(null);
  }, [setPendingAskPlanHint]);

  /**
   * Multi-agent todo split — new Agent chat scoped to selected follow steps.
   * Captures plan before onNewChat clears pending state.
   */
  const sendSelectedTodosToNewAgent = useCallback(
    async (steps: { title: string; detail?: string }[]) => {
      if (busy || steps.length === 0) return;
      const prompt = buildSendSelectedTodosPrompt({
        objective: pendingPlan?.objective,
        steps,
      });
      const plan = pendingPlan;
      const strategy = pendingPlanStrategy;
      const desk = pendingTaskList;
      if (onNewChat) {
        await onNewChat();
      }
      setMode('agent');
      void onSubmit({
        prompt,
        mode: 'agent',
        ...(plan ? { approvedPlan: plan } : {}),
        ...(strategy ? { approvedPlanStrategy: strategy } : {}),
        ...(desk ? { taskList: desk } : {}),
      });
    },
    [
      busy,
      onNewChat,
      onSubmit,
      pendingPlan,
      pendingPlanStrategy,
      pendingTaskList,
      setMode,
    ],
  );

  return {
    executePendingPlan,
    challengePendingPlan,
    reviewPendingPlanInNewChat,
    auditPendingPlanVsWorkingTree,
    researchMorePendingPlan,
    continueNextSlice,
    continueVerifyRepair,
    continueFromConvergeGaps,
    adversarialReviewFromConverge,
    sendSelectedTodosToNewAgent,
    acceptAskPlanHint,
    dismissAskPlanHint,
    dismissPendingPlan,
    dismissVerifyRepair,
    dismissConverge,
  };
}
