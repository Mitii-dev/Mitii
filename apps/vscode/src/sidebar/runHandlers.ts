import {
  isWeakSeededTaskList,
  resolveCampaignSurface,
  type AgentMode,
} from '@mitii/sdk';
import type { HostAskHandlers } from '../hostAsk.js';
import { noteMutatedPaths, noteMutatedPathsFromEvent } from '../fileChanges.js';
import { planViewFromArtifact } from '../planView.js';
import { savePlanToWorkspace } from '../planStore.js';
import { loadHistory, saveHistory } from '../chatHistory.js';
import { saveTaskListToWorkspace } from '../taskStore.js';
import type { SidebarContext } from './context.js';
import { postReviewFindings } from './reviewFindingsSync.js';
import { waitForSuspensionResume } from './runSuspension.js';
import { savedPlanMarkdownRelative } from './runPrompt.js';

/** Live callbacks for one `runAskInOutputChannel` call (events, deltas, suspensions). */
export function createRunHandlers(
  ctx: SidebarContext,
  cancelToken: NonNullable<HostAskHandlers['cancelToken']>,
  engineMode: AgentMode = 'agent',
): HostAskHandlers {
  return {
    cancelToken,
    onContextBreakdown: (breakdown) => {
      ctx.tokens.applyContextBreakdown(breakdown);
      ctx.post({ type: 'tokenUsage', usage: ctx.tokens.usage });
    },
    onEvent: (event, activity) => {
      ctx.post({ type: 'run.event', event: activity });
      if (
        event?.type === 'tool_completed' &&
        event.toolName === 'emit_review_finding'
      ) {
        ctx.host.reviewFindings.ingestToolEvent({
          status: String(event.status ?? ''),
          summary:
            typeof event.summary === 'string' ? event.summary : undefined,
          outputPreview:
            typeof event.outputPreview === 'string'
              ? event.outputPreview
              : undefined,
        });
        postReviewFindings(ctx);
      }
      if (event?.type === 'plan_ready' && event.plan) {
        ctx.session.livePlan = event.plan;
        const livePlan = planViewFromArtifact(event.plan);
        if (livePlan) {
          ctx.post({ type: 'setPlan', plan: livePlan });
        }
      }
      if (event?.type === 'task_list_updated' && event.taskList) {
        if (
          ctx.session.livePlan &&
          (event.activePhaseId ||
            (event.completedPhaseIds?.length ?? 0) > 0 ||
            (event.phases?.length ?? 0) > 0 ||
            event.phaseStatus)
        ) {
          const livePlan = planViewFromArtifact(ctx.session.livePlan, {
            ...(ctx.session.livePlanPath
              ? { savedPlanPath: ctx.session.livePlanPath }
              : {}),
            progress: {
              ...(event.activePhaseId
                ? { activePhaseId: event.activePhaseId }
                : {}),
              ...(event.completedPhaseIds
                ? { completedPhaseIds: event.completedPhaseIds }
                : {}),
              ...(event.phaseStatus ? { phaseStatus: event.phaseStatus } : {}),
              ...(event.phases ? { phases: event.phases } : {}),
            },
          });
          if (livePlan) ctx.post({ type: 'setPlan', plan: livePlan });
        }
        const root = ctx.effectiveRoot();
        const surface = resolveCampaignSurface({
          mode: engineMode,
          taskList: event.taskList,
        });
        const isDiscoveryTask =
          event.taskList.purpose === 'discovery' ||
          event.taskList.source === 'discovery';
        // Mode + weak/path-dump gate — Ask never persists a sticky desk.
        if (
          root &&
          surface.allowPersistDesk &&
          !isDiscoveryTask &&
          !isWeakSeededTaskList(event.taskList)
        ) {
          try {
            saveTaskListToWorkspace({
              workspaceRoot: root,
              taskList: event.taskList,
              threadId: ctx.session.activeThreadId,
            });
          } catch {
            // Best-effort file mirror for debug.
          }
        }
      }
      const changeRoot = ctx.effectiveRoot();
      if (changeRoot && ctx.session.activeFileChangeSnapshot && event) {
        noteMutatedPathsFromEvent(
          ctx.session.activeFileChangeSnapshot,
          changeRoot,
          event,
        );
      }
      if (event?.type === 'model_turn') {
        ctx.tokens.recordLiveModelTurn(event);
        ctx.post({ type: 'tokenUsage', usage: ctx.tokens.usage });
      }
    },
    onDelta: (text) => {
      ctx.session.liveStreamText += text;
      ctx.post({ type: 'run.delta', text });
    },
    onSuspended: async (result, suspension) => {
      if (
        suspension.kind === 'approval_required' &&
        suspension.approval?.paths?.length &&
        ctx.session.activeFileChangeSnapshot
      ) {
        const changeRoot = ctx.effectiveRoot();
        if (changeRoot) {
          noteMutatedPaths(
            ctx.session.activeFileChangeSnapshot,
            changeRoot,
            suspension.approval.paths,
          );
        }
      }
      if (
        suspension.kind === 'approval_required' &&
        suspension.approval?.paths?.[0]
      ) {
        const root = ctx.effectiveRoot();
        const relPath = suspension.approval.paths[0];
        if (root) {
          // Best-effort: show path in inline manager with empty proposed until webview opens preview
          await ctx.host.inlineDiff.showForApproval(
            root,
            suspension.approval.approvalId,
            relPath,
            suspension.approval.toolName,
            suspension.approval.proposedText ??
              `(pending ${suspension.approval.toolName} on ${relPath})`,
          );
          ctx.host.onInlineDiffPending(true);
        }
      }
      if (suspension.kind === 'plan_approval_required') {
        const artifact = result.plan;
        const root = ctx.effectiveRoot();
        let savedPlanPath: string | undefined;
        if (root && artifact) {
          try {
            const saved = savePlanToWorkspace({
              workspaceRoot: root,
              plan: artifact,
              source: 'plan_approval',
              threadId: ctx.session.activeThreadId,
            });
            savedPlanPath = savedPlanMarkdownRelative(saved.relativePath);
            ctx.channel.appendLine(`[plan] saved ${saved.relativePath}`);
            if (savedPlanPath && ctx.session.activeThreadId) {
              const store = loadHistory(ctx.host.workspaceState);
              const thread = store.threads.find(
                (item) => item.id === ctx.session.activeThreadId,
              );
              if (thread) {
                thread.pendingPlanPath = savedPlanPath;
                await saveHistory(ctx.host.workspaceState, store);
              }
            }
          } catch (error) {
            ctx.channel.appendLine(
              `[plan] save failed: ${error instanceof Error ? error.message : String(error)}`,
            );
          }
        }
        const planView =
          planViewFromArtifact(artifact, { savedPlanPath }) ??
          suspension.plan ??
          null;
        if (artifact) ctx.session.livePlan = artifact;
        if (savedPlanPath) ctx.session.livePlanPath = savedPlanPath;
        if (planView) {
          suspension.plan = planView;
          ctx.post({ type: 'setPlan', plan: planView });
        }
      }
      return waitForSuspensionResume(ctx, suspension);
    },
  };
}
