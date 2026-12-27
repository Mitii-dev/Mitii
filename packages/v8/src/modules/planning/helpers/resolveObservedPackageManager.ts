import type { DiscoveryBrief } from "../contracts";
import { DEFAULT_PACKAGE_MANAGER } from "../defaults";

export type ObservedPackageManager = "npm" | "pnpm" | "yarn";

/** Discovery evidence that can name the repo runner. */
export type PackageManagerEvidence = {
  filesRead?: DiscoveryBrief["filesRead"];
  listings?: DiscoveryBrief["listings"];
  targets?: DiscoveryBrief["targets"];
  objective?: string;
};

const LOCKFILES: ReadonlyArray<{ file: string; manager: ObservedPackageManager }> = [
  { file: "pnpm-lock.yaml", manager: "pnpm" },
  { file: "yarn.lock", manager: "yarn" },
  { file: "package-lock.json", manager: "npm" },
  { file: "npm-shrinkwrap.json", manager: "npm" },
];

/**
 * Choose the repo runner from discovery evidence already collected: a declared
 * `packageManager`, then a lockfile that was read, listed, or targeted, then a
 * runner the ask names, then the planning default.
 */
export function resolveObservedPackageManager(
  evidence: PackageManagerEvidence | undefined,
): ObservedPackageManager {
  const files = evidence?.filesRead ?? [];
  for (const file of files) {
    const declared = (file.excerpt ?? "").match(
      /"packageManager"\s*:\s*"(npm|pnpm|yarn)@/i,
    );
    if (declared?.[1]) {
      return declared[1].toLowerCase() as ObservedPackageManager;
    }
  }
  const paths = [
    ...files.map((file) => file.path),
    ...(evidence?.listings ?? []).flatMap((listing) =>
      listing.entries.map((entry) => `${listing.path}/${entry}`),
    ),
    ...(evidence?.targets ?? []).map((target) => target.value),
  ].map((path) => path.replace(/\\/g, "/").toLowerCase());
  for (const { file, manager } of LOCKFILES) {
    if (paths.some((path) => path === file || path.endsWith(`/${file}`))) {
      return manager;
    }
  }
  const ask = `${evidence?.objective ?? ""}`.toLowerCase();
  if (/\bpnpm\b/.test(ask)) return "pnpm";
  if (/\byarn\b/.test(ask)) return "yarn";
  if (/\bnpm\b/.test(ask)) return "npm";
  return DEFAULT_PACKAGE_MANAGER;
}

export function scriptInvocationForManager(
  manager: ObservedPackageManager,
  manifestPath: string,
  name: string,
): string {
  const dir = manifestPath.replace(/\\/g, "/").replace(/\/?package\.json$/i, "");
  const nested = Boolean(dir) && dir !== ".";
  if (manager === "npm") {
    return nested ? `npm --prefix ${dir} run ${name}` : `npm run ${name}`;
  }
  if (manager === "yarn") {
    return nested ? `yarn --cwd ${dir} ${name}` : `yarn ${name}`;
  }
  return nested ? `pnpm --dir ${dir} ${name}` : `pnpm ${name}`;
}
