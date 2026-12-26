import type { DiscoveryBrief } from "../contracts";

export type ObservedPackageManager = "npm" | "pnpm" | "yarn";

/** Choose the repo runner from discovery evidence already collected. */
export function resolveObservedPackageManager(
  brief: DiscoveryBrief | undefined,
): ObservedPackageManager {
  const files = brief?.filesRead ?? [];
  for (const file of files) {
    const excerpt = file.excerpt ?? "";
    const declared = excerpt.match(
      /"packageManager"\s*:\s*"(npm|pnpm|yarn)@/i,
    );
    if (declared?.[1]) {
      return declared[1].toLowerCase() as ObservedPackageManager;
    }
  }
  const paths = files.map((file) => file.path.replace(/\\/g, "/").toLowerCase());
  if (paths.some((path) => path.endsWith("pnpm-lock.yaml"))) return "pnpm";
  if (paths.some((path) => path.endsWith("yarn.lock"))) return "yarn";
  if (paths.some((path) => path.endsWith("package-lock.json"))) return "npm";
  const ask = `${brief?.objective ?? ""}`.toLowerCase();
  if (/\bpnpm\b/.test(ask)) return "pnpm";
  if (/\byarn\b/.test(ask)) return "yarn";
  if (/\bnpm\b/.test(ask)) return "npm";
  return "pnpm";
}

export function scriptInvocationForManager(
  manager: ObservedPackageManager,
  manifestPath: string,
  name: string,
): string {
  const dir = manifestPath.replace(/\\/g, "/").replace(/\/package\.json$/i, "");
  const nested = Boolean(dir) && dir !== "package.json";
  if (manager === "npm") {
    return nested ? `npm --prefix ${dir} run ${name}` : `npm run ${name}`;
  }
  if (manager === "yarn") {
    return nested ? `yarn --cwd ${dir} ${name}` : `yarn ${name}`;
  }
  return nested ? `pnpm --dir ${dir} ${name}` : `pnpm ${name}`;
}
