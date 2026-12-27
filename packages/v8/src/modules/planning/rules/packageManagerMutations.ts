/**
 * Package-manager subcommands that change a workspace's manifest, lockfile, or
 * installed dependencies. A plan step naming one of these is concrete work even
 * when its only target is a manifest. Add a program or subcommand to tune.
 */
export type PackageManagerMutation = {
  program: string;
  /** Subcommands that mutate; for nested commands give the full words ("mod tidy"). */
  subcommands: readonly string[];
};

export const PACKAGE_MANAGER_MUTATIONS: readonly PackageManagerMutation[] = [
  {
    program: "npm",
    subcommands: ["install", "i", "add", "ci", "uninstall", "remove", "rm", "update", "dedupe"],
  },
  { program: "pnpm", subcommands: ["add", "install", "i", "remove", "rm", "update", "up"] },
  { program: "yarn", subcommands: ["add", "install", "remove", "upgrade", "up"] },
  { program: "bun", subcommands: ["add", "install", "i", "remove", "rm", "update"] },
  { program: "pip", subcommands: ["install", "uninstall"] },
  { program: "pip3", subcommands: ["install", "uninstall"] },
  { program: "poetry", subcommands: ["add", "remove", "install", "update", "lock"] },
  { program: "uv", subcommands: ["add", "remove", "sync", "lock", "pip install"] },
  { program: "cargo", subcommands: ["add", "remove", "update"] },
  { program: "go", subcommands: ["get", "mod tidy"] },
  { program: "bundle", subcommands: ["add", "install", "update", "remove"] },
  { program: "gem", subcommands: ["install", "uninstall"] },
  { program: "composer", subcommands: ["require", "remove", "install", "update"] },
  { program: "dotnet", subcommands: ["add package", "remove package", "restore"] },
];
