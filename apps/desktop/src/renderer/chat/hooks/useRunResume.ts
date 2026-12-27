/** Resume a suspended run after an approval or clarification. */

import { useCallback } from 'react';
import { type DesktopShellSnapshot } from '../../../shared/bridge.js';
import { createPromptId } from '../../../shared/protocol.js';
import { streamAttach, streamResume } from '../../api.js';
import {
  createStreamProgress,
  pingEngineHealth,
  runStreamWithReconnect,
} from '../streamReconnect.js';
import type { useEngineSnapshot } from '../../shell/hooks/useEngineSnapshot.js';
import type { useChatThreadState } from './useChatThreadState.js';
import type { useRunAbort } from './useRunAbort.js';
import type { useComposerState } from './useComposerState.js';
import type { useFeedScroll } from './useFeedScroll.js';
import type { useEngineLifecycle } from '../../shell/hooks/useEngineLifecycle.js';
import type { useRunStream } from './useRunStream.js';
import type { useShellUiState } from '../../shell/hooks/useShellUiState.js';
import type { useChatPersistence } from './useChatPersistence.js';
import type { PlanPersistAfterRun } from './applyPlanPersistAfterRun.js';
import {
  extractContinueOffer,
  stripContinueCtaFromAnswer,
} from '../../../shared/fileChanges.js';
import { unionFileChanges } from '../../../shared/unionFileChanges.js';
import { joinNarrationAnchors, nextNarrationAnchors } from '../narration.js';

export function useRunResume(deps: Pick<
    ReturnType<typeof useEngineSnapshot>,
    'snapshot' | 'setError'
  > &
  Pick<
    ReturnType<typeof useChatThreadState>,
    'busy' | 'setBusy' | 'runActiveRef' | 'setSuspension' | 'messages' | 'setMessages'
    | 'threadId' | 'setPendingPlan' | 'setPendingPlanPath' | 'setPendingPlanStrategy' | 'setPendingTaskList'
    | 'setCompletedPlanStepIds' | 'setPendingNextActionPrompt' | 'setTokenUsage'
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
    ReturnType<typeof useComposerState>,
    'mode' | 'approvalMode' | 'dbAccess'
  > &
  Pick<
    ReturnType<typeof useFeedScroll>,
    'scrollToBottom'
  > &
  Pick<
    ReturnType<typeof useEngineLifecycle>,
    'ensureEngineReadyForPrompt'
  > &
  Pick<
    ReturnType<typeof useRunStream>,
    'consumeStream' | 'resolveFileChanges' | 'snapshotDirtyPaths'
  > &
  Pick<
    ReturnType<typeof useShellUiState>,
    'workspaceInvalidateSeq' | 'setWorkspaceInvalidate'
  > &
  Pick<
    ReturnType<typeof useChatPersistence>,
    'persistMessages'
  >) {
  const {
    snapshot,
    setError,
    busy,
    setBusy,
    runActiveRef,
    setSuspension,
    messages,
    setMessages,
    threadId,
    setPendingPlan,
    setPendingPlanPath,
    setPendingPlanStrategy,
    setPendingTaskList,
    setCompletedPlanStepIds,
    setPendingNextActionPrompt,
    setTokenUsage,
    beginRunAbort,
    shouldIgnoreRunError,
    runErrorMessage,
    clearRunAbort,
    rememberStreamId,
    mode,
    approvalMode,
    dbAccess,
    scrollToBottom,
    ensureEngineReadyForPrompt,
    consumeStream,
    resolveFileChanges,
    snapshotDirtyPaths,
    workspaceInvalidateSeq,
    setWorkspaceInvalidate,
    persistMessages,
  } = deps;

  const runResume = useCallback(
    async (body: Record<string, unknown>) => {
      if (!snapshot || busy) return;
      setBusy(true);
      runActiveRef.current = true;
      const signal = beginRunAbort();
      setError(null);
      setSuspension(null);
      const runStartedAtMs = Date.now();
      const beforeDirtyPaths = await snapshotDirtyPaths();

      const existing = [...messages]
        .reverse()
        .find((m) => m.role === 'assistant');
      const assistantId = existing?.id ?? `a_${Date.now()}`;
      const priorText = existing?.text ?? '';
      const priorActivity = existing?.activity ?? [];
      const priorFileChanges = existing?.fileChanges;

      if (!existing) {
        setMessages((prev) => [
          ...prev,
          {
            id: assistantId,
            role: 'assistant',
            text: '',
            mode,
            activity: [],
            streaming: true,
          },
        ]);
      } else {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, streaming: true } : m,
          ),
        );
      }

      requestAnimationFrame(() => scrollToBottom(true));

      try {
        const ready = await ensureEngineReadyForPrompt();
        const streamId = createPromptId();
        rememberStreamId(streamId);
        const streamProgress = createStreamProgress(streamId);
        let resumeSnapshot = ready.snapshot;
        const resumeBody: Record<string, unknown> = {
          ...body,
          id: streamId,
          approvalPreset: approvalMode,
          ...(mode === 'database' ? { dbAccess } : {}),
          ...(threadId ? { sessionId: threadId } : {}),
        };
        const streamOptions = {
          persistDesk:
            mode === 'agent' ||
            (mode === 'database' && dbAccess === 'readwrite'),
          progress: streamProgress,
          onStreamId: rememberStreamId,
        };
        const runResumeStream = (snap: DesktopShellSnapshot) =>
          consumeStream(
            streamResume({
              baseUrl: snap.engineBaseUrl,
              mode,
              signal,
              ...(snap.authToken ? { token: snap.authToken } : {}),
              body: resumeBody,
            }),
            assistantId,
            streamOptions,
          );

        const streamResult = await runStreamWithReconnect({
          signal,
          progress: streamProgress,
          start: () => runResumeStream(resumeSnapshot),
          attach: () =>
            consumeStream(
              streamAttach({
                baseUrl: resumeSnapshot.engineBaseUrl,
                id: streamProgress.streamId ?? '',
                after: streamProgress.lines,
                signal,
                ...(resumeSnapshot.authToken
                  ? { token: resumeSnapshot.authToken }
                  : {}),
              }),
              assistantId,
              streamOptions,
            ),
          refreshEngine: async () => {
            await pingEngineHealth(resumeSnapshot.engineBaseUrl);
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

        const mergedActivity = [...priorActivity, ...activity];
        const resolvedChanges = await resolveFileChanges(mutatedPaths, {
          beforePaths: beforeDirtyPaths,
          sinceMs: runStartedAtMs,
          includeDirtyDelta:
            processMutation ||
            mutatedPaths.length > 0 ||
            beforeDirtyPaths.length > 0,
        });
        const resumeChanges = resolvedChanges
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
        const fileChanges = unionFileChanges(
          priorFileChanges,
          resumeChanges,
          assistantId,
        );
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
        const hasOpenSliceWork =
          Boolean(offerNextActionPrompt) ||
          (typeof resultPendingCount === 'number' && resultPendingCount > 0) ||
          Boolean(
            resultTaskList?.items.some(
              (item) => item.status === 'pending' || item.status === 'active',
            ),
          );
        const strippedAssistant = hasOpenSliceWork
          ? stripContinueCtaFromAnswer(assistant)
          : assistant;
        let finalAssistant = strippedAssistant.trim()
          ? priorText
            ? `${priorText}\n\n${strippedAssistant}`
            : strippedAssistant
          : priorText;
        let textAnchors = joinNarrationAnchors(
          { text: priorText, anchors: existing?.textAnchors, activity: priorActivity },
          {
            text: strippedAssistant,
            anchors: nextNarrationAnchors(
              assistant,
              streamedAnchors,
              strippedAssistant,
              activity,
            ),
          },
        );
        if (!finalAssistant.trim() && !nextSuspension) {
          finalAssistant =
            'No reply from the model. Check Settings → Provider.';
          textAnchors = undefined;
        }

        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  text: finalAssistant,
                  textAnchors,
                  activity: mergedActivity,
                  ...(fileChanges ? { fileChanges } : {}),
                  streaming: false,
                }
              : m,
          ),
        );

        let planPersist: PlanPersistAfterRun | undefined;
        if (resultCompletedIds?.length) {
          setCompletedPlanStepIds(new Set(resultCompletedIds));
        }
        if (offerNextActionPrompt) {
          setPendingNextActionPrompt(offerNextActionPrompt);
        } else if (!hasOpenSliceWork) {
          setPendingNextActionPrompt(null);
        }
        const finishedAgentCampaign =
          mode === 'agent' &&
          resultStatus === 'completed' &&
          !hasOpenSliceWork &&
          nextSuspension?.kind !== 'plan_approval_required';
        if (finishedAgentCampaign) {
          setPendingPlan(null);
          setPendingPlanPath(null);
          setPendingPlanStrategy(null);
          setPendingTaskList(null);
          setCompletedPlanStepIds(new Set());
          planPersist = { clearPendingPlan: true };
        } else if (resultPlan) {
          setPendingPlan(resultPlan);
          setPendingPlanStrategy(resultPlanStrategy ?? null);
          setPendingTaskList(resultTaskList ?? null);
          planPersist = {
            pendingPlan: resultPlan,
            pendingPlanStrategy: resultPlanStrategy ?? null,
            pendingTaskList: resultTaskList ?? null,
            ...(resultCompletedIds?.length
              ? { completedPlanStepIds: resultCompletedIds }
              : {}),
            ...(offerNextActionPrompt
              ? { pendingNextActionPrompt: offerNextActionPrompt }
              : hasOpenSliceWork
                ? {}
                : { pendingNextActionPrompt: null }),
          };
        } else if (hasOpenSliceWork) {
          if (resultTaskList) setPendingTaskList(resultTaskList);
          planPersist = {
            ...(resultTaskList ? { pendingTaskList: resultTaskList } : {}),
            ...(resultCompletedIds?.length
              ? { completedPlanStepIds: resultCompletedIds }
              : {}),
            ...(offerNextActionPrompt
              ? { pendingNextActionPrompt: offerNextActionPrompt }
              : {}),
          };
        }

        const withAssistant = existing
          ? messages.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    text: finalAssistant,
                    textAnchors,
                    activity: mergedActivity,
                    ...(fileChanges ? { fileChanges } : {}),
                    streaming: false,
                  }
                : m,
            )
          : [
              ...messages,
              {
                id: assistantId,
                role: 'assistant' as const,
                text: finalAssistant,
                ...(textAnchors ? { textAnchors } : {}),
                mode,
                activity: mergedActivity,
                ...(fileChanges ? { fileChanges } : {}),
                streaming: false,
              },
            ];
        await persistMessages(
          withAssistant,
          threadId,
          nextUsage,
          planPersist,
        );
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
    },
    [
      approvalMode,
      busy,
      consumeStream,
      dbAccess,
      ensureEngineReadyForPrompt,
      messages,
      mode,
      resolveFileChanges,
      snapshotDirtyPaths,
      scrollToBottom,
      snapshot,
      threadId,
    ],
  );

  return {
    runResume,
  };
}
