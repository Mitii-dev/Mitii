import { type Dispatch, type SetStateAction, useCallback } from 'react';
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
import { resolveRunIntensity } from '@mitii/ui-core';
import { modeDefaultsFromUi } from '../app/modeSettings';
import { normalizeApproval } from '../approvalPresets';
import { postToHost } from '../bridge';
import { type ContextPin } from '../components/ContextPanel';
import type { IntensityApi } from './useIntensity';
import type { RunStreamApi } from './useRunStream';
import type { SettingsActionsApi } from './useSettingsActions';
import type { SettingsStateApi } from './useSettingsState';

export interface ComposerDraftControls {
  pinned: ContextPin[];
  pinnedSkillIds: string[];
  pinnedMcpServerIds: string[];
  setPrompt: Dispatch<SetStateAction<string>>;
  setPinnedSkillIds: Dispatch<SetStateAction<string[]>>;
  setPinnedMcpServerIds: Dispatch<SetStateAction<string[]>>;
  setSuggestLoading: Dispatch<SetStateAction<boolean>>;
  setSuggestOpen: Dispatch<SetStateAction<boolean>>;
}

export function useComposerPlanActions(
  deps: IntensityApi & SettingsStateApi & RunStreamApi & SettingsActionsApi,
  draft: ComposerDraftControls,
) {
  const {
    approvalMode,
    forceScrollToBottomRef,
    plan,
    pendingPlan,
    pendingConverge,
    setPendingConverge,
    pendingAskPlanHint,
    setPendingAskPlanHint,
    pendingRunOffer,
    setPendingRunOffer,
    running,
    saveModel,
    setApprovalMode,
    setDepth,
    setEffort,
    setMode,
    setThoroughness,
    stickToBottomRef,
    turns,
    ui,
  } = deps;

  const {
    pinned,
    pinnedSkillIds,
    pinnedMcpServerIds,
    setPrompt,
    setPinnedSkillIds,
    setPinnedMcpServerIds,
    setSuggestLoading,
    setSuggestOpen,
  } = draft;

  const executePendingPlan = useCallback(() => {
    if (running) return;
    stickToBottomRef.current = true;
    forceScrollToBottomRef.current = true;
    const agentDefaults = modeDefaultsFromUi(ui, 'agent');
    const intensity = resolveRunIntensity({
      intensityOverrides: ui.intensityOverrides === true,
      thoroughness: agentDefaults.thoroughness,
      depth: agentDefaults.depth,
      effort: ui.effort,
    });
    setMode('agent');
    setThoroughness(intensity.thoroughness);
    setDepth(intensity.depth);
    setEffort(intensity.effort);
    setApprovalMode(normalizeApproval(agentDefaults.approvalMode));
    const nextModel = agentDefaults.model?.trim();
    if (nextModel) saveModel(nextModel, { clearStaleModeDefaults: false });
    const objective = plan?.objective?.trim() || pendingPlan?.objective?.trim();
    postToHost({
      type: 'ask',
      prompt: objective
        ? `Implement the pending plan: ${objective}`
        : 'Implement the pending plan.',
      mode: 'agent',
      depth: intensity.depth,
      effort: intensity.effort,
      approvalMode: agentDefaults.approvalMode,
      pinnedPaths: pinned.map((p) => p.path),
      requiredSkillIds: pinnedSkillIds,
      requiredMcpServerIds: pinnedMcpServerIds,
    });
    setPrompt('');
    setPinnedSkillIds([]);
    setPinnedMcpServerIds([]);
    setSuggestLoading(false);
    setSuggestOpen(false);
  }, [running, ui, pinned, pinnedSkillIds, pinnedMcpServerIds, plan, pendingPlan]);

  /** G3 / D23 — staff-review the pending plan; stay in Plan (no Build). */
  const challengePendingPlan = useCallback(() => {
    if (running) return;
    stickToBottomRef.current = true;
    forceScrollToBottomRef.current = true;
    const objective = plan?.objective?.trim() || pendingPlan?.objective?.trim();
    setMode('plan');
    postToHost({
      type: 'ask',
      prompt: buildChallengePlanPrompt(objective),
      mode: 'plan',
      pinnedPaths: pinned.map((p) => p.path),
      requiredSkillIds: pinnedSkillIds,
      requiredMcpServerIds: pinnedMcpServerIds,
    });
    setPrompt('');
    setPinnedSkillIds([]);
    setPinnedMcpServerIds([]);
    setSuggestLoading(false);
    setSuggestOpen(false);
  }, [running, plan, pendingPlan, pinned, pinnedSkillIds, pinnedMcpServerIds, setMode]);

  /** G6 — second-agent review in a fresh Ask chat. */
  const reviewPendingPlanInNewChat = useCallback(() => {
    if (running) return;
    const source = pendingPlan ?? plan;
    if (!source) return;
    stickToBottomRef.current = true;
    forceScrollToBottomRef.current = true;
    const prompt = buildReviewPlanInNewChatPrompt({
      objective: source.objective?.trim(),
      ...(source.savedPlanPath
        ? { savedPlanPath: source.savedPlanPath }
        : {}),
    });
    setMode('ask');
    postToHost({
      type: 'newChat',
      followUpAsk: {
        prompt,
        mode: 'ask',
        pinnedPaths: pinned.map((p) => p.path),
        requiredSkillIds: pinnedSkillIds,
        requiredMcpServerIds: pinnedMcpServerIds,
      },
    });
    setPrompt('');
    setPinnedSkillIds([]);
    setPinnedMcpServerIds([]);
    setSuggestLoading(false);
    setSuggestOpen(false);
  }, [
    running,
    plan,
    pendingPlan,
    pinned,
    pinnedSkillIds,
    pinnedMcpServerIds,
    setMode,
  ]);

  /** G9 — audit known file changes / working tree against plan targets. */
  const auditPendingPlanVsWorkingTree = useCallback(() => {
    if (running) return;
    const source = pendingPlan ?? plan;
    if (!source) return;
    stickToBottomRef.current = true;
    forceScrollToBottomRef.current = true;
    const changedPaths = [...turns]
      .reverse()
      .find((turn) => turn.fileChanges)?.fileChanges?.files.map(
        (file) => file.path,
      ) ?? [];
    setMode('ask');
    postToHost({
      type: 'ask',
      prompt: buildAuditDiffAgainstPlanPrompt({
        objective: source.objective?.trim(),
        ...(source.savedPlanPath
          ? { savedPlanPath: source.savedPlanPath }
          : {}),
        planTargets: collectPlanWriteTargets(source),
        changedPaths,
      }),
      mode: 'ask',
      pinnedPaths: pinned.map((p) => p.path),
      requiredSkillIds: pinnedSkillIds,
      requiredMcpServerIds: pinnedMcpServerIds,
    });
    setPrompt('');
    setPinnedSkillIds([]);
    setPinnedMcpServerIds([]);
    setSuggestLoading(false);
    setSuggestOpen(false);
  }, [
    running,
    plan,
    pendingPlan,
    turns,
    pinned,
    pinnedSkillIds,
    pinnedMcpServerIds,
    setMode,
  ]);

  /** Host Research more — re-dig from readiness gaps; stay in Plan. */
  const researchMorePendingPlan = useCallback(() => {
    const source = pendingPlan ?? plan;
    if (running || !shouldOfferResearchMore(source)) return;
    stickToBottomRef.current = true;
    forceScrollToBottomRef.current = true;
    const objective = source?.objective?.trim();
    setMode('plan');
    postToHost({
      type: 'ask',
      prompt: buildResearchMorePrompt({
        objective,
        gaps: planReadinessGaps(source),
      }),
      mode: 'plan',
      pinnedPaths: pinned.map((p) => p.path),
      requiredSkillIds: pinnedSkillIds,
      requiredMcpServerIds: pinnedMcpServerIds,
    });
    setPrompt('');
    setPinnedSkillIds([]);
    setPinnedMcpServerIds([]);
    setSuggestLoading(false);
    setSuggestOpen(false);
  }, [running, plan, pendingPlan, pinned, pinnedSkillIds, pinnedMcpServerIds, setMode]);

  /** W10 — continue Agent from converge suggested gaps (no auto Steer). */
  const continueFromConvergeGaps = useCallback(() => {
    if (running || !pendingConverge || pendingConverge.status !== 'gaps') {
      return;
    }
    stickToBottomRef.current = true;
    forceScrollToBottomRef.current = true;
    const prompt = buildContinueFromConvergeGapsPrompt(pendingConverge);
    setPendingConverge(null);
    setMode('agent');
    postToHost({
      type: 'ask',
      prompt,
      mode: 'agent',
      pinnedPaths: pinned.map((p) => p.path),
      requiredSkillIds: pinnedSkillIds,
      requiredMcpServerIds: pinnedMcpServerIds,
    });
    setPrompt('');
    setPinnedSkillIds([]);
    setPinnedMcpServerIds([]);
  }, [
    running,
    pendingConverge,
    setPendingConverge,
    setMode,
    pinned,
    pinnedSkillIds,
    pinnedMcpServerIds,
  ]);

  const dismissConverge = useCallback(() => {
    setPendingConverge(null);
  }, [setPendingConverge]);

  /** Ask-mode planning hint — re-run the ask in Plan mode. */
  const acceptAskPlanHint = useCallback(() => {
    if (running || !pendingAskPlanHint) return;
    stickToBottomRef.current = true;
    forceScrollToBottomRef.current = true;
    const prompt = buildSwitchToPlanPrompt(pendingAskPlanHint);
    setPendingAskPlanHint(null);
    setMode('plan');
    postToHost({
      type: 'ask',
      prompt,
      mode: 'plan',
      pinnedPaths: pinned.map((p) => p.path),
      requiredSkillIds: pinnedSkillIds,
      requiredMcpServerIds: pinnedMcpServerIds,
    });
    setPrompt('');
    setPinnedSkillIds([]);
    setPinnedMcpServerIds([]);
  }, [
    running,
    pendingAskPlanHint,
    setPendingAskPlanHint,
    setMode,
    pinned,
    pinnedSkillIds,
    pinnedMcpServerIds,
  ]);

  const dismissAskPlanHint = useCallback(() => {
    setPendingAskPlanHint(null);
  }, [setPendingAskPlanHint]);

  /** Fix verification — Agent ask with host-resolved offer prompt; desk carries via pendingTaskList. */
  const fixVerifyRepair = useCallback(() => {
    if (running || !pendingRunOffer || pendingRunOffer.kind !== 'verify_repair') {
      return;
    }
    const prompt = pendingRunOffer.prompt.trim();
    if (!prompt) return;
    stickToBottomRef.current = true;
    forceScrollToBottomRef.current = true;
    setPendingRunOffer(null);
    setMode('agent');
    postToHost({
      type: 'ask',
      prompt,
      mode: 'agent',
      pinnedPaths: pinned.map((p) => p.path),
      requiredSkillIds: pinnedSkillIds,
      requiredMcpServerIds: pinnedMcpServerIds,
    });
    setPrompt('');
    setPinnedSkillIds([]);
    setPinnedMcpServerIds([]);
  }, [
    running,
    pendingRunOffer,
    setPendingRunOffer,
    setMode,
    pinned,
    pinnedSkillIds,
    pinnedMcpServerIds,
  ]);

  const dismissVerifyRepair = useCallback(() => {
    setPendingRunOffer(null);
  }, [setPendingRunOffer]);

  /** Multi-agent todo split — new Agent chat scoped to selected steps. */
  const sendSelectedTodosToNewAgent = useCallback(
    (steps: { title: string; detail?: string }[]) => {
      if (running || steps.length === 0) return;
      stickToBottomRef.current = true;
      forceScrollToBottomRef.current = true;
      const objective =
        plan?.objective?.trim() || pendingPlan?.objective?.trim();
      const prompt = buildSendSelectedTodosPrompt({ objective, steps });
      setMode('agent');
      postToHost({
        type: 'newChat',
        followUpAsk: {
          prompt,
          mode: 'agent',
          pinnedPaths: pinned.map((p) => p.path),
          requiredSkillIds: pinnedSkillIds,
          requiredMcpServerIds: pinnedMcpServerIds,
        },
      });
      setPrompt('');
      setPinnedSkillIds([]);
      setPinnedMcpServerIds([]);
    },
    [
      running,
      plan,
      pendingPlan,
      pinned,
      pinnedSkillIds,
      pinnedMcpServerIds,
      setMode,
    ],
  );

  /** G11 — fresh-context adversarial review from converge evidence. */
  const adversarialReviewFromConverge = useCallback(() => {
    if (running || !pendingConverge) return;
    stickToBottomRef.current = true;
    forceScrollToBottomRef.current = true;
    const objective =
      plan?.objective?.trim() || pendingPlan?.objective?.trim();
    const prompt = buildFreshContextVerifierPrompt({
      offer: pendingConverge,
      objective,
    });
    setPendingConverge(null);
    setMode('agent');
    postToHost({
      type: 'ask',
      prompt,
      mode: 'agent',
      pinnedPaths: pinned.map((p) => p.path),
      requiredSkillIds: pinnedSkillIds,
      requiredMcpServerIds: pinnedMcpServerIds,
    });
    setPrompt('');
    setPinnedSkillIds([]);
    setPinnedMcpServerIds([]);
  }, [
    running,
    pendingConverge,
    setPendingConverge,
    setMode,
    plan,
    pendingPlan,
    pinned,
    pinnedSkillIds,
    pinnedMcpServerIds,
  ]);

  const continueNextPlanStep = useCallback(() => {
    if (running) return;
    const openSteps =
      plan?.steps.filter(
        (step) => step.status === 'pending' || step.status === 'active',
      ) ?? [];
    const title = openSteps[0]?.title?.trim();
    stickToBottomRef.current = true;
    forceScrollToBottomRef.current = true;
    const agentDefaults = modeDefaultsFromUi(ui, 'agent');
    const intensity = resolveRunIntensity({
      intensityOverrides: ui.intensityOverrides === true,
      thoroughness: agentDefaults.thoroughness,
      depth: agentDefaults.depth,
      effort: ui.effort,
    });
    setMode('agent');
    const continuePrompt =
      openSteps.length > 1
        ? `Continue: finish remaining checklist (${openSteps.length} open)`
        : title
          ? `Continue: finish ${title}`
          : 'Continue: finish remaining checklist.';
    postToHost({
      type: 'ask',
      prompt: continuePrompt,
      mode: 'agent',
      depth: intensity.depth,
      effort: intensity.effort,
      approvalMode,
      pinnedPaths: pinned.map((p) => p.path),
      requiredSkillIds: pinnedSkillIds,
      requiredMcpServerIds: pinnedMcpServerIds,
    });
  }, [
    running,
    plan,
    ui,
    approvalMode,
    pinned,
    pinnedSkillIds,
    pinnedMcpServerIds,
  ]);

  return {
    executePendingPlan,
    challengePendingPlan,
    reviewPendingPlanInNewChat,
    auditPendingPlanVsWorkingTree,
    researchMorePendingPlan,
    continueFromConvergeGaps,
    adversarialReviewFromConverge,
    sendSelectedTodosToNewAgent,
    acceptAskPlanHint,
    dismissAskPlanHint,
    fixVerifyRepair,
    dismissVerifyRepair,
    dismissConverge,
    continueNextPlanStep,
  };
}
