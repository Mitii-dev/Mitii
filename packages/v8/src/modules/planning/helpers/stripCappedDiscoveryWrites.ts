import type { PlanStep } from "../contracts";
import { PLAN_STEP_PATH_LIMITS } from "../rules";
import {
  askNamesPath,
  isFollowOrFocusReadReason,
  isUnreadSurveyReadReason,
} from "./DiscoveryEvidenceReasons";

/**
 * When discovery hit the cap, unread peek/glob paths stay evidence.
 * Sampled files were actually read, so a draft may still write them.
 * Unnamed follow/peek paths leave Change `write` unless the ask named them.
 */
export function stripCappedDiscoveryWrites(params: {
  step: PlanStep;
  filesRead: readonly { path: string; reason: string }[];
  query: string;
  changeLike: boolean;
}): PlanStep | undefined {
  if (!params.changeLike) return params.step;

  const evidenceOnly = new Set(
    params.filesRead
      .filter(
        (file) =>
          (isUnreadSurveyReadReason(file.reason) ||
            isFollowOrFocusReadReason(file.reason)) &&
          !askNamesPath(params.query, file.path),
      )
      .map((file) => normalize(file.path)),
  );
  if (evidenceOnly.size === 0) return params.step;

  const writeIn =
    params.step.write !== undefined
      ? params.step.write
      : params.step.targetRefs;
  const write = writeIn.filter((path) => !evidenceOnly.has(normalize(path)));
  const stripped = writeIn.filter((path) => evidenceOnly.has(normalize(path)));
  if (stripped.length === 0) return params.step;

  const targetRefs = params.step.targetRefs.filter(
    (path) => !evidenceOnly.has(normalize(path)) || write.includes(path),
  );
  const mustRead = unique([
    ...(params.step.mustRead ?? []),
    ...stripped,
  ]).filter((path) => !write.includes(path));

  if (write.length === 0 && targetRefs.length === 0) {
    return undefined;
  }

  return {
    ...params.step,
    targetRefs: unique([...write, ...targetRefs]).slice(
      0,
      PLAN_STEP_PATH_LIMITS.targetRefs,
    ),
    write,
    ...(mustRead.length > 0
      ? { mustRead: mustRead.slice(0, PLAN_STEP_PATH_LIMITS.mustRead) }
      : {}),
  };
}

function normalize(path: string): string {
  return path.replace(/\\/g, "/").replace(/^\.\//, "").trim();
}

function unique(paths: readonly string[]): string[] {
  return [...new Set(paths.map(normalize).filter(Boolean))];
}
