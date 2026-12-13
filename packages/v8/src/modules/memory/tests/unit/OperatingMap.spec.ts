import { describe, expect, it } from "vitest";

import {
  InMemoryMemoryStore,
  MEMORY_SCHEMA_VERSION,
  MemoryPipeline,
} from "../..";
import { extractUserFacts } from "../..";

const scope = { kind: "workspace" as const, workspaceId: "ws" };
const now = "2026-07-26T12:00:00.000Z";

describe("Operating map and user-taught memory", () => {
  it("pins host locators and injects them on a later location ask", async () => {
    const store = new InMemoryMemoryStore([
      {
        id: "residue",
        content: "Finished earlier chat about blue logos.",
        scope,
        tags: ["runtime_finish"],
        privacy: "shareable",
        createdAt: "2026-07-01T00:00:00.000Z",
        source: "runtime",
      },
    ]);
    const pipeline = new MemoryPipeline({ store });
    const committed = await pipeline.commit({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      content:
        "Current run store is the host project folder at .mitii. Logs: .mitii/logs/. Plans: .mitii/plans/.",
      scope,
      type: "workflow",
      title: "Operating map",
      tags: ["operating_map"],
      privacy: "shareable",
      source: "host",
      importance: 9,
      pinned: true,
      claimKey: "loc:map",
      now,
    });
    expect(committed.status).toBe("committed");
    expect(store.list().some((fact) => fact.claimKey === "loc:map" && fact.pinned)).toBe(
      true,
    );

    const result = await pipeline.retrieve({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      query: "check the current run logs",
      scope,
      now,
    });
    expect(result.instructions[0]?.content).toContain(".mitii/logs");
    expect(result.instructions[0]?.lane).toBe("procedural");
    expect(result.reasonCodes).toContain("memory_operating_map");
  });

  it("extracts a told-once preference and recalls it later", async () => {
    const facts = extractUserFacts("Remember that I prefer pnpm for installs.");
    expect(facts).toHaveLength(1);
    expect(facts[0]?.pinned).toBe(true);
    expect(facts[0]?.type).toBe("preference");

    const store = new InMemoryMemoryStore();
    const pipeline = new MemoryPipeline({
      store,
      idGenerator: { next: () => "mem_pref" },
    });
    await pipeline.commit({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      content: facts[0]!.content,
      scope,
      type: facts[0]!.type,
      pinned: true,
      claimKey: facts[0]!.claimKey,
      tags: facts[0]!.tags,
      privacy: "shareable",
      source: "user",
      now,
    });

    const result = await pipeline.retrieve({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      query: "which package manager should I use to install",
      scope,
      now,
    });
    expect(result.instructions.some((block) => block.content.includes("pnpm"))).toBe(
      true,
    );
  });

  it("supersedes the same claimKey when the locator changes", async () => {
    const store = new InMemoryMemoryStore();
    let seq = 0;
    const pipeline = new MemoryPipeline({
      store,
      idGenerator: { next: () => `mem_loc_${++seq}` },
    });
    await pipeline.commit({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      content: "Logs are in logs/.",
      scope,
      type: "workflow",
      pinned: true,
      claimKey: "loc:logs",
      privacy: "shareable",
      now,
    });
    const second = await pipeline.commit({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      content: "Logs are in .mitii/logs/.",
      scope,
      type: "workflow",
      pinned: true,
      claimKey: "loc:logs",
      privacy: "shareable",
      now: "2026-07-26T12:10:00.000Z",
    });
    expect(second.reasonCodes).toContain("memory_superseded");
    expect(store.list().filter((fact) => fact.isLatest !== false)).toHaveLength(1);
    expect(store.list().find((fact) => fact.isLatest !== false)?.content).toContain(
      ".mitii/logs",
    );
  });

  it("forgets a fact by id so retrieve no longer returns it", async () => {
    const store = new InMemoryMemoryStore([
      {
        id: "m-old",
        content: "Prefer yarn for package management.",
        scope,
        tags: ["yarn"],
        privacy: "shareable",
        createdAt: "2026-07-01T00:00:00.000Z",
        source: "user",
      },
    ]);
    const pipeline = new MemoryPipeline({ store });
    const forgotten = await pipeline.forget({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      scope,
      id: "m-old",
    });
    expect(forgotten.status).toBe("forgotten");
    const result = await pipeline.retrieve({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      query: "package management yarn",
      scope,
      now,
    });
    expect(result.instructions.map((block) => block.id)).not.toContain("m-old");
  });

  it("does not treat a location question as a taught fact", () => {
    expect(extractUserFacts("Where are the logs?")).toEqual([]);
  });
});
