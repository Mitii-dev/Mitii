/** Chat thread, run, token, plan and review state. */

import { useState, useRef } from 'react';
import {
  type TokenUsageState,
  emptyTokenUsage,
  type ConvergeOfferView,
} from '@mitii/ui-react';
import { type DesktopSuspension } from '../../../shared/suspension.js';
import {
  type PlanArtifact,
  type PlanStrategyDecision,
  type RunProgressSketch,
  type TaskList,
} from '../../../shared/planFormat.js';
import { type ReviewFinding } from '../../../shared/reviewFindings.js';
import { type ChatMessage, type HistoryThread } from '../chatTypes.js';

export function useChatThreadState() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const [threadId, setThreadId] = useState<string | undefined>();

  const [history, setHistory] = useState<HistoryThread[]>([]);

  const [historyLoading, setHistoryLoading] = useState(false);

  const [busy, setBusy] = useState(false);

  /** True while an agent stream is in flight — survives settings/UI busy toggles. */
  const runActiveRef = useRef(false);

  const runAbortRef = useRef<AbortController | null>(null);

  const [tokenUsage, setTokenUsage] = useState<TokenUsageState>(emptyTokenUsage);

  const tokenUsageRef = useRef<TokenUsageState>(emptyTokenUsage());

  const [suspension, setSuspension] = useState<DesktopSuspension | null>(null);

  const [pendingPlan, setPendingPlan] = useState<PlanArtifact | null>(null);

  const [pendingPlanPath, setPendingPlanPath] = useState<string | null>(null);

  const [pendingPlanStrategy, setPendingPlanStrategy] =
    useState<PlanStrategyDecision | null>(null);

  const [pendingTaskList, setPendingTaskList] = useState<TaskList | null>(null);

  const [completedPlanStepIds, setCompletedPlanStepIds] = useState<
    ReadonlySet<string>
  >(() => new Set());

  const [pendingPlanProgress, setPendingPlanProgress] =
    useState<RunProgressSketch | null>(null);

  const [pendingNextActionPrompt, setPendingNextActionPrompt] = useState<
    string | null
  >(null);

  /** W10 host surface — last non-skipped converge offer (dismissable). */
  const [pendingConverge, setPendingConverge] =
    useState<ConvergeOfferView | null>(null);

  /** Ask-mode planning hint — complex ask → Switch to Plan. */
  const [pendingAskPlanHint, setPendingAskPlanHint] = useState<string | null>(
    null,
  );

  const [reviewFindings, setReviewFindings] = useState<ReviewFinding[]>([]);

  const [reviewDismissed, setReviewDismissed] = useState(false);

  const [editorContext, setEditorContext] = useState<{
    activePath: string | null;
    openPaths: string[];
  }>({ activePath: null, openPaths: [] });

  const feedRef = useRef<HTMLDivElement>(null);

  const feedEndRef = useRef<HTMLDivElement>(null);

  const pendingThreadRef = useRef<string | null>(null);

  const pendingNewChatRef = useRef(false);

  const historyWorkspaceRef = useRef<string | undefined>(undefined);

  return {
    feedEndRef,
    messages,
    suspension,
    historyWorkspaceRef,
    setHistory,
    setHistoryLoading,
    pendingThreadRef,
    pendingNewChatRef,
    setThreadId,
    setMessages,
    setPendingPlan,
    setPendingPlanPath,
    setPendingPlanStrategy,
    setPendingTaskList,
    setCompletedPlanStepIds,
    setPendingPlanProgress,
    setPendingNextActionPrompt,
    setPendingConverge,
    setPendingAskPlanHint,
    setTokenUsage,
    setSuspension,
    threadId,
    tokenUsageRef,
    tokenUsage,
    runAbortRef,
    setBusy,
    runActiveRef,
    history,
    busy,
    setReviewDismissed,
    editorContext,
    pendingPlan,
    pendingPlanPath,
    pendingPlanStrategy,
    pendingTaskList,
    completedPlanStepIds,
    pendingPlanProgress,
    pendingNextActionPrompt,
    pendingConverge,
    pendingAskPlanHint,
    reviewDismissed,
    reviewFindings,
    feedRef,
    setReviewFindings,
    historyLoading,
    setEditorContext,
  };
}
