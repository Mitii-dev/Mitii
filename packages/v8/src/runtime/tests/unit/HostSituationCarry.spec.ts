import { describe, expect, it } from "vitest";

import { runEarlyPipeline } from "../../flow/RunEarlyPipeline";
import {
  HOST_SITUATION_CARRY_SLICE,
  ORIGINAL_ASK_SLICE,
  mergeHostSituationIntoResumeStart,
  readHostSituationCarry,
  recordHostSituationCarry,
} from "../../helpers/carry";
import { StoreManager } from "../../helpers/store";
import { buildStoreSnapshot } from "../../helpers/store/StoreSnapshot";

describe("host situation carry", () => {
  it("keeps cwd when a thin resume omits host", () => {
    const store = StoreManager.create("host-1");
    recordHostSituationCarry(store, {
      message: "Restructure the library.",
      host: { cwd: "/ws/project" },
    });
    const resumed = mergeHostSituationIntoResumeStart({
      carry: readHostSituationCarry(
        buildStoreSnapshot(store.getStore(), new Date().toISOString()).slices,
      ),
      start: { message: "Restructure the library.", runId: "host-1" },
    });
    expect(resumed.host?.cwd).toBe("/ws/project");
    expect(store.getSlice(ORIGINAL_ASK_SLICE)).toBe("Restructure the library.");
    expect(store.getSlice(HOST_SITUATION_CARRY_SLICE)).toMatchObject({
      host: { cwd: "/ws/project" },
    });
  });

  it("records cwd on the first pipeline pass", async () => {
    const started = await runEarlyPipeline({
      start: {
        message: "add a unit test for the parser in src/parser.ts",
        approvalMode: "never",
        host: { cwd: "/ws/project" },
      },
      mode: "agent",
      runId: "host-2",
    });
    expect(started.store.getSlice(HOST_SITUATION_CARRY_SLICE)).toMatchObject({
      host: { cwd: "/ws/project" },
    });
  });
});
