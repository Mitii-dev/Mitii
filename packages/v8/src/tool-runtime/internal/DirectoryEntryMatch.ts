import * as path from "node:path";

/**
 * Prefer a single NFC-equivalent name (exact or normalized), then a single
 * case-insensitive match. Multiple distinct NFC-equivalent directory entries
 * → "ambiguous" (fail closed).
 */
export function matchDirectoryEntry(
  entries: readonly { name: string }[],
  segment: string,
): string | "ambiguous" | undefined {
  const nfcNeedle = segment.normalize("NFC");
  const nfcHits = entries.filter(
    (entry) => entry.name.normalize("NFC") === nfcNeedle,
  );
  const uniqueNfcNames = [...new Set(nfcHits.map((entry) => entry.name))];
  if (uniqueNfcNames.length > 1) {
    return "ambiguous";
  }
  if (uniqueNfcNames.length === 1) {
    return uniqueNfcNames[0];
  }

  const lowerNeedle = segment.toLowerCase();
  const caseHits = entries.filter(
    (entry) => entry.name.toLowerCase() === lowerNeedle,
  );
  const uniqueCaseNames = [...new Set(caseHits.map((entry) => entry.name))];
  if (uniqueCaseNames.length === 1) {
    return uniqueCaseNames[0];
  }
  return undefined;
}

/**
 * Returns unique absolute roots useful for ACL checks when the OS aliases
 * a logical root (e.g. macOS `/var` → `/private/var`). Callers should treat
 * both as allowed when comparing unresolved paths.
 */
export function expandRootAliases(
  absoluteRoot: string,
  physicalRoot: string,
): readonly string[] {
  const resolvedAbsolute = path.resolve(absoluteRoot);
  const resolvedPhysical = path.resolve(physicalRoot);
  if (resolvedAbsolute === resolvedPhysical) {
    return [resolvedAbsolute];
  }
  return [resolvedAbsolute, resolvedPhysical];
}
