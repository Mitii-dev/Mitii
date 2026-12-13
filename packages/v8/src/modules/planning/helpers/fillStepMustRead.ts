import type { PlanArtifact } from "../contracts";
import { extractImportPaths } from "./extractImportPaths";

/**
 * Give each change step the discovery files it should read before editing.
 */
export function fillStepMustRead(
  plan: PlanArtifact,
  filesRead: readonly { path: string; excerpt?: string }[],
): PlanArtifact {
  const observed = filesRead.map((file) => file.path);
  if (observed.length === 0) return plan;
  const observedSet = new Set(observed);
  return {
    ...plan,
    phases: plan.phases.map((phase) => ({
      ...phase,
      steps: phase.steps.map((step) => {
        // Write paths are settlement targets — never promote them into mustRead.
        const writePaths =
          step.write !== undefined ? step.write : step.targetRefs;
        const writeSet = new Set(writePaths);
        const existing = (step.mustRead ?? []).filter(
          (path) => !writeSet.has(path),
        );
        if (existing.length > 0) {
          const importedExisting = filesRead.flatMap((file) =>
            writeSet.has(file.path) && file.excerpt
              ? extractImportPaths(file.path, file.excerpt)
              : [],
          );
          const reads = unique([
            ...existing,
            ...importedExisting.filter(
              (path) => observedSet.has(path) && !writeSet.has(path),
            ),
          ]).slice(0, 8);
          return { ...step, mustRead: reads };
        }
        const imported = filesRead.flatMap((file) =>
          writeSet.has(file.path) && file.excerpt
            ? extractImportPaths(file.path, file.excerpt)
            : [],
        );
        const stepText = `${step.intent} ${step.actionSummary}`.toLowerCase();
        const related = observed
          .filter((path) =>
            writePaths.some((target) => sharesNeighborhood(path, target)),
          )
          .filter((path) => !writeSet.has(path))
          .filter((path) => isStepRead(path, stepText, imported));
        const reads = unique([
          ...existing,
          ...imported.filter((path) => observedSet.has(path) && !writeSet.has(path)),
          ...related,
        ]).slice(0, 8);
        return reads.length > 0 ? { ...step, mustRead: reads } : step;
      }),
    })),
  };
}

function isStepRead(
  path: string,
  stepText: string,
  imported: readonly string[],
): boolean {
  if (imported.includes(path)) return true;
  const base = path.replace(/\\/g, "/").split("/").pop()?.toLowerCase() ?? "";
  if (base && stepText.includes(base)) return true;
  return /\.(?:ya?ml|json)$/i.test(path) && stepText.includes(base.replace(/\.[^.]+$/, ""));
}

function sharesNeighborhood(path: string, target: string): boolean {
  const left = path.replace(/\\/g, "/");
  const right = target.replace(/\\/g, "/");
  if (left === right) return true;
  const leftDir = left.split("/").slice(0, -1).join("/");
  const rightDir = right.split("/").slice(0, -1).join("/");
  return Boolean(leftDir && rightDir && (leftDir === rightDir || left.startsWith(`${rightDir}/`)));
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}
