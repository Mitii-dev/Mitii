import type { DiscoveryFileRef, DiscoveryVerificationHint } from "../contracts";
import { DEFAULT_PACKAGE_MANAGER } from "../defaults";
import { extractPackageScripts } from "./extractPackageScripts";
import {
  scriptInvocationForManager,
  type ObservedPackageManager,
} from "./resolveObservedPackageManager";

/**
 * Turn declared package scripts into verification hints with a working
 * directory, invoked through the package manager the repo uses.
 */
export function declaredVerificationHints(
  filesRead: readonly DiscoveryFileRef[],
  manager: ObservedPackageManager = DEFAULT_PACKAGE_MANAGER,
): DiscoveryVerificationHint[] {
  const hints: DiscoveryVerificationHint[] = [];
  for (const file of filesRead) {
    if (!file.excerpt) continue;
    for (const script of extractPackageScripts(file.path, file.excerpt)) {
      hints.push({
        kind: /\btest\b/.test(script.name) ? "test" : "unknown",
        command: scriptInvocationForManager(manager, script.manifestPath, script.name),
        reason: `${script.manifestPath} declares ${script.name}`,
      });
      if (hints.length >= 8) return hints;
    }
  }
  return hints;
}
