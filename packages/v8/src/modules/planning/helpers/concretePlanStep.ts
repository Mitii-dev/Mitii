/**
 * Whether one plan step names real work: a concrete scope or write target, or
 * a package-manager command that changes the workspace (dependency installs
 * have no file edit to point at beyond the manifest).
 */
import {
  PACKAGE_MANAGER_MUTATIONS,
  type PackageManagerMutation,
} from "../rules/packageManagerMutations";
import { isConcretePlanTargetRef } from "./concretePlanTargets";

export type ConcretePlanStepShape = {
  targetRefs?: readonly string[];
  write?: readonly string[];
  intent?: string;
  actionSummary?: string;
};

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function mutationPattern(entry: PackageManagerMutation): RegExp {
  const subcommands = entry.subcommands
    .map((sub) => sub.trim().split(/\s+/).map(escapeRegExp).join("\\s+"))
    .join("|");
  // Program names are matched case-sensitively so prose ("Go get…") is not a command.
  return new RegExp(
    `(?:^|[\\s\`'"(])${escapeRegExp(entry.program)}(?:\\s+--?[\\w-]+(?:=\\S+)?)*\\s+(?:${subcommands})(?=$|[\\s\`'")])`,
  );
}

const DEFAULT_PATTERNS = PACKAGE_MANAGER_MUTATIONS.map(mutationPattern);

/** True when the text names a package-manager command that mutates the workspace. */
export function namesPackageManagerMutation(
  text: string | undefined,
  mutations?: readonly PackageManagerMutation[],
): boolean {
  if (!text) return false;
  const patterns = mutations ? mutations.map(mutationPattern) : DEFAULT_PATTERNS;
  return patterns.some((pattern) => pattern.test(text));
}

export function isConcretePlanStep(step: ConcretePlanStepShape): boolean {
  if ((step.targetRefs ?? []).some((ref) => isConcretePlanTargetRef(ref))) return true;
  if ((step.write ?? []).some((ref) => isConcretePlanTargetRef(ref))) return true;
  return (
    namesPackageManagerMutation(step.intent) ||
    namesPackageManagerMutation(step.actionSummary)
  );
}
