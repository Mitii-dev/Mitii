import type { DiscoveryBrief } from "../contracts";
import { VERIFICATION_CHECK_KINDS } from "../../verification";

/**
 * Select verification check kinds from discovered project commands.
 * Plan mode records the checks; it does not execute them.
 */
export function selectPlanVerificationChecks(
  brief: DiscoveryBrief | undefined,
): string[] {
  const kinds = new Set<string>();
  const commands = [
    ...(brief?.verificationHints ?? []).map((hint) => hint.command ?? hint.kind),
    ...(brief?.observedFacts ?? []),
  ]
    .join(" ")
    .toLowerCase();
  if (/\btest\b/.test(commands)) kinds.add("test");
  if (/\b(?:tsc|typecheck)\b/.test(commands)) kinds.add("typecheck");
  if (/\blint\b/.test(commands)) kinds.add("lint");
  if (/\bbuild\b/.test(commands)) kinds.add("build");
  if (/\bformat\b/.test(commands)) kinds.add("format");
  if (kinds.size === 0 && (brief?.filesRead.length ?? 0) > 0) {
    kinds.add("syntax");
  }
  return VERIFICATION_CHECK_KINDS.filter((kind) => kinds.has(kind));
}
