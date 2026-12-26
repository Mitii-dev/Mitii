import { isHollowVerificationCommand } from "./hollowVerificationCommand";
import { isNonTerminatingCommand } from "./nonTerminatingCommand";

const PROSE =
  /\s+(?:passes|passed|writes|reports|exits|lists|accepts|confirms|shows)\b.*$/i;

/**
 * Keep the executable command and drop trailing result prose.
 */
export function cleanVerificationCommands(
  commands: readonly string[],
): string[] {
  const cleaned: string[] = [];
  for (const raw of commands) {
    const command = raw.trim().replace(PROSE, "").trim();
    if (!command) continue;
    if (!/^(?:pnpm|npm|yarn|bun|npx|node|python|pytest|cargo|go|vitest)\b/.test(command)) {
      continue;
    }
    if (isHollowVerificationCommand(command)) continue;
    if (isNonTerminatingCommand(command)) continue;
    if (!cleaned.includes(command)) cleaned.push(command.slice(0, 300));
  }
  return cleaned;
}
