import type { PlanArtifact } from "../contracts";
import { extractDeclaredSymbols } from "./extractDeclaredSymbols";

/**
 * Attach declared symbols that a step names to that step.
 */
export function attachStepSymbols(
  plan: PlanArtifact,
  filesRead: readonly { path: string; excerpt?: string; symbols?: readonly string[] }[],
): PlanArtifact {
  const declared = filesRead.flatMap((file) => [
    ...(file.symbols ?? []),
    ...(file.excerpt ? extractDeclaredSymbols(file.excerpt) : []),
  ]);
  if (declared.length === 0) return plan;
  return {
    ...plan,
    phases: plan.phases.map((phase) => ({
      ...phase,
      steps: phase.steps.map((step) => {
        const text = `${step.intent} ${step.actionSummary}`;
        const symbols = [
          ...new Set(
            declared.filter(
              (name) => isPlanSymbol(name) && namesSymbol(text, name),
            ),
          ),
        ].slice(0, 8);
        if (symbols.length > 0) return { ...step, symbols };
        const kept = (step.symbols ?? []).filter((name) => isPlanSymbol(name));
        return kept.length > 0 ? { ...step, symbols: kept } : step;
      }),
    })),
  };
}

function isPlanSymbol(name: string): boolean {
  return name.length >= 3 && !/^(dir|path|file|item|index|name|args)$/.test(name);
}

function namesSymbol(text: string, name: string): boolean {
  return new RegExp(`\\b${escapeRegExp(name)}\\b`).test(text);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
