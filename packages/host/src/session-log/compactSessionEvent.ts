import type { RunEvent } from '@mitii/sdk';

export interface SessionLogTextLimits {
  terminalAnswerPreviewChars?: number;
  runEndAnswerMaxChars?: number;
}

export function compactText(text: string | undefined, maxChars?: number): {
  text?: string;
  chars: number;
  truncated: boolean;
} {
  const value = text ?? '';
  if (!value) return { chars: 0, truncated: false };
  if (
    maxChars === undefined ||
    !Number.isFinite(maxChars) ||
    maxChars <= 0 ||
    value.length <= maxChars
  ) {
    return { text: value, chars: value.length, truncated: false };
  }
  return {
    text: `${value.slice(0, maxChars)}…`,
    chars: value.length,
    truncated: true,
  };
}

const PLAN_STEP_SUMMARY_MAX = 24;
const PLAN_STEP_SUMMARY_CHARS = 160;

/** Compact step titles for session logs — never the full PlanArtifact body. */
function summarizePlanSteps(plan: {
  phases: readonly {
    steps: readonly {
      id?: string;
      intent?: string;
      actionSummary?: string;
    }[];
  }[];
}): string[] {
  const summaries: string[] = [];
  for (const phase of plan.phases) {
    for (const step of phase.steps) {
      if (summaries.length >= PLAN_STEP_SUMMARY_MAX) {
        return summaries;
      }
      const raw =
        step.intent?.trim() ||
        step.actionSummary?.trim() ||
        step.id?.trim() ||
        'step';
      summaries.push(
        raw.length > PLAN_STEP_SUMMARY_CHARS
          ? `${raw.slice(0, PLAN_STEP_SUMMARY_CHARS)}…`
          : raw,
      );
    }
  }
  return summaries;
}

export function compactEvent(
  event: RunEvent,
  limits: SessionLogTextLimits,
): Record<string, unknown> {
  const base: Record<string, unknown> = {
    kind: 'event',
    at: 'at' in event && typeof event.at === 'string' ? event.at : new Date().toISOString(),
    type: event.type,
  };

  switch (event.type) {
    case 'stage_started':
      return { ...base, stage: event.stage, reasonCodes: 'reasonCodes' in event ? event.reasonCodes : undefined };
    case 'stage_completed':
      return {
        ...base,
        stage: event.stage,
        reasonCodes: event.reasonCodes,
        discoveryStop: event.discoveryStop,
        planRejection: event.planRejection,
      };
    case 'decision_made':
      return {
        ...base,
        route: event.route,
        runDisposition: event.runDisposition,
        maximumWorkspaceEffect: event.maximumWorkspaceEffect,
        approvalMode: event.approvalMode,
        pathScopes: event.pathScopes,
        trace: event.trace,
        plateId: event.plateId,
        planningDepth: event.planningDepth,
        planGate: event.planGate,
        taskBand: event.taskBand,
        taskSizeSource: event.taskSizeSource,
        direction: event.direction,
      };
    case 'grant_narrowed':
      return {
        ...base,
        maximumWorkspaceEffect: event.maximumWorkspaceEffect,
        approvalMode: event.approvalMode,
        pathScopes: event.pathScopes,
        reasonCodes: event.reasonCodes,
      };
    case 'model_delta':
      return {
        ...base,
        deltaKind: event.kind,
        ...(event.kind === 'tool_call' ? { preview: event.preview } : {}),
      };
    case 'tool_started':
      return { ...base, toolName: event.toolName, effect: event.effect, summary: event.summary };
    case 'tool_completed':
      return {
        ...base,
        toolName: event.toolName,
        effect: event.effect,
        summary: event.summary,
        status: event.status,
        reasonCode: event.reasonCode,
        warnings: event.warnings,
        outputPreview: event.outputPreview,
        durationMs: event.durationMs,
        bytesProduced: event.bytesProduced,
        truncated: event.truncated,
        redacted: event.redacted,
      };
    case 'context_ready':
      return {
        ...base,
        blockCount: event.blockCount,
        retrievedCandidates: event.retrievedCandidates,
        selectedItems: event.selectedItems,
        droppedBlocks: event.droppedBlocks,
        status: event.status,
        paths: 'paths' in event ? event.paths : undefined,
        retrievalSources:
          'retrievalSources' in event ? event.retrievalSources : undefined,
      };
    case 'model_turn':
      return {
        ...base,
        turnIndex: event.turnIndex,
        inputTokens: event.inputTokens,
        outputTokens: event.outputTokens,
        cacheHitTokens: event.cacheHitTokens,
        cacheMissTokens: event.cacheMissTokens,
        messageCount: event.messageCount,
        compactionPressure: event.compactionPressure,
        compactionStages: event.compactionStages,
        promptCacheClass: event.promptCacheClass,
        preservePrefix: event.preservePrefix,
        stickyInputChars: event.stickyInputChars,
        mutableInputChars: event.mutableInputChars,
        retryCount: event.retryCount,
        finishReason: event.finishReason,
        truncated: event.truncated,
      };
    case 'skills_ready':
      return {
        ...base,
        selectedCount: event.selectedCount,
        omittedCount: event.omittedCount,
        requiredCount: 'requiredCount' in event ? event.requiredCount : undefined,
        matchedCount: 'matchedCount' in event ? event.matchedCount : undefined,
        selected: 'selected' in event ? event.selected : undefined,
        required: 'required' in event ? event.required : undefined,
        omitted: 'omitted' in event ? event.omitted : undefined,
        omittedDetails:
          'omittedDetails' in event ? event.omittedDetails : undefined,
        status: event.status,
      };
    case 'memory_ready':
      return {
        ...base,
        status: event.status,
        selectedCount: event.selectedCount,
        omittedCount: event.omittedCount,
      };
    case 'task_list_updated':
      return {
        ...base,
        source: event.source,
        completedCount: event.completedCount,
        totalCount: event.totalCount,
        activeId: event.activeId,
      };
    case 'discovery_started':
      return {
        ...base,
        objective: event.objective,
      };
    case 'discovery_progress':
      return {
        ...base,
        filesRead: event.filesRead,
        searches: event.searches,
        summary: event.summary,
      };
    case 'discovery_completed':
      return {
        ...base,
        confidence: event.confidence,
        fileCount: event.fileCount,
        surfaceCount: event.surfaceCount,
        openQuestionCount: event.openQuestionCount,
      };
    case 'plan_ready':
      return {
        ...base,
        planningDepth: event.planningDepth,
        phaseCount: event.phaseCount,
        approvalRequired: event.approvalRequired,
        ...(event.plan
          ? {
              objective: event.plan.objective,
              stepCount: event.plan.phases.reduce(
                (
                  sum: number,
                  phase: NonNullable<typeof event.plan>['phases'][number],
                ) => sum + phase.steps.length,
                0,
              ),
              stepSummaries: summarizePlanSteps(event.plan),
            }
          : {}),
      };
    case 'suspended':
      return {
        ...base,
        suspensionKind: event.kind,
        rationale: event.rationale,
      };
    case 'warning':
      return {
        ...base,
        message: event.message,
        ...(event.code !== undefined ? { code: event.code } : {}),
        ...(event.stage !== undefined ? { stage: event.stage } : {}),
        ...(event.data !== undefined ? { data: event.data } : {}),
      };
    case 'verification_completed':
      return {
        ...base,
        status: event.status,
        reasonCodes: event.reasonCodes,
        rejectKind: event.rejectKind,
        runnerStatus: event.runnerStatus,
        runnerReasonCodes: event.runnerReasonCodes,
        declaredChecks: event.declaredChecks,
        checks: event.checks,
        diagnostics: event.diagnostics,
        warnings: event.warnings,
        truncated: event.truncated,
      };
    case 'repo_build_state_captured':
      return {
        ...base,
        phase: event.phase,
        errorCount: event.errorCount,
        warningCount: event.warningCount,
        failedCheckIds: event.failedCheckIds,
        projectIds: event.projectIds,
      };
    case 'verification_comparison':
      return {
        ...base,
        beforeErrorCount: event.beforeErrorCount,
        afterErrorCount: event.afterErrorCount,
        clearedErrorCount: event.clearedErrorCount,
        newErrorCount: event.newErrorCount,
        remainingErrorCount: event.remainingErrorCount,
        failedCheckIdsAfter: event.failedCheckIdsAfter,
        reasonCodes: event.reasonCodes,
      };
    case 'verification_record_saved':
      return {
        ...base,
        recordId: event.recordId,
        status: event.status,
        retryAvailable: event.retryAvailable,
      };
    case 'verification_summary_ready':
      return {
        ...base,
        summaryChars: event.summaryChars,
        newErrorCount: event.newErrorCount,
        remainingErrorCount: event.remainingErrorCount,
        clearedErrorCount: event.clearedErrorCount,
      };
    case 'verification_retry_available':
      return {
        ...base,
        recordId: event.recordId,
      };
    case 'terminal':
      const answer = compactText(
        event.result.answer,
        limits.terminalAnswerPreviewChars,
      );
      return {
        ...base,
        status: event.status,
        usage: event.result.usage,
        answerChars: answer.chars,
        answerTruncated: answer.truncated,
        ...(answer.text ? { answerPreview: answer.text } : {}),
        error: event.result.error?.message,
      };
    case 'state_pinned':
      return {
        ...base,
        stateToken: event.state.stateToken?.slice(0, 16),
      };
    default:
      return base;
  }
}

