import { describe, expect, it } from "vitest";

import { resolveDiscoveryPassBudget } from "../../../../modules/window-budget";
import {
  discoveryUsesWorkspaceReads,
  runDiscoveryPass,
} from "../../../helpers/plan-discovery";
import type { RuntimeToolExecutorPort } from "../../../ports/RuntimeToolExecutorPort";

function pathAllowed(path: string, readPaths: readonly string[]): boolean {
  const normalized = path.replace(/\\/g, "/");
  if (readPaths.includes(".")) return true;
  return readPaths.some((scope) => {
    const root = scope.replace(/\\/g, "/");
    return normalized === root || normalized.startsWith(`${root}/`);
  });
}

describe("discovery workspace grant", () => {
  it("unlocks workspace reads for medium execute and post-write replans", () => {
    expect(
      discoveryUsesWorkspaceReads({
        preferLive: false,
        focusPaths: ["src/auth/Login.ts"],
        taskSize: "medium",
      }),
    ).toBe(true);
    expect(
      discoveryUsesWorkspaceReads({
        preferLive: false,
        focusPaths: ["src/auth/Login.ts"],
        taskSize: "small",
        replanAfterWrites: true,
      }),
    ).toBe(true);
    expect(
      discoveryUsesWorkspaceReads({
        preferLive: false,
        focusPaths: ["src/auth/Login.ts"],
        taskSize: "small",
      }),
    ).toBe(false);
  });

  it("lets execute+internal discovery with file-level focus list . and read package.json", async () => {
    const seen: Array<{ toolId: string; path?: string; ok: boolean }> = [];
    const tools: RuntimeToolExecutorPort = {
      async execute(input) {
        const args = (input.args ?? {}) as { path?: string };
        const path = typeof args.path === "string" ? args.path : undefined;
        const allowed = path
          ? pathAllowed(path, input.grant.readPaths ?? [])
          : pathAllowed(".", input.grant.readPaths ?? []);
        seen.push({ toolId: input.toolId, path, ok: allowed });
        if (!allowed) {
          return { ok: false, reasonCode: "path_out_of_scope" };
        }
        if (input.toolId === "list_directory") {
          return {
            ok: true,
            output: { entries: ["package.json", "src", "test"] },
          };
        }
        return { ok: true, output: '{ "name": "billbuddy" }' };
      },
    };

    const result = await runDiscoveryPass({
      objective: "Put profile definitions in config",
      pack: {
        schemaVersion: 1,
        request: { text: "Put profile definitions in config" },
        scope: { focusPaths: ["test/Desktop/pages/NavigationPage.ts"] },
        navigation: { surroundings: [] },
      } as never,
      budget: resolveDiscoveryPassBudget("medium", "standard"),
      tools,
      preferLiveResearch: false,
      taskSize: "medium",
      requireQualityFloor: false,
    });

    expect(result.reasonCodes).not.toContain("discovery_root_list_failed");
    expect(
      seen.some(
        (call) =>
          call.toolId === "list_directory" &&
          (call.path === "." || call.path === undefined) &&
          call.ok,
      ),
    ).toBe(true);
    expect(
      seen.some(
        (call) =>
          call.toolId === "read_file" &&
          call.path === "package.json" &&
          call.ok,
      ),
    ).toBe(true);
  });

  it("lets small discovery read README.md when the ask names README", async () => {
    const seen: Array<{ toolId: string; path?: string; ok: boolean }> = [];
    const tools: RuntimeToolExecutorPort = {
      async execute(input) {
        const args = (input.args ?? {}) as { path?: string };
        const path = typeof args.path === "string" ? args.path : undefined;
        const allowed = path
          ? pathAllowed(path, input.grant.readPaths ?? [])
          : pathAllowed(".", input.grant.readPaths ?? []);
        seen.push({ toolId: input.toolId, path, ok: allowed });
        if (!allowed) {
          return { ok: false, reasonCode: "path_out_of_scope" };
        }
        return { ok: true, output: "# BillBuddy" };
      },
    };

    await runDiscoveryPass({
      objective: "Update the README smoke notes",
      pack: {
        schemaVersion: 1,
        request: { text: "Update the README smoke notes" },
        scope: { focusPaths: ["scripts"] },
        navigation: { surroundings: [] },
      } as never,
      budget: resolveDiscoveryPassBudget("small", "standard"),
      tools,
      preferLiveResearch: false,
      taskSize: "small",
      requireQualityFloor: false,
    });

    expect(
      seen.some(
        (call) =>
          call.toolId === "read_file" && call.path === "README.md" && call.ok,
      ),
    ).toBe(true);
    expect(
      seen.some(
        (call) =>
          call.toolId === "read_file" &&
          call.path === "package.json" &&
          call.ok,
      ),
    ).toBe(false);
  });
});
