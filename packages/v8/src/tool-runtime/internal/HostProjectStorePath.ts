import * as path from "node:path";

import type { WorkspaceFileSystemPort } from "../contracts";
import { isPhysicalPathWithinRoot } from "./PathContainment";

/**
 * Workspace `.mitii` may be a host project-store symlink outside the repo.
 * Paths under that store stay readable when they resolve inside the real `.mitii`.
 */
export async function isHostProjectStorePath(input: {
  fileSystem: WorkspaceFileSystemPort;
  absoluteRoot: string;
  relativePath: string;
  realPath: string;
}): Promise<boolean> {
  if (
    input.relativePath !== ".mitii" &&
    !input.relativePath.startsWith(".mitii/")
  ) {
    return false;
  }
  try {
    const realStore = await input.fileSystem.realpath(
      path.join(input.absoluteRoot, ".mitii"),
    );
    return isPhysicalPathWithinRoot(realStore, input.realPath);
  } catch {
    return false;
  }
}
