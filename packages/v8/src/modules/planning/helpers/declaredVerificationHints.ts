import type { DiscoveryFileRef, DiscoveryVerificationHint } from "../contracts";
import { extractPackageScripts } from "./extractPackageScripts";

/**
 * Turn declared package scripts into verification hints with a working directory.
 */
export function declaredVerificationHints(
  filesRead: readonly DiscoveryFileRef[],
): DiscoveryVerificationHint[] {
  const hints: DiscoveryVerificationHint[] = [];
  for (const file of filesRead) {
    if (!file.excerpt) continue;
    for (const script of extractPackageScripts(file.path, file.excerpt)) {
      const dir = script.manifestPath.replace(/\/package\.json$/i, "");
      const command =
        !dir || dir === "package.json"
          ? `pnpm ${script.name}`
          : `pnpm --dir ${dir} ${script.name}`;
      hints.push({
        kind: /\btest\b/.test(script.name) ? "test" : "unknown",
        command,
        reason: `${script.manifestPath} declares ${script.name}`,
      });
      if (hints.length >= 8) return hints;
    }
  }
  return hints;
}
