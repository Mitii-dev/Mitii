import type {
  DiscoveredPlanStep,
  PlanningParsedInput,
} from "../contracts";
import { filterInventedVerificationCommands } from "./draftAntiInvent";
import { cleanVerificationCommands } from "./cleanVerificationCommands";
import { dropInventedFlagCommands } from "./dropInventedFlagCommands";
import { filterPlanVerificationCommands } from "./filterPlanVerificationCommands";
import { preferDeclaredVerificationCommands } from "./preferDeclaredVerificationCommands";

/**
 * Assemble prove-the-change commands.
 * Start from the draft list. Discovery hints join only when a Verify step
 * already names them, or when the draft listed none.
 */
export function resolveVerificationCommands(params: {
  draftCommands: readonly string[];
  steps: readonly DiscoveredPlanStep[];
  input: PlanningParsedInput;
  inventedPackages: readonly string[];
}): string[] {
  const fromDraft = filterInventedVerificationCommands(
    cleanVerificationCommands(params.draftCommands.map((item) => item.trim())),
    params.inventedPackages,
  );
  const fromHints = (params.input.discoveryBrief?.verificationHints ?? [])
    .map((hint) => hint.command?.trim() ?? "")
    .filter((value) => value.length > 0)
    .filter(
      (command) =>
        fromDraft.length === 0 || verifyStepNamesCommand(params.steps, command),
    );

  const merged = uniqueStrings([...fromDraft, ...fromHints]);
  const hasRepoScript = merged.some((command) =>
    /^(pnpm|npm|yarn|bun)\b/.test(command),
  );
  const filtered = merged
    .filter((command) => {
      if (!hasRepoScript) return true;
      return !/^(node --check|git diff --check)\b/.test(command);
    })
    .slice(0, 12);
  return filterPlanVerificationCommands(
    dropInventedFlagCommands(
      preferDeclaredVerificationCommands(
        filtered,
        params.input.discoveryBrief,
      ),
      params.input.discoveryBrief,
    ),
    params.input.query,
  );
}

function verifyStepNamesCommand(
  steps: readonly DiscoveredPlanStep[],
  command: string,
): boolean {
  const needle = command.trim();
  if (!needle) return false;
  return steps.some((step) => {
    if (step.phaseHint !== "verify") return false;
    return [step.verification, step.actionSummary, step.intent, step.expectedOutcome]
      .filter((text): text is string => Boolean(text))
      .some((text) => namesCommandWhole(text, needle));
  });
}

/** `pnpm test` names `pnpm test` or `pnpm test -- x`, never `pnpm test:smoke`. */
function namesCommandWhole(text: string, needle: string): boolean {
  let from = text.indexOf(needle);
  while (from >= 0) {
    const next = text[from + needle.length];
    if (next === undefined || /[\s`'"]/.test(next)) return true;
    from = text.indexOf(needle, from + 1);
  }
  return false;
}

function uniqueStrings(values: readonly string[]): string[] {
  return [...new Set(values.filter((value) => value.length > 0))];
}
