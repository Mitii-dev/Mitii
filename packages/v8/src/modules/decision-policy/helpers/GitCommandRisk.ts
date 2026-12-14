import { assessment, type CommandRiskAssessment } from "./CommandRiskTypes";

/** `git` global options that take a separate value argument. */
const GLOBAL_OPTIONS_WITH_VALUE = new Set([
  "-C",
  "-c",
  "--git-dir",
  "--work-tree",
  "--namespace",
  "--exec-path",
]);

const FORCE_PUSH_FLAGS = new Set([
  "-f",
  "--force",
  "--delete",
  "-d",
  "--mirror",
  "--prune",
]);

function hasFlag(args: readonly string[], ...flags: string[]): boolean {
  return args.some(
    (arg) =>
      flags.includes(arg) ||
      flags.some((flag) => flag.startsWith("--") && arg.startsWith(`${flag}=`)),
  );
}

function firstPositional(args: readonly string[]): string | undefined {
  return args.find((arg) => !arg.startsWith("-"));
}

/** The subcommand and its arguments, skipping git's global options. */
export function splitGitInvocation(
  tokens: readonly string[],
): { subcommand: string; args: string[] } | undefined {
  let index = 1;
  while (index < tokens.length) {
    const token = tokens[index]!;
    if (GLOBAL_OPTIONS_WITH_VALUE.has(token)) {
      index += 2;
      continue;
    }
    if (token.startsWith("-")) {
      index += 1;
      continue;
    }
    return { subcommand: token, args: tokens.slice(index + 1) };
  }
  return undefined;
}

/**
 * What a git command does to the working tree, history, or a remote. Reads and
 * ordinary commits are routine; discarding work or rewriting history is
 * destructive; reaching a remote leaves the workspace.
 */
export function assessGitCommand(
  tokens: readonly string[],
): CommandRiskAssessment | undefined {
  const call = splitGitInvocation(tokens);
  if (!call) return undefined;
  const { subcommand, args } = call;
  const destructive = (code: string, detail: string) =>
    assessment("destructive", `command_risk_git_${code}`, detail);

  switch (subcommand) {
    case "push": {
      const forced =
        hasFlag(args, ...FORCE_PUSH_FLAGS, "--force-with-lease") ||
        args.some((arg) => arg.startsWith(":") || arg.startsWith("+"));
      return forced
        ? assessment(
            "critical",
            "command_risk_git_force_push",
            "Force-pushes or deletes remote history.",
          )
        : assessment(
            "outside_workspace",
            "command_risk_git_remote_write",
            "Pushes commits to a remote repository.",
          );
    }
    case "reset":
      return hasFlag(args, "--hard", "--merge", "--keep")
        ? destructive("reset_hard", "Discards working-tree changes.")
        : undefined;
    case "clean":
      return hasFlag(args, "-n", "--dry-run")
        ? undefined
        : destructive("clean", "Deletes untracked files.");
    case "checkout":
    case "switch":
      return hasFlag(args, "--", "-f", "--force", "--discard-changes") ||
        args.includes(".")
        ? destructive("discard_changes", "Overwrites working-tree files.")
        : undefined;
    case "restore":
      return hasFlag(args, "--staged", "-S") &&
        !hasFlag(args, "--worktree", "-W")
        ? undefined
        : destructive("restore", "Overwrites working-tree files.");
    case "stash": {
      const action = firstPositional(args);
      return action === "list" || action === "show"
        ? undefined
        : destructive("stash", "Moves or drops uncommitted changes.");
    }
    case "branch":
      return hasFlag(args, "-D", "-d", "--delete", "-M", "-f", "--force")
        ? destructive("branch_delete", "Deletes or force-moves a branch.")
        : undefined;
    case "tag":
      return hasFlag(args, "-d", "--delete", "-f", "--force")
        ? destructive("tag_delete", "Deletes or moves a tag.")
        : undefined;
    case "commit":
      return hasFlag(args, "--amend")
        ? destructive("amend", "Rewrites the previous commit.")
        : undefined;
    case "rebase":
    case "filter-branch":
    case "filter-repo":
    case "replace":
    case "update-ref":
    case "prune":
    case "mv":
      return destructive("history_rewrite", "Rewrites history or moves tracked files.");
    case "rm":
      return hasFlag(args, "--cached")
        ? undefined
        : destructive("rm", "Deletes tracked files.");
    case "gc":
      return hasFlag(args, "--prune")
        ? destructive("prune", "Permanently drops unreachable objects.")
        : undefined;
    case "reflog": {
      const action = firstPositional(args);
      return action === "expire" || action === "delete"
        ? destructive("reflog", "Drops recovery history.")
        : undefined;
    }
    case "worktree": {
      const action = firstPositional(args);
      return action === "remove" || action === "prune"
        ? destructive("worktree_remove", "Removes a working tree.")
        : undefined;
    }
    case "config":
      return hasFlag(args, "--global", "--system")
        ? assessment(
            "outside_workspace",
            "command_risk_git_global_config",
            "Changes git configuration outside this repository.",
          )
        : undefined;
    default:
      return undefined;
  }
}
