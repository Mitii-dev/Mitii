import { type AppApi } from '../app/appApi';
import { modeDefaultsFromUi } from '../app/modeSettings';
import { EMPTY_TOKEN_USAGE, toChatTurn } from '../app/turnHelpers';
import { normalizeApproval } from '../approvalPresets';
import { type HostToWebviewMessage } from '../protocol';
import { resolveRunIntensity } from '@mitii/ui-core';

export function handleWorkspaceMessage(msg: HostToWebviewMessage, api: AppApi): boolean {
  const {
    applyIndexStatus,
    forceScrollToBottomRef,
    modeRef,
    providerRef,
    setActiveThreadId,
    setApprovalMode,
    setAutomationError,
    setAutomationLoading,
    setAutomationRuns,
    setAutomationSpecs,
    setCheckpoints,
    setDepth,
    setEffort,
    setHistory,
    setMemories,
    setMode,
    setNav,
    setPendingPlan,
    setPendingConverge,
    setPlan,
    setThoroughness,
    setTokenUsage,
    setTurns,
    stickToBottomRef,
    uiRef,
  } = api;

  let handled = true;
  switch (msg.type) {
    case 'index.status':
      applyIndexStatus(msg.index);
      break;
    case 'history':
      setHistory(msg.threads);
      setActiveThreadId(msg.activeThreadId);
      break;
    case 'thread.loaded': {
      setActiveThreadId(msg.threadId);
      stickToBottomRef.current = true;
      forceScrollToBottomRef.current = true;
      setTokenUsage({
        ...EMPTY_TOKEN_USAGE,
        contextWindow:
          providerRef.current.effectiveContextWindow ||
          providerRef.current.contextWindow ||
          32768,
      });
      setTurns(msg.messages.map((m) => toChatTurn(m)));
      const loadedPlan = msg.pendingPlan ?? null;
      setPendingPlan(loadedPlan);
      setPlan(loadedPlan);
      setPendingConverge(null);
      setNav('chat');
      // G7 — empty new chat returns composer to ui.defaultMode.
      if (msg.messages.length === 0) {
        const ui = uiRef.current;
        const nextMode =
          ui.defaultMode === 'plan' || ui.defaultMode === 'agent'
            ? ui.defaultMode
            : 'ask';
        modeRef.current = nextMode;
        setMode(nextMode);
        const defaults = modeDefaultsFromUi(ui, nextMode);
        const intensity = resolveRunIntensity({
          intensityOverrides: ui.intensityOverrides === true,
          thoroughness: defaults.thoroughness,
          depth: defaults.depth,
          effort: ui.effort,
        });
        setThoroughness(intensity.thoroughness);
        setDepth(intensity.depth);
        setEffort(intensity.effort);
        setApprovalMode(normalizeApproval(defaults.approvalMode));
      }
      break;
    }
    case 'setMemories':
      setMemories(msg.memories);
      break;
    case 'setCheckpoints':
      setCheckpoints(msg.checkpoints);
      break;
    case 'automationsResult':
      setAutomationSpecs(msg.specs);
      setAutomationRuns(msg.runs);
      setAutomationError(msg.error ?? null);
      setAutomationLoading(false);
      break;
    default:
      handled = false;
  }
  return handled;
}
