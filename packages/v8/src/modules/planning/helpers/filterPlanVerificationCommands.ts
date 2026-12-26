import { isNonTerminatingCommand } from "./nonTerminatingCommand";

/**
 * Keep verification commands that prove the change without starting interactive work.
 */
export function filterPlanVerificationCommands(
  commands: readonly string[],
  objective = "",
): string[] {
  const ask = objective.toLowerCase();
  return commands.filter((command) => {
    const text = command.trim();
    const lower = text.toLowerCase();
    if (isNonTerminatingCommand(text)) return false;
    if (/\bbench\b/.test(lower) && !/\bbench\b/.test(ask)) return false;
    if (/\bcases:open\b/.test(lower) || /\bcases\b.*--open\b/.test(lower)) {
      return false;
    }
    if (/\bcase:new\b/.test(lower) && /--open\b/.test(lower)) return false;
    if (
      /\bcase:new\b/.test(lower) &&
      !/--dry-run\b/.test(lower) &&
      !/--yes\b/.test(lower) &&
      !/\bcase:new\b/.test(ask)
    ) {
      return false;
    }
    if (/\bpreflight\b/.test(lower) && !/\bpreflight\b/.test(ask)) return false;
    return text.length > 0;
  });
}
