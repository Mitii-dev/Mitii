import type { DiscoveryFileRef } from "../contracts";
import { extractPackageScripts } from "./extractPackageScripts";

/**
 * Planning helper: declared scripts from manifests already read.
 */
export function inspectPackageScripts(
  filesRead: readonly DiscoveryFileRef[],
): string[] {
  const lines: string[] = [];
  for (const file of filesRead) {
    if (!file.excerpt) continue;
    for (const script of extractPackageScripts(file.path, file.excerpt)) {
      lines.push(`${script.name}: ${script.command}`);
    }
  }
  return lines.slice(0, 24);
}
