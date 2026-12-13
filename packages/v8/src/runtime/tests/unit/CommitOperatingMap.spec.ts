import { describe, expect, it } from "vitest";

import {
  InMemoryMemoryStore,
  MEMORY_SCHEMA_VERSION,
  MemoryPipeline,
} from "../../../modules/memory";
import { commitOperatingMap } from "../../helpers/memory/CommitOperatingMap";

const scope = { kind: "workspace" as const, workspaceId: "ws" };
const now = "2026-07-26T12:00:00.000Z";

describe("commitOperatingMap", () => {
  it("pins each host locator and recalls the logs location", async () => {
    const store = new InMemoryMemoryStore();
    const pipeline = new MemoryPipeline({ store });
    const committed = await commitOperatingMap({
      pipeline,
      scope,
      locators: {
        currentRun: ".mitii",
        logs: ".mitii/logs",
        plans: ".mitii/plans",
        chatHistory: ".mitii/desktop-chat-history.json",
        modelIo: ".mitii/logs",
      },
      now,
    });
    expect(committed.committed).toBe(6);
    const latest = store.list().filter((fact) => fact.isLatest !== false);
    expect(latest.map((fact) => fact.claimKey).sort()).toEqual([
      "loc:chat-history",
      "loc:current-run",
      "loc:logs",
      "loc:map",
      "loc:model-io",
      "loc:plans",
    ]);
    const result = await pipeline.retrieve({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      query: "check the current run logs",
      scope,
      now,
    });
    expect(
      result.instructions.some((block) => block.content.includes(".mitii/logs")),
    ).toBe(true);
  });
});
