/**
 * Host-neutral Continue / Fix verification offer from runtime result surfaces.
 * Desktop, CLI, and VS Code MUST use this — do not re-derive desk ownership.
 */

import type { TaskList } from "../../../modules/task-list";
import { isWeakSeededTaskList } from "../plan/DeriveTaskListAfterPlan";
import { isVerifyRepairDesk } from "../task/SealVerifyRepairDesk";

export type RunOfferKind =
  | "none"
  | "plan_continue"
  | "verify_repair"
  | "subtle_continue";

export type RunOffer = {
  kind: RunOfferKind;
  /** Short UI label / TTY hint. */
  label: string;
  /** Prompt to submit when the user accepts the offer. */
  prompt: string;
  /** Optional longer tooltip / detail. */
  detail?: string;
};

function isDiscoveryDesk(taskList: TaskList | null | undefined): boolean {
  if (!taskList) return false;
  return taskList.purpose === "discovery" || taskList.source === "discovery";
}

function openItem(taskList: TaskList | null | undefined) {
  return taskList?.items.find(
    (item) => item.status === "pending" || item.status === "active",
  );
}

/**
 * Resolve what the host should show after a run settles.
 * Prefer structured `nextAction.kind` when present; otherwise derive from desk.
 */
export function resolveRunOffer(input: {
  taskList?: TaskList | null;
  nextAction?: { kind?: string; prompt?: string } | null;
}): RunOffer {
  const desk = input.taskList;
  if (isDiscoveryDesk(desk) || isWeakSeededTaskList(desk ?? undefined)) {
    return { kind: "none", label: "", prompt: "" };
  }

  const nextKind = input.nextAction?.kind?.trim();
  const nextPrompt = input.nextAction?.prompt?.trim();

  if (nextKind === "verify_repair" || isVerifyRepairDesk(desk ?? undefined)) {
    const open = openItem(desk);
    const title = (open?.title ?? "").replace(
      /^Verification failed(?:\s*·\s*)?/i,
      "",
    );
    const prompt =
      nextPrompt ||
      (title
        ? `Fix verification for ${title}`.slice(0, 160)
        : "Fix verification");
    return {
      kind: "verify_repair",
      label: open?.title?.trim() || "Verification failed",
      prompt,
      ...(open?.detail ? { detail: open.detail } : {}),
    };
  }

  if (nextKind === "continue_checklist" || nextKind === "next_campaign_scope") {
    const open = openItem(desk);
    const openCount =
      desk?.items.filter(
        (item) => item.status === "pending" || item.status === "active",
      ).length ?? 0;
    return {
      kind: "plan_continue",
      label: open?.title?.trim() || nextPrompt || "Continue",
      prompt:
        nextPrompt ||
        (openCount > 1
          ? `Continue: finish remaining checklist (${openCount} open)`
          : open
            ? `Continue: finish ${open.title?.trim() || open.id}`
            : "Continue: finish remaining checklist."),
      ...(open?.detail ? { detail: open.detail } : {}),
    };
  }

  const open = openItem(desk);
  if (open) {
    const openCount =
      desk?.items.filter(
        (item) => item.status === "pending" || item.status === "active",
      ).length ?? 1;
    return {
      kind: "plan_continue",
      label: open.title?.trim() || "Continue",
      prompt:
        openCount > 1
          ? `Continue: finish remaining checklist (${openCount} open)`
          : `Continue: finish ${open.title?.trim() || open.id}`,
      ...(open.detail ? { detail: open.detail } : {}),
    };
  }

  if (nextPrompt) {
    return {
      kind: "subtle_continue",
      label: nextPrompt.slice(0, 80),
      prompt: nextPrompt,
    };
  }

  return { kind: "none", label: "", prompt: "" };
}
