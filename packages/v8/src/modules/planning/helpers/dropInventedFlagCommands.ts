import type { DiscoveryBrief } from "../contracts";
import { extractDeclaredCommands } from "./extractDeclaredCommands";

const COMMON_FLAGS = new Set([
  "--filter",
  "--dir",
  "--help",
  "--version",
  "--watch",
]);

/**
 * Drop verification commands whose flags were never declared.
 */
export function dropInventedFlagCommands(
  commands: readonly string[],
  brief: DiscoveryBrief | undefined,
): string[] {
  const observed = new Set(
    (brief?.filesRead ?? []).flatMap((file) =>
      file.excerpt ? extractDeclaredCommands(file.excerpt).flags : [],
    ),
  );
  if (observed.size === 0) return [...commands];
  return commands.filter((command) => {
    const flags = command.match(/--[A-Za-z][\w-]*/g) ?? [];
    return flags.every((flag) => observed.has(flag) || COMMON_FLAGS.has(flag));
  });
}
