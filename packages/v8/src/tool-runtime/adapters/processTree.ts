import type { ChildProcess } from "node:child_process";
import { spawnSync } from "node:child_process";

/** How long to wait for stdio to close after the tree was killed. */
export const KILL_SETTLE_GRACE_MS = 2_000;

/** A POSIX child leads its own process group so the whole tree can be killed. */
export function treeSpawnOptions(): { detached: boolean } {
  return { detached: process.platform !== "win32" };
}

/**
 * Kill the child and everything it started. Killing only the direct child
 * leaves grandchildren holding the stdio pipes open, so the call never ends.
 */
export function killProcessTree(child: ChildProcess): void {
  const pid = child.pid;
  if (pid === undefined) {
    child.kill("SIGKILL");
    return;
  }
  try {
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], {
        windowsHide: true,
      });
    } else {
      process.kill(-pid, "SIGKILL");
    }
  } catch {
    child.kill("SIGKILL");
  }
}
