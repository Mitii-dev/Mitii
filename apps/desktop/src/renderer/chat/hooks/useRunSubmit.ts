/** Submit a prompt and stream the agent run. */

import { useCallback } from 'react';
import {
  createPromptId,
  type DesktopAgentMode,
} from '../../../shared/protocol.js';
import {
  type PlanArtifact,
  type PlanStrategyDecision,
  type TaskList,
  resolvePlanHandoff,
  resolvePlanStrategyHandoff,
} from '../../../shared/planFormat.js';
import { applyPlanPersistAfterRun } from './applyPlanPersistAfterRun.js';
import { postHistory, streamAttach, streamPrompt } from '../../api.js';
import { deriveLiveTokenBudgetPreview, shouldOfferAskPlanHint } from '@mitii/ui-core';
import { resolveEffectiveContextWindow } from '../../../shared/contextWindow.js';
import {
  buildConversationCarry,
  collectStructuredCarryFromThread,
} from '../../../shared/conversationCarry.js';
import { type DesktopShellSnapshot } from '../../../shared/bridge.js';
import {
  createStreamProgress,
  pingEngineHealth,
  runStreamWithReconnect,
} from '../streamReconnect.js';
import type { useComposerState } from './useComposerState.js';
import type { useEngineSnapshot } from '../../shell/hooks/useEngineSnapshot.js';
import type { useChatThreadState } from './useChatThreadState.js';
import type { useShellUiState } from '../../shell/hooks/useShellUiState.js';
import type { useRunAbort } from './useRunAbort.js';
import type { useFeedScroll } from './useFeedScroll.js';
import type { useEngineLifecycle } from '../../shell/hooks/useEngineLifecycle.js';
import type { useRunStream } from './useRunStream.js';
import type { useChatPersistence } from './useChatPersistence.js';
import {
  extractContinueOffer,
  stripContinueCtaFromAnswer,
} from '../../../shared/fileChanges.js';
import { type ChatMessage, type HistoryThread } from '../chatTypes.js';
import { nextNarrationAnchors } from '../narration.js';

export function useRunSubmit(deps: Pick<
    ReturnType<typeof useComposerState>,
    'input' | 'mode' | 'setPendingAutoContinue' | 'pilotAutoContinueStreakRef'
    | 'setInput' | 'pinnedPaths' | 'dbAccess' | 'approvalMode' | 'thoroughness'
    | 'pinnedSkillIds' | 'pinnedMcpIds'
  > &
  Pick<
    ReturnType<typeof useEngineSnapshot>,
    'snapshot' | 'needsModel' | 'setError' | 'settings' | 'engine'
  > &
  Pick<
    ReturnType<typeof useChatThreadState>,
    'busy' | 'setBusy' | 'runActiveRef' | 'setSuspension' | 'setReviewDismissed'
    | 'editorContext' | 'messages' | 'setMessages' | 'threadId' | 'setThreadId'
    | 'setHistory' | 'pendingPlan' | 'pendingPlanPath' | 'pendingPlanStrategy' | 'pendingTaskList'
    | 'setPendingPlan' | 'setPendingPlanPath' | 'setPendingPlanStrategy' | 'setPendingTaskList'
    | 'completedPlanStepIds' | 'setCompletedPlanStepIds'
    | 'setPendingNextActionPrompt' | 'setPendingAskPlanHint' | 'setTokenUsage'
  > &
  Pick<
    ReturnType<typeof useShellUiState>,
    'setView' | 'workspaceInvalidateSeq' | 'setWorkspaceInvalidate'
  > &
  Pick<
    ReturnType<typeof useRunAbort>,
    | 'beginRunAbort'
    | 'shouldIgnoreRunError'
    | 'runErrorMessage'
    | 'clearRunAbort'
    | 'rememberStreamId'
  > &
  Pick<
    ReturnType<typeof useFeedScroll>,
    'scrollToBottom'
  > &
  Pick<
    ReturnType<typeof useEngineLifecycle>,
    'ensureEngineReadyForPrompt' | 'ensureDatabaseAccessReady'
  > &
  Pick<
    ReturnType<typeof useRunStream>,
    'consumeStream' | 'resolveFileChanges' | 'snapshotDirtyPaths'
  > &
  Pick<
    ReturnType<typeof useChatPersistence>,
    'persistMessages'
  >) {
  const {
    input,
    mode,
    setPendingAutoContinue,
    pilotAutoContinueStreakRef,
    setInput,
    pinnedPaths,
    dbAccess,
    approvalMode,
    thoroughness,
    pinnedSkillIds,
    pinnedMcpIds,
    snapshot,
    needsModel,
    setError,
    settings,
    engine,
    busy,
    setBusy,
    runActiveRef,
    setSuspension,
    setReviewDismissed,
    editorContext,
    messages,
    setMessages,
    threadId,
    setThreadId,
    setHistory,
    pendingPlan,
    pendingPlanPath,
    pendingPlanStrategy,
    pendingTaskList,
    setPendingPlan,
    setPendingPlanPath,
    setPendingPlanStrategy,
    setPendingTaskList,
    completedPlanStepIds,
    setCompletedPlanStepIds,
    setPendingNextActionPrompt,
    setPendingAskPlanHint,
    setTokenUsage,
    setView,
    workspaceInvalidateSeq,
    setWorkspaceInvalidate,
    beginRunAbort,
    shouldIgnoreRunError,
    runErrorMessage,
    clearRunAbort,
    rememberStreamId,
    scrollToBottom,
    ensureEngineReadyForPrompt,
    ensureDatabaseAccessReady,
    consumeStream,
    resolveFileChanges,
    snapshotDirtyPaths,
    persistMessages,
  } = deps;

  const onSubmit = useCallback(async (override?: {
    prompt?: string;
    mode?: DesktopAgentMode;
    approvedPlan?: PlanArtifact;
    approvedPlanStrategy?: PlanStrategyDecision | null;
    taskList?: TaskList | null;
    clearPendingPlanAfter?: boolean;
  }) => {
    const prompt = (override?.prompt ?? input).trim();
    const runMode = override?.mode ?? mode;
    if (!prompt || !snapshot || busy) return;
    if (needsModel) {
      setError('Select a model in Settings, then Save.');
      setView('settings');
      return;
    }
    setBusy(true);
    runActiveRef.current = true;
    const signal = beginRunAbort();
    setError(null);
    setSuspension(null);
    setPendingAutoContinue(null);
    pilotAutoContinueStreakRef.current = 0;
    setReviewDismissed(false);
    if (!override?.prompt) setInput('');
    const runStartedAtMs = Date.now();
    const beforeDirtyPaths = await snapshotDirtyPaths();

    const autoPins: string[] = [];
    const toggles = settings.ui.contextToggles;
    if (toggles.editor && editorContext.activePath) {
      autoPins.push(editorContext.activePath);
    }
    if (toggles.openTabs) {
      for (const path of editorContext.openPaths) {
        if (!autoPins.includes(path)) autoPins.push(path);
      }
    } else if (
      toggles.editor &&
      editorContext.openPaths.length === 1 &&
      editorContext.openPaths[0] &&
      !autoPins.includes(editorContext.openPaths[0])
    ) {
      autoPins.push(editorContext.openPaths[0]);
    }
    const submitPinnedPaths = [
      ...pinnedPaths,
      ...autoPins.filter((p) => !pinnedPaths.includes(p)),
    ].slice(0, 32);

    const userId = `u_${Date.now()}`;
    const assistantId = `a_${Date.now()}`;
    const nextMessages: ChatMessage[] = [
      ...messages,
      { id: userId, role: 'user', text: prompt, mode: runMode },
      {
        id: assistantId,
        role: 'assistant',
        text: '',
        mode: runMode,
        activity: [],
        streaming: true,
      },
    ];
    setMessages(nextMessages);
    requestAnimationFrame(() => scrollToBottom(true));
    try {
      // Always refresh the live engine URL — model/settings saves restart the
      // process and chatting against a stale port looks like "unreachable".
      let promptEngine = engine;
      let promptSnapshot = snapshot;
      const ready = await ensureEngineReadyForPrompt();
      promptEngine = ready.engine;
      promptSnapshot = ready.snapshot;
      if (mode === 'database') {
        const dbReady = await ensureDatabaseAccessReady(dbAccess);
        promptEngine = dbReady.engine;
        promptSnapshot = dbReady.snapshot;
      }
      if (!promptEngine || !promptSnapshot) {
        throw new Error('Engine is not ready. Try again in a moment.');
      }

      let activeThread = threadId;
      if (!activeThread && promptEngine) {
        const created = await postHistory({
          ...promptEngine,
          body: { action: 'new', title: prompt.slice(0, 48) },
        });
        activeThread = created.activeThreadId;
        setThreadId(activeThread);
        setHistory(created.threads as HistoryThread[]);
      }

      const carryMode: 'ask' | 'plan' | 'agent' =
        runMode === 'database'
          ? dbAccess === 'readwrite'
            ? 'agent'
            : 'ask'
          : runMode === 'plan' || runMode === 'agent'
            ? runMode
            : 'ask';

      const approvedPlan =
        override?.approvedPlan ??
        resolvePlanHandoff({
          mode: carryMode,
          pendingPlan,
          message: prompt,
        });
      if (carryMode === 'agent' && pendingPlan && !approvedPlan) {
        setPendingPlan(null);
        setPendingPlanPath(null);
        setPendingPlanStrategy(null);
        setPendingTaskList(null);
        setCompletedPlanStepIds(new Set());
      }
      const approvedPlanStrategy =
        override && 'approvedPlanStrategy' in override
          ? override.approvedPlanStrategy ?? undefined
          : resolvePlanStrategyHandoff({
              mode: carryMode,
              pendingPlanStrategy,
            });
      const taskList =
        override && 'taskList' in override
          ? override.taskList ?? undefined
          : carryMode === 'agent'
            ? pendingTaskList ?? undefined
            : undefined;

      const provider = promptSnapshot.settings.provider;
      const carryBudget = deriveLiveTokenBudgetPreview({
        contextWindowTokens: resolveEffectiveContextWindow(
          typeof provider?.contextWindow === 'number'
            ? provider.contextWindow
            : 0,
          provider?.model ?? '',
          provider?.type,
        ),
      });
      const conversation = buildConversationCarry({
        messages: messages.map((m) => ({ role: m.role, text: m.text })),
        currentPrompt: prompt,
        mode: carryMode,
        structured:
          carryMode === 'agent'
            ? collectStructuredCarryFromThread({
                messages,
                pendingPlan: approvedPlan ?? pendingPlan,
                pendingTaskList: taskList ?? pendingTaskList,
              })
            : undefined,
        limits: {
          maxMessages: carryBudget.carryMaxMessages,
          maxCharsPerMessage: carryBudget.carryMaxCharsPerMessage,
        },
      });

      const streamId = createPromptId();
      rememberStreamId(streamId);
      const streamProgress = createStreamProgress(streamId);
      const streamOptions = {
        formatPlanAnswer: runMode === 'plan',
        persistDesk: carryMode === 'agent',
        progress: streamProgress,
        onStreamId: rememberStreamId,
      };
      const runPromptStream = (snap: DesktopShellSnapshot) =>
        consumeStream(
          streamPrompt({
            baseUrl: snap.engineBaseUrl,
            id: streamId,
            prompt,
            mode: runMode,
            model: snap.settings.provider.model,
            sessionId: activeThread,
            approvalPreset: approvalMode,
            thoroughness,
            ...(mode === 'database' ? { dbAccess } : {}),
            pinnedPaths: submitPinnedPaths,
            requiredSkillIds: pinnedSkillIds,
            requiredMcpServerIds: pinnedMcpIds,
            signal,
            ...(conversation.length > 0 ? { conversation } : {}),
            ...(approvedPlan ? { approvedPlan } : {}),
            ...(approvedPlanStrategy
              ? { approvedPlanStrategy }
              : {}),
            ...(taskList ? { taskList } : {}),
            ...(completedPlanStepIds.size > 0
              ? { completedPlanStepIds: [...completedPlanStepIds] }
              : {}),
            ...(runMode === 'plan' && pendingPlanPath
              ? { existingPlanMarkdownPath: pendingPlanPath }
              : {}),
            ...(pendingPlanPath ? { savedPlanPath: pendingPlanPath } : {}),
            ...(snap.authToken ? { token: snap.authToken } : {}),
          }),
          assistantId,
          streamOptions,
        );

      const streamResult = await runStreamWithReconnect({
        signal,
        progress: streamProgress,
        start: () => runPromptStream(promptSnapshot),
        attach: () =>
          consumeStream(
            streamAttach({
              baseUrl: promptSnapshot.engineBaseUrl,
              id: streamProgress.streamId ?? '',
              after: streamProgress.lines,
              signal,
              ...(promptSnapshot.authToken
                ? { token: promptSnapshot.authToken }
                : {}),
            }),
            assistantId,
            streamOptions,
          ),
        refreshEngine: async () => {
          await pingEngineHealth(promptSnapshot.engineBaseUrl);
        },
      });

      const {
        assistant,
        textAnchors: streamedAnchors,
        activity,
        suspension: nextSuspension,
        mutatedPaths,
        processMutation,
        tokenUsage: nextUsage,
        plan: resultPlan,
        planStrategy: resultPlanStrategy,
        taskList: resultTaskList,
        completedPlanStepIds: resultCompletedIds,
        nextActionPrompt: resultNextActionPrompt,
        pendingCount: resultPendingCount,
        status: resultStatus,
      } = streamResult;

      const resolvedChanges = await resolveFileChanges(mutatedPaths, {
        beforePaths: beforeDirtyPaths,
        sinceMs: runStartedAtMs,
        includeDirtyDelta:
          processMutation ||
          mutatedPaths.length > 0 ||
          beforeDirtyPaths.length > 0,
      });
      const fileChanges = resolvedChanges
        ? { ...resolvedChanges, runId: assistantId }
        : mutatedPaths.length > 0
          ? {
              runId: assistantId,
              files: mutatedPaths.map((path) => ({
                path,
                status: 'M' as const,
                additions: 0,
                deletions: 0,
              })),
              totalCount: mutatedPaths.length,
              totalAdditions: 0,
              totalDeletions: 0,
            }
          : undefined;
      if (
        mutatedPaths.length > 0 ||
        (fileChanges?.totalCount ?? fileChanges?.files.length ?? 0) > 0
      ) {
        workspaceInvalidateSeq.current += 1;
        setWorkspaceInvalidate({
          seq: workspaceInvalidateSeq.current,
          paths:
            mutatedPaths.length > 0
              ? mutatedPaths
              : (fileChanges?.files.map((file) => file.path) ?? []),
        });
      }

      const offerNextActionPrompt =
        resultNextActionPrompt ?? extractContinueOffer(assistant);
      const hasOpenSliceWorkPreview =
        Boolean(offerNextActionPrompt) ||
        (typeof resultPendingCount === 'number' && resultPendingCount > 0) ||
        Boolean(
          resultTaskList?.items.some(
            (item) => item.status === 'pending' || item.status === 'active',
          ),
        );
      let finalAssistant = hasOpenSliceWorkPreview
        ? stripContinueCtaFromAnswer(assistant)
        : assistant;
      if (!finalAssistant.trim() && !nextSuspension) {
        finalAssistant =
          'No reply from the model. Check Settings → Provider.';
      }
      const textAnchors = nextNarrationAnchors(
        assistant,
        streamedAnchors,
        finalAssistant,
        activity,
      );

      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                text: finalAssistant,
                textAnchors,
                activity,
                ...(fileChanges ? { fileChanges } : {}),
                streaming: false,
              }
            : m,
        ),
      );

      const planPersist = applyPlanPersistAfterRun({
        runMode,
        resultStatus,
        approvedPlan: Boolean(approvedPlan),
        clearPendingPlanAfter: override?.clearPendingPlanAfter,
        suspensionKind: nextSuspension?.kind,
        resultPlan,
        resultPlanStrategy,
        resultTaskList,
        resultCompletedIds,
        resultPendingCount,
        phaseStatus: undefined,
        offerNextActionPrompt,
        finalAssistant,
        setPendingPlan,
        setPendingPlanPath,
        setPendingPlanStrategy,
        setPendingTaskList,
        setCompletedPlanStepIds,
        setPendingNextActionPrompt,
      });

      await persistMessages(
        nextMessages.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                text: finalAssistant,
                ...(textAnchors ? { textAnchors } : {}),
                activity,
                ...(fileChanges ? { fileChanges } : {}),
                streaming: false,
              }
            : m,
        ),
        activeThread,
        nextUsage,
        planPersist,
      );

      // Ask-mode planning hint — complex ask → Switch to Plan (host-only).
      if (
        runMode === 'ask' &&
        !nextSuspension &&
        shouldOfferAskPlanHint({ mode: 'ask', prompt })
      ) {
        setPendingAskPlanHint(prompt);
      } else {
        setPendingAskPlanHint(null);
      }
    } catch (err) {
      if (!shouldIgnoreRunError(err, signal)) {
        setError(runErrorMessage(err));
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId ? { ...m, streaming: false } : m,
        ),
      );
      setTokenUsage((prev) => ({ ...prev, live: false }));
    } finally {
      clearRunAbort(signal);
      runActiveRef.current = false;
      setBusy(false);
    }
  }, [
    approvalMode,
    busy,
    consumeStream,
    dbAccess,
    editorContext,
    dbAccess,
    engine,
    ensureDatabaseAccessReady,
    ensureEngineReadyForPrompt,
    input,
    messages,
    mode,
    needsModel,
    pendingPlan,
    pendingPlanPath,
    pendingPlanStrategy,
    pendingTaskList,
    completedPlanStepIds,
    pinnedMcpIds,
    pinnedPaths,
    pinnedSkillIds,
    resolveFileChanges,
    snapshotDirtyPaths,
    scrollToBottom,
    setPendingAskPlanHint,
    settings.ui.contextToggles,
    snapshot,
    thoroughness,
    threadId,
  ]);

  return {
    onSubmit,
  };
}
