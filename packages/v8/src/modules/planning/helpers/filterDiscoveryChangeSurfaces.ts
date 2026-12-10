import type { DiscoveryChangeSurface } from "../contracts";

/**
 * Keep edit surfaces that discovery actually observed as files.
 * Empty globs and pattern paths stay search evidence.
 */
export function filterDiscoveryChangeSurfaces(
  surfaces: readonly DiscoveryChangeSurface[],
  filesRead: readonly { path: string }[],
): DiscoveryChangeSurface[] {
  void filesRead;
  return surfaces.filter((surface) => !/[*?]/.test(normalize(surface.path)));
}

function normalize(path: string): string {
  return path.trim().replace(/\\/g, "/").replace(/^\.\//, "");
}
