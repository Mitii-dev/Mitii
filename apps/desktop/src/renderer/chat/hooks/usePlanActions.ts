/** Execute or dismiss the pending plan. */

import { useCallback } from 'react';
import { resolveRunOffer } from '../../../shared/hostOffer.js';
import { postHistory } from '../../api.js';
import type { useChatThreadState } from './useChatThreadState.js';
import type { useComposerState } from './useComposerState.js';
import type { useRunSubmit } from './useRunSubmit.js';
import type { useEngineSnapshot } from '../../shell/hooks/useEngineSnapshot.js';
import { type HistoryThread } from '../chatTypes.js';

export function usePlanActions(deps: Pick<
    ReturnType<typeof useChatThreadState>,
    'pendingPlan' | 'busy' | 'pendingPlanStrategy' | 'pendingTaskList'
    | 'pendingNextActionPrompt' | 'setPendingPlan' | 'setPendingPlanPath'
    | 'setPendingPlanStrategy' | 'setPendingTaskList' | 'setCompletedPlanStepIds'
    | 'setPendingNextActionPrompt' | 'threadId' | 'setHistory'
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
  >) {
  const {
    pendingPlan,
    busy,
    pendingPlanStrategy,
    pendingTaskList,
    pendingNextActionPrompt,
    setPendingPlan,
    setPendingPlanPath,
    setPendingPlanStrategy,
    setPendingTaskList,
    setCompletedPlanStepIds,
    setPendingNextActionPrompt,
    threadId,
    setHistory,
    setMode,
    onSubmit,
    engine,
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
  ]);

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

  return {
    executePendingPlan,
    continueNextSlice,
    continueVerifyRepair,
    dismissPendingPlan,
    dismissVerifyRepair,
  };
}
