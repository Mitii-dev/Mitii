import { describe, expect, it } from "vitest";

import { InMemoryMemoryStore, MemoryPipeline } from "../../../modules/memory";
import { createMemoryPipelineCommit } from "../../adapters/memory/CreateMemoryPipelineCommit";
import { commitUserTaughtMemory } from "../../helpers/memory/CommitUserTaughtMemory";

describe("commitUserTaughtMemory", () => {
  it("commits an explicit preference immediately and pins it", async () => {
    const store = new InMemoryMemoryStore();
    const pipeline = new MemoryPipeline({ store });
    const port = createMemoryPipelineCommit({
      pipeline,
      defaultWorkspaceId: "ws",
    });

    const result = await commitUserTaughtMemory({
      message: "Remember that I prefer vitest for unit tests.",
      commitPort: port,
      workspaceId: "ws",
    });

    expect(result.committed).toBe(1);
    const stored = store.list()[0];
    expect(stored?.pinned).toBe(true);
    expect(stored?.type).toBe("preference");
    expect(stored?.source).toBe("user");
  });
});
