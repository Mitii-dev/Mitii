import { describe, expect, it } from "vitest";

import {
  InMemoryMemoryStore,
  MEMORY_SCHEMA_VERSION,
  MemoryPipeline,
} from "../../../modules/memory";
import { createMemoryPipelineCommit } from "../../adapters/memory/CreateMemoryPipelineCommit";

describe("finish memory hygiene", () => {
  it("prunes unused finish residue and keeps pinned facts", async () => {
    const store = new InMemoryMemoryStore([
      {
        id: "old-residue",
        content: "Finished earlier chat about blue logos.",
        scope: { kind: "workspace", workspaceId: "ws" },
        tags: ["runtime_finish"],
        privacy: "shareable",
        createdAt: "2020-01-01T00:00:00.000Z",
        source: "runtime",
      },
      {
        id: "pinned-map",
        content: "Logs are in .mitii/logs/.",
        scope: { kind: "workspace", workspaceId: "ws" },
        tags: ["runtime_finish", "operating_map"],
        privacy: "shareable",
        createdAt: "2020-01-01T00:00:00.000Z",
        source: "host",
        pinned: true,
        claimKey: "loc:logs",
      },
    ]);
    const pipeline = new MemoryPipeline({ store });
    const port = createMemoryPipelineCommit({
      pipeline,
      defaultWorkspaceId: "ws",
    });
    const pruned = await port.pruneResidue?.({
      workspaceId: "ws",
      now: "2026-07-26T12:00:00.000Z",
    });
    expect(pruned?.forgotten).toBe(1);
    expect(store.list().find((fact) => fact.id === "old-residue")?.isLatest).toBe(
      false,
    );
    expect(store.list().find((fact) => fact.id === "pinned-map")?.isLatest).not.toBe(
      false,
    );
    const result = await pipeline.retrieve({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      query: "blue logos",
      scope: { kind: "workspace", workspaceId: "ws" },
      now: "2026-07-26T12:00:00.000Z",
    });
    expect(result.instructions.map((block) => block.id)).not.toContain(
      "old-residue",
    );
  });
});
