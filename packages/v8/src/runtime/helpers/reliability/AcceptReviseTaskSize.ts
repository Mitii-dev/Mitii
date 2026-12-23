import { existsSync } from "node:fs";
import { isAbsolute, join } from "node:path";

import type { TaskSizeBand, TaskSizeState } from "./RunReliability";
import { isTaskSizeBand, taskSizeRank } from "./RunReliability";

export interface ReviseTaskSizeClaim {
  newSize?: unknown;
  reason?: unknown;
  evidencePaths?: unknown;
}

export interface AcceptReviseTaskSizeResult {
  ok: boolean;
  reasonCode: string;
  content: string;
  requested?: { band: TaskSizeBand; reason: string; evidencePaths: string[] };
}

function asPaths(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.replace(/\\/g, "/").trim())
    .filter(Boolean)
    .slice(0, 16);
}

function pathKnown(path: string, known: ReadonlySet<string>, root?: string): boolean {
  const normalized = path.replace(/\\/g, "/").replace(/^\.\//, "");
  if (known.has(normalized) || known.has(path)) return true;
  if (!root) return false;
  const abs = isAbsolute(normalized) ? normalized : join(root, normalized);
  return existsSync(abs);
}

export function acceptReviseTaskSize(input: {
  claim: ReviseTaskSizeClaim;
  taskSize?: TaskSizeState;
  knownPaths: readonly string[];
  workspaceRoot?: string;
  writeCapable: boolean;
}): AcceptReviseTaskSizeResult {
  if (!input.writeCapable) {
    return refuse("revise_task_size_not_execute", "Size changes are only offered on write-capable execute.");
  }
  const current = input.taskSize;
  if (!current || current.band === "large") {
    return refuse("revise_task_size_cannot_rise", "Task size cannot rise further.");
  }
  if (!isTaskSizeBand(input.claim.newSize) || input.claim.newSize === "small") {
    return refuse("revise_task_size_invalid", "newSize must be medium or large.");
  }
  if (taskSizeRank(input.claim.newSize) <= taskSizeRank(current.band)) {
    return refuse("revise_task_size_downsize_refused", "Size may only move up.");
  }
  const reason =
    typeof input.claim.reason === "string" ? input.claim.reason.trim() : "";
  if (reason.length === 0) {
    return refuse("revise_task_size_reason_required", "reason is required.");
  }
  const evidencePaths = asPaths(input.claim.evidencePaths);
  if (evidencePaths.length === 0) {
    return refuse(
      "revise_task_size_evidence_required",
      "Provide evidencePaths that were read or exist this run.",
    );
  }
  const known = new Set(
    input.knownPaths.map((path) => path.replace(/\\/g, "/").replace(/^\.\//, "")),
  );
  const unread = evidencePaths.filter(
    (path) => !pathKnown(path, known, input.workspaceRoot),
  );
  if (unread.length > 0) {
    return refuse(
      "revise_task_size_unread_paths",
      `Evidence paths were not read this run: ${unread.join(", ")}`,
    );
  }
  return {
    ok: true,
    reasonCode: "revise_task_size_accepted",
    content: JSON.stringify({
      ok: true,
      reason: "revise_task_size_accepted",
      detail: "Runtime stored the upsize request. Continue; promotion happens next.",
    }),
    requested: { band: input.claim.newSize, reason, evidencePaths },
  };
}

function refuse(reasonCode: string, detail: string): AcceptReviseTaskSizeResult {
  return {
    ok: false,
    reasonCode,
    content: JSON.stringify({ ok: false, reason: reasonCode, detail }),
  };
}
