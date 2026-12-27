import { existsSync, readdirSync, rmdirSync, statSync } from "node:fs";
import { isAbsolute, join } from "node:path";

export interface ObjectiveVerifyCheck {
  kind: "path_gone" | "path_exists";
  path: string;
}

const PATH_TOKEN =
  /`([^`]+)`|\b((?:[\w.-]+\/)+[\w.-]+\/?|[\w.-]+\/)\b/g;
const TARGET_TREE_FENCE = /```(?:text)?\s*\n([\s\S]*?)```/g;
const MAX_OBJECTIVE_CHECKS = 64;

type ObjectivePlanStep = {
  actionSummary?: string;
  targetRefs?: readonly string[];
  write?: readonly string[];
};

/** Objective finish checks from the ask and plan, not only build/test. */
export function collectObjectiveVerifyChecks(input: {
  message?: string;
  planSteps?: ReadonlyArray<ObjectivePlanStep>;
}): ObjectiveVerifyCheck[] {
  const checks: ObjectiveVerifyCheck[] = [];
  const message = input.message ?? "";
  if (/\b(restructure|reorganize|move|rename|remove|delete)\b/i.test(message)) {
    for (const path of extractPaths(message)) {
      if (shouldBeGone(message, path)) {
        checks.push({ kind: "path_gone", path: normalizeCheckPath(path) });
      }
    }
    for (const path of extractTargetTreePaths(message)) {
      checks.push({ kind: "path_exists", path });
    }
  }
  for (const step of input.planSteps ?? []) {
    checks.push(...planStepChecks(step));
  }
  return uniqueChecks(checks);
}

/**
 * A plan step proves a move or removal only for paths it owns, when its text
 * ties the wording to that path. A read-only step (empty `write`) cannot move
 * or delete anything, and an identifier rename names no owned path.
 */
function planStepChecks(step: ObjectivePlanStep): ObjectiveVerifyCheck[] {
  if (step.write && step.write.length === 0) return [];
  const summary = step.actionSummary ?? "";
  const owned = new Set(
    [...(step.write ?? []), ...(step.targetRefs ?? [])].map(normalizeCheckPath),
  );
  const checks: ObjectiveVerifyCheck[] = [];
  const moved = summary.match(
    /\b(?:move|rename)\s+`?([\w./-]+)`?\s+(?:to|→)\s+`?([\w./-]+)`?/i,
  );
  if (moved?.[1] && moved[2] && owned.has(normalizeCheckPath(moved[1]))) {
    checks.push({ kind: "path_gone", path: normalizeCheckPath(moved[1]) });
    checks.push({ kind: "path_exists", path: normalizeCheckPath(moved[2]) });
  }
  for (const ref of step.targetRefs ?? []) {
    if (shouldBeGone(summary, ref)) {
      checks.push({ kind: "path_gone", path: normalizeCheckPath(ref) });
    }
  }
  return checks;
}

/** Empty directories the ask said to remove are leftover path-gone work. */
export function settleEmptyGonePaths(input: {
  checks: readonly ObjectiveVerifyCheck[];
  workspaceRoot?: string;
}): string[] {
  if (!input.workspaceRoot) return [];
  const removed: string[] = [];
  for (const check of input.checks) {
    if (check.kind !== "path_gone") continue;
    const abs = isAbsolute(check.path)
      ? check.path
      : join(input.workspaceRoot, check.path);
    try {
      if (!existsSync(abs) || !statSync(abs).isDirectory()) continue;
      if (readdirSync(abs).length > 0) continue;
      rmdirSync(abs);
      removed.push(check.path);
    } catch {
      // Leave a stubborn directory for the evaluate step to fail.
    }
  }
  return removed;
}

export function evaluateObjectiveVerifyChecks(input: {
  checks: readonly ObjectiveVerifyCheck[];
  workspaceRoot?: string;
}): { ok: boolean; failed: ObjectiveVerifyCheck[] } {
  if (input.checks.length === 0) {
    return { ok: true, failed: [] };
  }
  // A missing root cannot prove the ask landed. Fail closed.
  if (!input.workspaceRoot) {
    return { ok: false, failed: [...input.checks] };
  }
  const failed = input.checks.filter((check) => {
    const abs = isAbsolute(check.path)
      ? check.path
      : join(input.workspaceRoot!, check.path);
    const exists = existsSync(abs);
    return check.kind === "path_gone" ? exists : !exists;
  });
  return { ok: failed.length === 0, failed };
}

const OBJECTIVE_FAILURE_PATH_LIMIT = 6;

/** Host-facing failure naming the paths whose objective check failed. */
export function describeObjectiveFailure(
  failed: readonly ObjectiveVerifyCheck[],
): { code: string; message: string } {
  const part = (kind: ObjectiveVerifyCheck["kind"], label: string) => {
    const paths = failed.filter((check) => check.kind === kind).map((check) => check.path);
    if (paths.length === 0) return undefined;
    const shown = paths.slice(0, OBJECTIVE_FAILURE_PATH_LIMIT).map((path) => `\`${path}\``);
    const more = paths.length - shown.length;
    return `${label}: ${shown.join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
  };
  const parts = [
    part("path_gone", "still present but expected removed"),
    part("path_exists", "missing but expected"),
  ].filter((item): item is string => Boolean(item));
  return {
    code: "objective_verify_failed",
    message: `Objective check failed${parts.length > 0 ? ` (${parts.join("; ")})` : ""}.`,
  };
}

function extractPaths(message: string): string[] {
  const found: string[] = [];
  for (const match of message.matchAll(PATH_TOKEN)) {
    const raw = (match[1] ?? match[2] ?? "").replace(/\\/g, "/").trim();
    if (raw) found.push(raw.replace(/^\.\//, ""));
  }
  return found;
}

function extractTargetTreePaths(message: string): string[] {
  if (!/\b(restructure|reorganize)\b/i.test(message)) return [];
  const found: string[] = [];
  for (const fence of message.matchAll(TARGET_TREE_FENCE)) {
    for (const line of (fence[1] ?? "").split("\n")) {
      const path = line.trim().replace(/\\/g, "/");
      if (/^[\w.-]+(?:\/[\w.-]+)+$/.test(path) || /^[\w.-]+\.\w+$/.test(path)) {
        found.push(path);
      }
    }
  }
  return found;
}

function shouldBeGone(message: string, path: string): boolean {
  const variants = pathVariants(path);
  return variants.some((candidate) => {
    const escaped = candidate.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return (
      new RegExp(
        `(?:remove|delete)\\b[^\\n]{0,80}${escaped}|${escaped}[^\\n]{0,40}(?:gone|removed|empty)`,
        "i",
      ).test(message) ||
      new RegExp(
        `(?:move|rename)\\s+\`?${escaped}\`?\\s+(?:to|→)`,
        "i",
      ).test(message)
    );
  });
}

function pathVariants(path: string): string[] {
  const trimmed = path.replace(/\/+$/, "");
  return trimmed && trimmed !== path ? [path, trimmed, `${trimmed}/`] : [path];
}

function normalizeCheckPath(path: string): string {
  return path.replace(/\\/g, "/").replace(/\/+$/, "") || path;
}

function uniqueChecks(checks: ObjectiveVerifyCheck[]): ObjectiveVerifyCheck[] {
  const seen = new Set<string>();
  const out: ObjectiveVerifyCheck[] = [];
  for (const check of checks) {
    const path = normalizeCheckPath(check.path);
    if (!path || /^\.[A-Za-z0-9]+$/.test(path)) continue;
    const key = `${check.kind}:${path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...check, path });
  }
  return out.slice(0, MAX_OBJECTIVE_CHECKS);
}
