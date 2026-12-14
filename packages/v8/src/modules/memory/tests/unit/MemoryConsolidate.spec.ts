import { describe, expect, it } from "vitest";

import {
  HashMemoryEmbedding,
  InMemoryMemoryStore,
  MemoryError,
  MemoryPipeline,
  MEMORY_SCHEMA_VERSION,
  MEMORY_STAGES,
} from "../..";
import type { MemoryFactDraft, ModuleLoggerPort } from "../..";

const now = "2026-07-26T12:00:00.000Z";

const seed: MemoryFactDraft[] = [
  {
    id: "m-pnpm",
    content: "This workspace uses pnpm for package management.",
    scope: { kind: "workspace", workspaceId: "ws" },
    tags: ["pnpm", "package"],
    privacy: "shareable",
    createdAt: "2026-07-01T00:00:00.000Z",
    source: "user",
  },
  {
    id: "m-stale",
    content: "Old pnpm preference that expired.",
    scope: { kind: "workspace", workspaceId: "ws" },
    tags: ["pnpm"],
    privacy: "shareable",
    createdAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2026-07-01T00:00:00.000Z",
    source: "user",
  },
  {
    id: "m-private",
    content: "Private note about pnpm credentials.",
    scope: { kind: "user", userId: "alice" },
    tags: ["pnpm"],
    privacy: "private",
    createdAt: "2026-07-01T00:00:00.000Z",
    source: "user",
  },
  {
    id: "m-unrelated",
    content: "The team prefers blue logos.",
    scope: { kind: "workspace", workspaceId: "ws" },
    tags: ["design"],
    privacy: "shareable",
    createdAt: "2026-07-01T00:00:00.000Z",
    source: "user",
  },
];

describe("MemoryPipeline consolidate", () => {  it("consolidates whitespace-normalized duplicates", async () => {
    const store = new InMemoryMemoryStore([
      {
        id: "m-a",
        content: "Prefer  pnpm   workspaces.",
        scope: { kind: "workspace", workspaceId: "ws" },
        tags: ["pnpm"],
        privacy: "shareable",
        createdAt: "2026-07-01T00:00:00.000Z",
        source: "user",
      },
      {
        id: "m-b",
        content: "Prefer pnpm workspaces.",
        scope: { kind: "workspace", workspaceId: "ws" },
        tags: ["pnpm"],
        privacy: "shareable",
        createdAt: "2026-07-10T00:00:00.000Z",
        source: "user",
      },
    ]);
    const pipeline = new MemoryPipeline({ store });
    const result = await pipeline.consolidate({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      scope: { kind: "workspace", workspaceId: "ws" },
      now,
    });

    expect(result.scanned).toBe(2);
    expect(result.superseded).toBe(1);
    expect(result.reasonCodes).toContain("memory_consolidated");
    const facts = store.list();
    expect(facts.find((f) => f.id === "m-a")?.isLatest).toBe(false);
    expect(facts.find((f) => f.id === "m-b")?.isLatest).not.toBe(false);
  });
});
