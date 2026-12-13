import { describe, expect, it } from "vitest";

import { buildEpisodeMemoryContent } from "../../helpers/memory/BuildEpisodeMemoryContent";
import { commitRuntimeMemoryAsync } from "../../helpers/memory/CommitRuntimeMemory";

describe("episode memory content", () => {
  it("skips completed episodes for blocked or paused phases", () => {
    expect(
      buildEpisodeMemoryContent({
        objective: "Change login",
        changedPaths: ["src/login.ts", ".mitii/logs/run.json"],
        phaseStatus: "paused",
      }),
    ).toBeUndefined();
    expect(
      buildEpisodeMemoryContent({
        objective: "Change login",
        changedPaths: ["src/login.ts", ".mitii/logs/run.json"],
        phaseStatus: "done",
      }),
    ).toContain("src/login.ts");
    expect(
      buildEpisodeMemoryContent({
        objective: "Change login",
        changedPaths: ["src/login.ts", ".mitii/logs/run.json"],
      }),
    ).not.toContain(".mitii");
    expect(
      buildEpisodeMemoryContent({
        objective: "Change login",
        changedPaths: ["src/login.ts"],
        commands: ["pnpm test"],
      }),
    ).toContain("commands: pnpm test");
  });

  it("does not write a finished episode for a blocked phase", async () => {
    const commits: string[] = [];
    const result = await commitRuntimeMemoryAsync({
      mode: "agent",
      status: "completed",
      route: "execute",
      commitPort: {
        async commit(input) {
          commits.push(input.content);
          return { ok: true, memoryId: "m1", reasonCodes: [] };
        },
      },
      objective: "Move layout",
      changedPaths: ["cases/catalog.js"],
      phaseId: "phase-change",
      phaseStatus: "blocked",
      runId: "run-blocked",
      hadMutations: true,
    });
    expect(result.committed).toBe(false);
    expect(result.reasonCodes).toContain(
      "memory_commit_skipped_unfinished_phase",
    );
    expect(commits).toEqual([]);
  });

  it("writes completed phase episodes and a campaign episode", async () => {
    const commits: Array<{ claimKey?: string; content: string }> = [];
    const result = await commitRuntimeMemoryAsync({
      mode: "agent",
      status: "completed",
      route: "execute",
      commitPort: {
        async commit(input) {
          commits.push({ claimKey: input.claimKey, content: input.content });
          return { ok: true, memoryId: `m${commits.length}`, reasonCodes: [] };
        },
      },
      objective: "Move layout",
      changedPaths: ["cases/catalog.js"],
      phaseId: "phase-verify",
      phaseStatus: "done",
      runId: "run-campaign",
      hadMutations: true,
      campaignComplete: true,
      completedPhases: [
        {
          phaseId: "phase-change",
          files: ["cases/layout.ts"],
          outcomes: ["Layout moved"],
          commands: ["pnpm test"],
        },
        {
          phaseId: "phase-verify",
          files: ["cases/catalog.js"],
          outcomes: ["Checks passed"],
          commands: ["pnpm test"],
        },
      ],
    });
    expect(result.committed).toBe(true);
    expect(commits.some((row) => row.claimKey === "phase:phase-change")).toBe(
      true,
    );
    expect(commits.some((row) => row.claimKey === "phase:phase-verify")).toBe(
      true,
    );
    expect(commits.some((row) => row.claimKey === "run:run-campaign")).toBe(true);
    expect(
      commits.find((row) => row.claimKey === "phase:phase-change")?.content,
    ).toContain("cases/layout.ts");
  });

  it("keeps earlier phase episodes when the current phase pauses", async () => {
    const commits: string[] = [];
    const result = await commitRuntimeMemoryAsync({
      mode: "agent",
      status: "suspended",
      route: "execute",
      commitPort: {
        async commit(input) {
          commits.push(input.claimKey ?? "");
          return { ok: true, memoryId: `m${commits.length}`, reasonCodes: [] };
        },
      },
      objective: "Move layout",
      changedPaths: ["cases/catalog.js"],
      phaseId: "phase-verify",
      phaseStatus: "paused",
      runId: "run-pause",
      hadMutations: true,
      completedPhases: [
        {
          phaseId: "phase-change",
          files: ["cases/layout.ts"],
          outcomes: ["Layout moved"],
          commands: [],
        },
      ],
    });
    expect(result.committed).toBe(true);
    expect(commits).toEqual(["phase:phase-change"]);
  });

  it("writes a pitfall after a later-fixed verification failure", async () => {
    const commits: Array<{ type?: string; claimKey?: string }> = [];
    const result = await commitRuntimeMemoryAsync({
      mode: "agent",
      status: "completed",
      route: "execute",
      verify: {
        ranVerify: true,
        invalidated: false,
        outcomeStatus: "passed",
        repairPass: 1,
        summary: "case:validate failed on catalog.js",
      },
      commitPort: {
        async commit(input) {
          commits.push({ type: input.type, claimKey: input.claimKey });
          return { ok: true, memoryId: `m${commits.length}`, reasonCodes: [] };
        },
      },
      objective: "Move layout",
      changedPaths: ["cases/catalog.js"],
      phaseId: "phase-change",
      runId: "run-1",
      hadMutations: true,
    });
    expect(result.committed).toBe(true);
    expect(commits.some((row) => row.claimKey?.startsWith("pitfall:"))).toBe(
      true,
    );
    expect(commits.some((row) => row.type === "workflow")).toBe(true);
    expect(commits.some((row) => row.claimKey === "state:verify")).toBe(true);
  });
});
