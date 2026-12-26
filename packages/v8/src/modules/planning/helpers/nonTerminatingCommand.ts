const PACKAGE_MANAGERS = new Set(["npm", "pnpm", "yarn", "bun"]);
const RUNNERS = new Set(["npx", "pnpx", "bunx"]);
/** Script or subcommand names that conventionally keep running until stopped. */
const LONG_LIVED = new Set(["dev", "start", "serve", "watch", "preview", "open"]);
const LONG_LIVED_FLAGS = new Set(["--watch", "--open", "--serve"]);

/**
 * A verify command must exit on its own. Dev servers, watchers, and report
 * viewers never do, so they cannot prove a change.
 */
export function isNonTerminatingCommand(command: string): boolean {
  const tokens = command.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;
  if (tokens.some((token) => LONG_LIVED_FLAGS.has(token.toLowerCase()))) {
    return true;
  }
  const head = tokens[0]!.toLowerCase();
  if (PACKAGE_MANAGERS.has(head)) {
    const script = tokens[1]?.toLowerCase() === "run" ? tokens[2] : tokens[1];
    return script ? isLongLivedName(script) : false;
  }
  const subcommand = RUNNERS.has(head) ? tokens[2] : tokens[1];
  return subcommand ? LONG_LIVED.has(subcommand.toLowerCase()) : false;
}

function isLongLivedName(script: string): boolean {
  const segments = script.toLowerCase().split(":");
  return LONG_LIVED.has(segments.at(-1)!) || LONG_LIVED.has(segments[0]!);
}
