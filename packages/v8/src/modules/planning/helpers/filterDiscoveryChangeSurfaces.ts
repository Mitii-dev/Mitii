import type { DiscoveryChangeSurface } from "../contracts";

/**
 * Keep edit surfaces that discovery actually observed as files.
 * Empty globs and pattern paths stay search evidence.
 */
export function filterDiscoveryChangeSurfaces(
  surfaces: readonly DiscoveryChangeSurface[],
  filesRead: readonly { path: string }[],
): DiscoveryChangeSurface[] {
  const observed = new Set(
    filesRead.map((file) => file.path.replace(/\\/g, "/").replace(/^\.\//, "")),
  );
  return surfaces.filter((surface) => {
    const path = normalize(surface.path);
    if (/[*?]/.test(path)) return false;
    if (observed.size === 0) return true;
    if (observed.has(path)) return true;
    if (/\.\w{1,16}$/.test(path)) return true;
    return (
      [...observed].some(
        (file) => file.startsWith(`${path}/`) || path.startsWith(`${file}/`),
      ) || /remap|scaffold/i.test(surface.evidence)
    );
  });
}

function normalize(path: string): string {
  return path.trim().replace(/\\/g, "/").replace(/^\.\//, "");
}
