/** NDJSON stream consumption and file-change resolution. */

import { useCallback } from 'react';
import { type DesktopPromptStreamLine } from '../../../shared/protocol.js';
import {
  type DesktopActivityItem,
  runEventToActivity,
  appendActivity,
} from '../../../shared/activity.js';
import { type DesktopSuspension, extractSuspension } from '../../../shared/suspension.js';
import {
  type TokenUsageState,
  addTurnTokens,
  extractConvergeOffer,
} from '@mitii/ui-react';
import {
  type PlanArtifact,
  type PlanStrategyDecision,
  type TaskList,
  parseTaskList,
  extractPlanFromRunResult,
  resolvePlanDisplayText,
} from '../../../shared/planFormat.js';
import { breakdownFromPromptReady } from '../../../shared/contextUsage.js';
import {
  collectMutatedPathsFromEvent,
  isSuccessfulProcessMutationEvent,
  type DesktopFileChanges,
} from '../../../shared/fileChanges.js';
import {
  extractAssistantText,
  finalizeAssistantText,
  fetchFileChanges,
  fetchGitStatus,
} from '../../api.js';
import type { useChatThreadState } from './useChatThreadState.js';
import type { useComposerState } from './useComposerState.js';
import type { useShellUiState } from '../../shell/hooks/useShellUiState.js';
import type { useEngineSnapshot } from '../../shell/hooks/useEngineSnapshot.js';
import {
  isNarrationBoundary,
  joinAssistantDelta,
} from '../../../shared/extract-run-text.js';
import { extractTurnTokens, isToolCompleted } from '../turnTokens.js';
import { type StreamProgress } from '../streamReconnect.js';
import { nextNarrationAnchors, type NarrationAnchor } from '../narration.js';

export function useRunStream(deps: Pick<
    ReturnType<typeof useChatThreadState>,
    'tokenUsageRef' | 'setTokenUsage' | 'setMessages' | 'setPendingTaskList'
    | 'setCompletedPlanStepIds' | 'setPendingPlanProgress' | 'setSuspension' | 'setPendingPlan'
    | 'setPendingPlanPath' | 'setPendingPlanStrategy' | 'setPendingNextActionPrompt'
    | 'setPendingConverge'
  > &
  Pick<
    ReturnType<typeof useComposerState>,
    'pilotAutoContinueStreakRef' | 'approvalModeRef' | 'setPendingAutoContinue'
  > &
  Pick<
    ReturnType<typeof useShellUiState>,
    'workspaceInvalidateSeq' | 'setWorkspaceInvalidate'
  > &
  Pick<
    ReturnType<typeof useEngineSnapshot>,
    'engine'
  >) {
  const {
    tokenUsageRef,
    setTokenUsage,
    setMessages,
    setPendingTaskList,
    setCompletedPlanStepIds,
    setPendingPlanProgress,
    setSuspension,
    setPendingPlan,
    setPendingPlanPath,
    setPendingPlanStrategy,
    setPendingNextActionPrompt,
    setPendingConverge,
    pilotAutoContinueStreakRef,
    approvalModeRef,
    setPendingAutoContinue,
    workspaceInvalidateSeq,
    setWorkspaceInvalidate,
    engine,
  } = deps;

  const consumeStream = useCallback(
    async (
      lines: AsyncIterable<DesktopPromptStreamLine>,
      assistantId: string,
      options?: {
        formatPlanAnswer?: boolean;
        /** Only agent carry may refresh the sticky campaign desk. */
        persistDesk?: boolean;
        /** Live counters so a dropped stream can reattach without losing paint. */
        progress?: StreamProgress;
        onStreamId?: (id: string) => void;
      },
    ): Promise<{
      assistant: string;
      textAnchors?: NarrationAnchor[];
      activity: DesktopActivityItem[];
      suspension: DesktopSuspension | null;
      mutatedPaths: string[];
      processMutation: boolean;
      tokenUsage: TokenUsageState;
      plan?: PlanArtifact;
      planStrategy?: PlanStrategyDecision;
      taskList?: TaskList;
      completedPlanStepIds?: string[];
      nextActionPrompt?: string;
      pendingCount?: number;
      status?: string;
    }> => {
      let assistant = options?.progress?.assistant ?? '';
      let textAnchors = options?.progress?.textAnchors;
      let narrationBreak = false;
      let activity: DesktopActivityItem[] = [
        ...(options?.progress?.activity ?? []),
      ];
      let nextSuspension: DesktopSuspension | null = null;
      let resultPlan: PlanArtifact | undefined;
      let resultPlanStrategy: PlanStrategyDecision | undefined;
      let resultTaskList: TaskList | undefined;
      let resultCompletedIds: string[] | undefined;
      let resultNextActionPrompt: string | undefined;
      let resultPendingCount: number | undefined;
      let resultStatus: string | undefined;
      let sawResult = false;
      const mutated = new Set<string>();
      let processMutation = false;
      let usage: TokenUsageState = { ...tokenUsageRef.current, live: true };

      const pushUsage = (next: TokenUsageState) => {
        usage = next;
        tokenUsageRef.current = next;
        setTokenUsage(next);
      };

      // Paint live=true immediately — model_turn tokens only arrive after each
      // turn completes, so without this the meter stays stale until tab switch.
      pushUsage(usage);

      const paintAssistant = (snapshot: {
        text: string;
        activity: DesktopActivityItem[];
        streaming: boolean;
      }) => {
        if (options?.progress) {
          options.progress.assistant = snapshot.text;
          options.progress.activity = snapshot.activity;
          options.progress.textAnchors = textAnchors;
        }
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  text: snapshot.text,
                  textAnchors,
                  activity: snapshot.activity,
                  streaming: snapshot.streaming,
                }
              : m,
          ),
        );
      };

      const settleText = (next: string) => {
        textAnchors = nextNarrationAnchors(assistant, textAnchors, next, activity);
        assistant = next;
      };

      for await (const line of lines) {
        if (options?.progress) {
          options.progress.started = true;
          options.progress.lines += 1;
          if (line.op === 'ready') {
            options.progress.streamId = line.id;
            options.onStreamId?.(line.id);
          }
        }
        if (line.op === 'error') {
          paintAssistant({
            text: assistant,
            activity,
            streaming: false,
          });
          throw new Error(line.message ?? line.error);
        }
        if (line.op === 'event') {
          const eventRecord = line.event as unknown as Record<string, unknown>;
          if (eventRecord?.type === 'task_list_updated') {
            const liveList = parseTaskList(eventRecord.taskList);
            if (liveList) {
              resultTaskList = liveList;
              if (options?.persistDesk !== false) {
                setPendingTaskList(liveList);
              }
            }
            if (Array.isArray(eventRecord.completedPlanStepIds)) {
              const ids = eventRecord.completedPlanStepIds.filter(
                (id): id is string => typeof id === 'string' && id.length > 0,
              );
              if (ids.length > 0) {
                setCompletedPlanStepIds(new Set(ids));
              }
            }
            const liveProgress = extractPlanFromRunResult({
              progress: {
                planCompletedCount:
                  typeof eventRecord.planCompletedCount === 'number'
                    ? eventRecord.planCompletedCount
                    : 0,
                planTotalCount:
                  typeof eventRecord.planTotalCount === 'number'
                    ? eventRecord.planTotalCount
                    : 0,
                doneCount:
                  typeof eventRecord.completedCount === 'number'
                    ? eventRecord.completedCount
                    : 0,
                pendingCount: liveList
                  ? liveList.items.filter(
                      (item) =>
                        item.status === 'pending' || item.status === 'active',
                    ).length
                  : 0,
                ...(typeof eventRecord.activePhaseId === 'string'
                  ? { activePhaseId: eventRecord.activePhaseId }
                  : {}),
                ...(Array.isArray(eventRecord.completedPhaseIds)
                  ? { completedPhaseIds: eventRecord.completedPhaseIds }
                  : {}),
                ...(typeof eventRecord.phaseStatus === 'string'
                  ? { phaseStatus: eventRecord.phaseStatus }
                  : {}),
                ...(Array.isArray(eventRecord.phases)
                  ? { phases: eventRecord.phases }
                  : {}),
              },
            }).progress;
            if (
              liveProgress &&
              (liveProgress.activePhaseId ||
                (liveProgress.completedPhaseIds?.length ?? 0) > 0 ||
                (liveProgress.phases?.length ?? 0) > 0 ||
                liveProgress.phaseStatus)
            ) {
              setPendingPlanProgress(liveProgress);
            }
          }
          const tokens = extractTurnTokens(line.event);
          if (tokens) {
            pushUsage(
              addTurnTokens({ ...usage, live: true }, tokens.in, tokens.out, {
                hit: tokens.cacheHit,
                miss: tokens.cacheMiss,
              }),
            );
          }
          const breakdown = breakdownFromPromptReady(line.event);
          if (breakdown) {
            pushUsage({
              ...usage,
              contextBreakdown: breakdown,
              contextWindow: breakdown.contextWindow || usage.contextWindow,
              live: true,
            });
          }
          if (isToolCompleted(line.event)) {
            pushUsage({
              ...usage,
              toolCalls: usage.toolCalls + 1,
            });
          }
          const writePaths = collectMutatedPathsFromEvent(line.event);
          for (const path of writePaths) mutated.add(path);
          if (isSuccessfulProcessMutationEvent(line.event)) {
            processMutation = true;
          }
          // Mid-stream: refresh explorer/SCM as soon as write tools complete.
          if (isToolCompleted(line.event) && writePaths.length > 0) {
            pilotAutoContinueStreakRef.current = 0;
            workspaceInvalidateSeq.current += 1;
            setWorkspaceInvalidate({
              seq: workspaceInvalidateSeq.current,
              paths: writePaths,
            });
          }
          const item = runEventToActivity(line.event);
          if (item) {
            activity = appendActivity(activity, item);
          }
          if (isNarrationBoundary(line.event)) narrationBreak = true;
          const delta = extractAssistantText(line);
          if (delta) {
            settleText(joinAssistantDelta(assistant, delta, narrationBreak));
            narrationBreak = false;
          }
          paintAssistant({
            text: assistant,
            activity,
            streaming: true,
          });
        }
        if (line.op === 'result') {
          sawResult = true;
          settleText(finalizeAssistantText(assistant, line));
          const rawSavedPath: unknown =
            line.result && typeof line.result === 'object'
              ? (line.result as unknown as Record<string, unknown>).savedPlanPath
              : undefined;
          const savedPath =
            typeof rawSavedPath === 'string' ? rawSavedPath.trim() : '';
          nextSuspension = extractSuspension(line.result);
          if (nextSuspension && savedPath && !nextSuspension.savedPlanPath) {
            nextSuspension = { ...nextSuspension, savedPlanPath: savedPath };
          }
          if (nextSuspension) {
            // Pilot: at most one silent Continue. Further stalls surface the
            // card so the user can Continue/Stop (avoids reasoning-budget spin).
            if (
              nextSuspension.kind === 'continue_required' &&
              approvalModeRef.current === 'pilot' &&
              pilotAutoContinueStreakRef.current < 1
            ) {
              pilotAutoContinueStreakRef.current += 1;
              setPendingAutoContinue(nextSuspension);
            } else {
              if (nextSuspension.kind === 'continue_required') {
                pilotAutoContinueStreakRef.current = 0;
              }
              setSuspension(nextSuspension);
            }
          }
          resultStatus =
            line.result &&
            typeof line.result === 'object' &&
            typeof (line.result as { status?: unknown }).status === 'string'
              ? (line.result as { status: string }).status
              : undefined;
          const extracted = extractPlanFromRunResult(line.result);
          resultPlan = extracted.plan;
          resultPlanStrategy = extracted.planStrategy;
          resultTaskList = extracted.taskList;
          resultCompletedIds = extracted.completedPlanStepIds;
          resultNextActionPrompt = extracted.nextAction?.prompt;
          resultPendingCount = extracted.progress?.pendingCount;
          // Don't paint PlanFollow from a clarify-only placeholder plan —
          // wait for a concrete post-scope / approved plan.
          const clarifyOnly =
            nextSuspension?.kind === 'clarification_required';
          if (resultPlan && !clarifyOnly) {
            setPendingPlan(resultPlan);
            setPendingPlanStrategy(resultPlanStrategy ?? null);
            if (savedPath) setPendingPlanPath(savedPath);
            if (resultTaskList && options?.persistDesk !== false) {
              setPendingTaskList(resultTaskList);
            }
          } else if (resultTaskList && options?.persistDesk !== false) {
            setPendingTaskList(resultTaskList);
          }
          if (resultCompletedIds?.length) {
            setCompletedPlanStepIds(new Set(resultCompletedIds));
          }
          if (extracted.progress) {
            setPendingPlanProgress(extracted.progress);
          }
          if (options?.persistDesk === false) {
            setPendingNextActionPrompt(null);
          } else if (resultNextActionPrompt) {
            setPendingNextActionPrompt(resultNextActionPrompt);
          } else if (
            typeof resultPendingCount === 'number' &&
            resultPendingCount === 0
          ) {
            setPendingNextActionPrompt(null);
          }
          // W10 — surface non-skipped converge after Agent finish (host-only).
          const convergeOffer = extractConvergeOffer(line.result);
          if (convergeOffer) {
            setPendingConverge(convergeOffer);
          }
          if (options?.formatPlanAnswer) {
            settleText(
              resolvePlanDisplayText({
                answer: assistant,
                ...(resultPlan ? { plan: resultPlan } : {}),
              }),
            );
          }
          paintAssistant({
            text: assistant,
            activity,
            streaming: false,
          });
          pushUsage({ ...usage, live: false });
        }
      }

      if (!sawResult) {
        throw new Error('stream_incomplete');
      }

      return {
        assistant,
        ...(textAnchors ? { textAnchors } : {}),
        activity,
        suspension: nextSuspension,
        mutatedPaths: [...mutated],
        processMutation,
        tokenUsage: { ...usage, live: false },
        ...(resultPlan ? { plan: resultPlan } : {}),
        ...(resultPlanStrategy ? { planStrategy: resultPlanStrategy } : {}),
        ...(resultTaskList ? { taskList: resultTaskList } : {}),
        ...(resultCompletedIds?.length
          ? { completedPlanStepIds: resultCompletedIds }
          : {}),
        ...(resultNextActionPrompt
          ? { nextActionPrompt: resultNextActionPrompt }
          : {}),
        ...(typeof resultPendingCount === 'number'
          ? { pendingCount: resultPendingCount }
          : {}),
        ...(resultStatus ? { status: resultStatus } : {}),
      };
    },
    [],
  );

  const resolveFileChanges = useCallback(
    async (
      paths: string[],
      options?: {
        beforePaths?: string[];
        sinceMs?: number;
        /** Force dirty-set union even when write paths are empty. */
        includeDirtyDelta?: boolean;
      },
    ): Promise<DesktopFileChanges | undefined> => {
      if (!engine) return undefined;
      const includeDelta =
        options?.includeDirtyDelta === true ||
        Boolean(options?.beforePaths) ||
        typeof options?.sinceMs === 'number';
      if (paths.length === 0 && !includeDelta) return undefined;
      try {
        return await fetchFileChanges({
          ...engine,
          paths,
          ...(options?.beforePaths?.length
            ? { beforePaths: options.beforePaths }
            : includeDelta
              ? { beforePaths: options?.beforePaths ?? [] }
              : {}),
          ...(typeof options?.sinceMs === 'number'
            ? { sinceMs: options.sinceMs }
            : {}),
        });
      } catch {
        if (paths.length === 0) return undefined;
        return {
          files: paths.map((path) => ({
            path,
            status: 'M' as const,
            additions: 0,
            deletions: 0,
          })),
          totalCount: paths.length,
          totalAdditions: 0,
          totalDeletions: 0,
        };
      }
    },
    [engine],
  );

  const snapshotDirtyPaths = useCallback(async (): Promise<string[]> => {
    if (!engine) return [];
    try {
      const status = await fetchGitStatus(engine);
      return (status.files ?? [])
        .map((file) => file.path.replace(/\\/g, '/').trim())
        .filter((path) => path.length > 0);
    } catch {
      return [];
    }
  }, [engine]);

  return {
    consumeStream,
    resolveFileChanges,
    snapshotDirtyPaths,
  };
}
