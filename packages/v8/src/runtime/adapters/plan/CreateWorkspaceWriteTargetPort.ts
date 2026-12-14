import { isAbsolute, relative, resolve } from "node:path";

import type {
  PlanningWriteTargetPort,
  PlanningWriteTargetPartition,
} from "../../../modules/planning";
import {
  NodeFileSystemAdapter,
  WorkspaceIgnorePolicy,
} from "../../../modules/repository-state";

/**
 * Plan write-target port backed by the workspace's own ignore files.
 * Only repo-declared ignores (.gitignore / .mitiiignore) mark a path generated;
 * scan defaults such as image or lock extensions never make a path read-only.
 */
export function createWorkspaceWriteTargetPort(
  workspaceRoot: string,
): PlanningWriteTargetPort {
  const root = resolve(workspaceRoot);
  const policy = new WorkspaceIgnorePolicy({
    fileSystem: new NodeFileSystemAdapter(),
  });

  return {
    async partitionWritable(
      paths: readonly string[],
    ): Promise<PlanningWriteTargetPartition> {
      const writable: string[] = [];
      const generated: string[] = [];
      for (const raw of paths) {
        const relativePath = toWorkspaceRelative(root, raw);
        if (!relativePath) {
          writable.push(raw);
          continue;
        }
        const segments = relativePath.split("/");
        let isGenerated = false;
        // Ignore files exclude a whole directory, so check every ancestor first.
        for (let depth = 1; depth <= segments.length && !isGenerated; depth += 1) {
          const prefix = segments.slice(0, depth).join("/");
          const isLeaf = depth === segments.length;
          const decision = await policy.evaluate({
            root,
            path: resolve(root, prefix),
            relativePath: prefix,
            depth,
            kind: isLeaf && !raw.endsWith("/") ? "file" : "directory",
          });
          isGenerated =
            decision.ignored &&
            (decision.reason === "gitignore" ||
              decision.reason === "mitiiignore");
        }
        (isGenerated ? generated : writable).push(raw);
      }
      return { writable, generated };
    },
  };
}

function toWorkspaceRelative(root: string, path: string): string | undefined {
  const trimmed = path.trim().replace(/\\/g, "/");
  if (!trimmed) return undefined;
  const absolute = isAbsolute(trimmed) ? trimmed : resolve(root, trimmed);
  const rel = relative(root, absolute).replace(/\\/g, "/");
  if (!rel || rel.startsWith("..")) return undefined;
  return rel.replace(/\/+$/, "");
}
