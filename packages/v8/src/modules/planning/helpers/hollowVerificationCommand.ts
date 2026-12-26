const PACKAGE_MANAGERS = new Set(["npm", "pnpm", "yarn", "bun"]);

/**
 * A verify command must name the script or program that proves the change.
 * Bare package-manager listings do not.
 */
export function isHollowVerificationCommand(command: string): boolean {
  const tokens = command.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
  if (tokens.length === 0) return false;
  const manager = tokens[0]!.toLowerCase();
  if (!PACKAGE_MANAGERS.has(manager)) return false;
  if (tokens.length === 1) return true;
  return tokens.length === 2 && tokens[1]!.toLowerCase() === "run";
}
