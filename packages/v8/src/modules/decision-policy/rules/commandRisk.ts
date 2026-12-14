import type { ApprovalMode } from "../contracts/output/ToolGrant";

/**
 * What a command can do to the world, independent of any vendor or language.
 * Ordered by severity: a compound command takes the highest class it contains.
 *
 * - `routine`           reads, builds, tests, and edits inside the workspace
 * - `destructive`       discards data inside the workspace (delete, overwrite,
 *                       rewrite history, kill processes)
 * - `outside_workspace` reaches beyond the repository: paths outside the
 *                       root, the user's home, remotes, global installs
 * - `critical`          privileged, system-level, publishing, or destructive
 *                       beyond the workspace
 */
export const COMMAND_RISKS = [
  "routine",
  "destructive",
  "outside_workspace",
  "critical",
] as const;
export type CommandRisk = (typeof COMMAND_RISKS)[number];

export const COMMAND_RISK_RANK: Readonly<Record<CommandRisk, number>> = {
  routine: 0,
  destructive: 1,
  outside_workspace: 2,
  critical: 3,
};

/**
 * Which classes pause for the user in each approval mode.
 * Ask-for-approval asks for all; Approve-for-me lets routine work through;
 * Full access also lets destructive work inside the workspace through. The
 * classes that leave the workspace or are privileged always ask.
 */
export const COMMAND_RISK_REQUIRES_APPROVAL: Readonly<
  Record<ApprovalMode, Readonly<Record<CommandRisk, boolean>>>
> = {
  every_mutation: {
    routine: true,
    destructive: true,
    outside_workspace: true,
    critical: true,
  },
  when_required: {
    routine: false,
    destructive: true,
    outside_workspace: true,
    critical: true,
  },
  never: {
    routine: false,
    destructive: false,
    outside_workspace: true,
    critical: true,
  },
};

/** Programs that run with elevated or system-wide authority. */
export const PRIVILEGED_PROGRAMS: ReadonlySet<string> = new Set([
  "sudo",
  "doas",
  "su",
  "pkexec",
  "runas",
]);

/** Programs that change the machine, not the repository. */
export const SYSTEM_PROGRAMS: ReadonlySet<string> = new Set([
  "dd",
  "mkfs",
  "fdisk",
  "parted",
  "diskutil",
  "mount",
  "umount",
  "shutdown",
  "reboot",
  "halt",
  "poweroff",
  "launchctl",
  "systemctl",
  "service",
  "crontab",
  "iptables",
  "ufw",
  "passwd",
  "useradd",
  "userdel",
  "chroot",
]);

/** Programs that delete or overwrite what they are pointed at. */
export const DESTRUCTIVE_PROGRAMS: ReadonlySet<string> = new Set([
  "rm",
  "rmdir",
  "unlink",
  "shred",
  "srm",
  "mv",
  "truncate",
  "kill",
  "killall",
  "pkill",
]);

/** Programs that become destructive when applied recursively. */
export const RECURSIVE_DESTRUCTIVE_PROGRAMS: ReadonlySet<string> = new Set([
  "chmod",
  "chown",
  "chgrp",
]);

/** Programs that install into the machine or publish to a registry. */
export const SYSTEM_PACKAGE_PROGRAMS: ReadonlySet<string> = new Set([
  "brew",
  "apt",
  "apt-get",
  "yum",
  "dnf",
  "pacman",
  "apk",
  "snap",
  "choco",
  "winget",
  "port",
]);

/** Package managers whose `publish`-style subcommands leave the repository. */
export const REGISTRY_PROGRAMS: ReadonlySet<string> = new Set([
  "npm",
  "pnpm",
  "yarn",
  "cargo",
  "gem",
  "twine",
  "poetry",
  "pip",
  "pip3",
  "mvn",
  "gradle",
]);

export const REGISTRY_PUBLISH_SUBCOMMANDS: ReadonlySet<string> = new Set([
  "publish",
  "unpublish",
  "deprecate",
  "login",
  "logout",
  "adduser",
  "owner",
  "dist-tag",
  "upload",
  "yank",
]);

/** Infrastructure tools whose mutating subcommands act on remote systems. */
export const REMOTE_INFRA_PROGRAMS: ReadonlyMap<string, ReadonlySet<string>> =
  new Map([
    ["kubectl", new Set(["delete", "apply", "replace", "patch", "drain", "scale"])],
    ["helm", new Set(["install", "upgrade", "uninstall", "rollback"])],
    ["terraform", new Set(["apply", "destroy", "import", "taint"])],
    ["tofu", new Set(["apply", "destroy", "import", "taint"])],
    ["aws", new Set(["rm", "rb", "delete", "terminate", "deploy"])],
    ["gcloud", new Set(["delete", "deploy"])],
    ["az", new Set(["delete", "deploy"])],
  ]);

/** Container tools: these subcommands discard images, containers, or volumes. */
export const CONTAINER_PROGRAMS: ReadonlySet<string> = new Set([
  "docker",
  "podman",
  "nerdctl",
]);
export const CONTAINER_DESTRUCTIVE_SUBCOMMANDS: ReadonlySet<string> = new Set([
  "rm",
  "rmi",
  "kill",
  "prune",
  "stop",
  "down",
]);

/** HTTP clients: these flags send data to a remote. */
export const HTTP_CLIENT_PROGRAMS: ReadonlySet<string> = new Set([
  "curl",
  "wget",
  "http",
  "https",
]);
export const HTTP_WRITE_FLAGS: ReadonlySet<string> = new Set([
  "-d",
  "--data",
  "--data-raw",
  "--data-binary",
  "--data-urlencode",
  "-F",
  "--form",
  "-T",
  "--upload-file",
  "--post-data",
  "--post-file",
]);
export const HTTP_WRITE_METHODS: ReadonlySet<string> = new Set([
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
]);

/** Interpreters that execute whatever they are handed on stdin. */
export const STDIN_EXECUTORS: ReadonlySet<string> = new Set([
  "sh",
  "bash",
  "zsh",
  "dash",
  "ksh",
  "fish",
  "python",
  "python3",
  "node",
  "ruby",
  "perl",
]);

/** Wrappers that run the program that follows them. */
export const TRANSPARENT_WRAPPERS: ReadonlySet<string> = new Set([
  "env",
  "command",
  "exec",
  "nohup",
  "time",
  "nice",
  "ionice",
  "stdbuf",
  "xargs",
  "timeout",
  "caffeinate",
  "setsid",
]);

/** Paths that are safe regardless of where they point. */
export const HARMLESS_ABSOLUTE_PATHS: ReadonlySet<string> = new Set([
  "/dev/null",
  "/dev/stdin",
  "/dev/stdout",
  "/dev/stderr",
  "/dev/tty",
]);
