/**
 * Browser-safe host offer / campaign surface for the desktop renderer.
 *
 * Mirrors @mitii/v8 host-offer + weak-desk predicates without importing
 * @mitii/sdk (Vite must not pull Node/v8 into the renderer bundle).
 * Keep in sync with packages/v8/src/runtime/helpers/host-offer/.
 */

import type { TaskList } from './planFormat.js';

export type RunOfferKind =
  | 'none'
  | 'plan_continue'
  | 'verify_repair'
  | 'subtle_continue';

export type RunOffer = {
  kind: RunOfferKind;
  label: string;
  prompt: string;
  detail?: string;
};

export type CampaignEngineMode = 'ask' | 'plan' | 'agent';
export type CampaignUiMode = 'database' | 'review';

export type CampaignSurface = {
  effectiveMode: CampaignEngineMode;
  offer: RunOffer;
  showPlanStripContinue: boolean;
  showContinueBar: boolean;
  showVerifyRepair: boolean;
  showBuild: boolean;
  allowPersistDesk: boolean;
  allowCarryDesk: boolean;
  /**
   * Follow strip while executing — not while plan is merely pending
   * approval/Build (ApprovalCard / Build bar owns that UX).
   */
  showPlanFollowReadonly: boolean;
};

const VERIFY_REPAIR_DESK_TITLE = 'Verification repair';
const REPAIR_FIX_ID = 'repair_fix';
const REPAIR_REVERIFY_ID = 'repair_reverify';
const EMPTY_OFFER: RunOffer = { kind: 'none', label: '', prompt: '' };

function looksLikeBarePath(text: string): boolean {
  const t = text.trim();
  return (
    /^(?:[\w@.-]+\/)+[\w@.-]+(?:\.\w+)?$/.test(t) || /^(?:\.\.?\/)/.test(t)
  );
}

export function isPathDumpTitle(text: string): boolean {
  const trimmed = text.replace(/\s+/g, ' ').trim();
  if (trimmed.length === 0) return true;
  if (/^`[^`]+`$/.test(trimmed)) return true;
  if (looksLikeBarePath(trimmed)) return true;
  const parts = trimmed
    .split(/\s*(?:,|&|and)\s*/i)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (
    parts.length >= 2 &&
    parts.every(
      (part) => /^`[^`]+`$/.test(part) || looksLikeBarePath(part),
    )
  ) {
    return true;
  }
  const unquoted = trimmed.replace(/`/g, '');
  if (/^folders(?:\s*\/\s*files)?$/i.test(unquoted)) return true;
  if (/^folders\s+and\s+folders\/files$/i.test(unquoted)) return true;
  return false;
}

function isEvidenceOrStatusTitle(text: string): boolean {
  const trimmed = text.trim();
  if (/^exit code:\s*\d+/i.test(trimmed)) return true;
  if (/^\d+\s+(?:pass(?:ed|ing)?|fail(?:ed|ing)?|skip(?:ped)?)\b/i.test(trimmed)) {
    return true;
  }
  if (/^(?:passed|failed|skipped|ok|error)\b/i.test(trimmed)) return true;
  return false;
}

function isEvidenceOnlyTaskTitles(titles: readonly string[]): boolean {
  return (
    titles.length > 0 &&
    titles.every((title) => isEvidenceOrStatusTitle(title))
  );
}

export function isWeakSeededTaskList(
  taskList: TaskList | null | undefined,
): boolean {
  if (!taskList?.items?.length) return false;
  const titles = taskList.items
    .map((item) => item.title?.trim() ?? '')
    .filter((title) => title.length > 0);
  if (titles.length > 0 && titles.every((title) => isPathDumpTitle(title))) {
    return true;
  }
  if (taskList.source === 'plan') return false;
  if (isEvidenceOnlyTaskTitles(titles)) return true;
  if (taskList.items.length === 1) {
    const title = titles[0] ?? '';
    return /…$|\.\.\.$/.test(title) || /^complete requested work$/i.test(title);
  }
  if (taskList.items.length !== 2) return false;
  const second = titles[1]?.toLowerCase() ?? '';
  return second === 'verify and finish remaining work';
}

export function isVerifyRepairDesk(
  taskList: TaskList | null | undefined,
): boolean {
  if (!taskList?.items?.length) return false;
  if (taskList.title === VERIFY_REPAIR_DESK_TITLE) return true;
  const ids = new Set(taskList.items.map((item) => item.id));
  return ids.has(REPAIR_FIX_ID) && ids.has(REPAIR_REVERIFY_ID);
}

function isDiscoveryDesk(taskList: TaskList | null | undefined): boolean {
  if (!taskList) return false;
  return taskList.purpose === 'discovery' || taskList.source === 'discovery';
}

function openItem(taskList: TaskList | null | undefined) {
  return taskList?.items.find(
    (item) => item.status === 'pending' || item.status === 'active',
  );
}

export function resolveRunOffer(input: {
  taskList?: TaskList | null;
  nextAction?: { kind?: string; prompt?: string } | null;
}): RunOffer {
  const desk = input.taskList;
  if (isDiscoveryDesk(desk) || isWeakSeededTaskList(desk ?? undefined)) {
    return EMPTY_OFFER;
  }

  const nextKind = input.nextAction?.kind?.trim();
  const nextPrompt = input.nextAction?.prompt?.trim();

  if (nextKind === 'verify_repair' || isVerifyRepairDesk(desk ?? undefined)) {
    const open = openItem(desk);
    const title = (open?.title ?? '').replace(
      /^Verification failed(?:\s*·\s*)?/i,
      '',
    );
    const prompt =
      nextPrompt ||
      (title
        ? `Fix verification for ${title}`.slice(0, 160)
        : 'Fix verification');
    return {
      kind: 'verify_repair',
      label: open?.title?.trim() || 'Verification failed',
      prompt,
      ...(open?.detail ? { detail: open.detail } : {}),
    };
  }

  if (nextKind === 'continue_checklist' || nextKind === 'next_campaign_scope') {
    const open = openItem(desk);
    const openCount =
      desk?.items.filter(
        (item) => item.status === 'pending' || item.status === 'active',
      ).length ?? 0;
    return {
      kind: 'plan_continue',
      label: open?.title?.trim() || nextPrompt || 'Continue',
      prompt:
        nextPrompt ||
        (openCount > 1
          ? `Continue: finish remaining checklist (${openCount} open)`
          : open
            ? `Continue: finish ${open.title?.trim() || open.id}`
            : 'Continue: finish remaining checklist.'),
      ...(open?.detail ? { detail: open.detail } : {}),
    };
  }

  const open = openItem(desk);
  if (open) {
    const openCount =
      desk?.items.filter(
        (item) => item.status === 'pending' || item.status === 'active',
      ).length ?? 1;
    return {
      kind: 'plan_continue',
      label: open.title?.trim() || 'Continue',
      prompt:
        openCount > 1
          ? `Continue: finish remaining checklist (${openCount} open)`
          : `Continue: finish ${open.title?.trim() || open.id}`,
      ...(open.detail ? { detail: open.detail } : {}),
    };
  }

  if (nextPrompt) {
    return {
      kind: 'subtle_continue',
      label: nextPrompt.slice(0, 80),
      prompt: nextPrompt,
    };
  }

  return EMPTY_OFFER;
}

function mapEffectiveMode(input: {
  mode: CampaignEngineMode;
  uiMode?: CampaignUiMode | null;
  databaseReadwrite?: boolean;
}): CampaignEngineMode {
  if (input.uiMode === 'review') return 'ask';
  if (input.uiMode === 'database') {
    return input.databaseReadwrite ? 'agent' : 'ask';
  }
  return input.mode;
}

export function resolveCampaignSurface(input: {
  mode: CampaignEngineMode;
  uiMode?: CampaignUiMode | null;
  databaseReadwrite?: boolean;
  taskList?: TaskList | null;
  nextAction?: { kind?: string; prompt?: string } | null;
  hasPendingPlan?: boolean;
  executionStarted?: boolean;
  busy?: boolean;
  suspensionKind?: string | null;
}): CampaignSurface {
  const effectiveMode = mapEffectiveMode(input);
  const busy = Boolean(input.busy);
  const hasPendingPlan = Boolean(input.hasPendingPlan);
  const executionStarted = Boolean(input.executionStarted);
  // Build is Plan→Agent handoff only after a ready plan — never during clarify/
  // approval / continue suspensions.
  const approvalBlocksBuild =
    input.suspensionKind === 'plan_approval_required' ||
    input.suspensionKind === 'clarification_required' ||
    input.suspensionKind === 'continue_required';

  const rawOffer = resolveRunOffer({
    taskList: input.taskList,
    nextAction: input.nextAction,
  });

  if (effectiveMode === 'ask') {
    return {
      effectiveMode,
      offer: EMPTY_OFFER,
      showPlanStripContinue: false,
      showContinueBar: false,
      showVerifyRepair: false,
      showBuild: false,
      allowPersistDesk: false,
      allowCarryDesk: false,
      showPlanFollowReadonly: false,
    };
  }

  if (effectiveMode === 'plan') {
    const showBuild =
      !busy &&
      hasPendingPlan &&
      !executionStarted &&
      !approvalBlocksBuild;
    return {
      effectiveMode,
      offer: EMPTY_OFFER,
      showPlanStripContinue: false,
      showContinueBar: false,
      showVerifyRepair: false,
      showBuild,
      allowPersistDesk: false,
      allowCarryDesk: false,
      // Cursor-like: one Plan-ready surface — strip only once Build/run starts.
      showPlanFollowReadonly: busy || executionStarted,
    };
  }

  // Agent: Continue chips are plan-route only (Build). Typed "continue" still works.
  const showVerifyRepair = !busy && rawOffer.kind === 'verify_repair';
  const hadContinueOffer =
    rawOffer.kind === 'plan_continue' || rawOffer.kind === 'subtle_continue';
  const offer = hadContinueOffer ? EMPTY_OFFER : rawOffer;
  const showPlanStripContinue = false;
  const showContinueBar = false;
  const showBuild =
    !busy &&
    hasPendingPlan &&
    !executionStarted &&
    !approvalBlocksBuild &&
    !showVerifyRepair;

  return {
    effectiveMode,
    offer,
    showPlanStripContinue,
    showContinueBar,
    showVerifyRepair,
    showBuild,
    allowPersistDesk:
      offer.kind !== 'none' || hasPendingPlan || hadContinueOffer,
    allowCarryDesk: hasPendingPlan || hadContinueOffer,
    showPlanFollowReadonly: false,
  };
}
