import type { DiscoveryFileRef, DiscoveryVerificationHint } from "../contracts";
import { extractDeclaredCommands } from "./extractDeclaredCommands";
import { declaredVerificationHints } from "./declaredVerificationHints";

const BOOLEAN_FLAGS = /^--(?:json|open|dry-run|check|verbose|list)$/;

/**
 * Verification hints for declared flags that change command output.
 */
export function edgeVerificationHints(
  filesRead: readonly DiscoveryFileRef[],
): DiscoveryVerificationHint[] {
  const base = declaredVerificationHints(filesRead)[0]?.command;
  if (!base) return [];
  const flags = [
    ...new Set(
      filesRead.flatMap((file) =>
        file.excerpt ? extractDeclaredCommands(file.excerpt).flags : [],
      ),
    ),
  ].filter((flag) => BOOLEAN_FLAGS.test(flag));
  return flags.slice(0, 4).map((flag) => ({
    kind: "manual" as const,
    command: `${base} ${flag}`.slice(0, 300),
    reason: `Declared flag ${flag} changes the command result`,
  }));
}
