/**
 * Argv prefixes enabled when a grant includes the `git_write` effect.
 * Effect → capability: not message-gated.
 */
export const GIT_WRITE_COMMAND_PREFIXES = [
  "git restore",
  "git checkout",
  "git clean",
  "git reset",
  "git stash",
] as const;
