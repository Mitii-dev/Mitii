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

describe("MemoryPipeline commit", () => {  it("commits without a hard 30-day expiry", async () => {
    const store = new InMemoryMemoryStore();
    const pipeline = new MemoryPipeline({
      store,
      idGenerator: { next: () => "mem_fixed" },
    });

    const result = await pipeline.commit({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      content: "Prefer vitest for unit tests.",
      scope: { kind: "project", projectId: "proj" },
      tags: ["vitest"],
      privacy: "shareable",
      now,
    });

    expect(result.status).toBe("committed");
    expect(result.memoryId).toBe("mem_fixed");
    expect(result.expiresAt).toBeUndefined();
    expect(store.list()).toHaveLength(1);
    expect(store.list()[0]?.expiresAt).toBeUndefined();
  });

  it("rejects commits with past expiry", async () => {
    const pipeline = new MemoryPipeline({
      store: new InMemoryMemoryStore(),
    });

    const result = await pipeline.commit({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      content: "Expired fact",
      scope: { kind: "workspace", workspaceId: "ws" },
      expiresAt: "2020-01-01T00:00:00.000Z",
      now,
    });

    expect(result.status).toBe("rejected");
    expect(result.reasonCodes).toContain("commit_rejected");
  });

  it("derives concepts on commit when the host omits them", async () => {
    const store = new InMemoryMemoryStore();
    const pipeline = new MemoryPipeline({
      store,
      idGenerator: { next: () => "mem_concepts" },
    });

    await pipeline.commit({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      content: "Prefer vitest for unit tests.",
      scope: { kind: "project", projectId: "proj" },
      tags: ["vitest"],
      privacy: "shareable",
      now,
    });

    const stored = store.list()[0];
    expect(stored?.concepts).toContain("vitest");
    expect(stored?.contentHash).toEqual(expect.any(String));
    expect(stored?.isLatest).toBe(true);
  });

  it("redacts secrets on commit", async () => {
    const store = new InMemoryMemoryStore();
    const pipeline = new MemoryPipeline({
      store,
      idGenerator: { next: () => "mem_secret" },
    });

    const result = await pipeline.commit({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      content: "Rotate this token: sk-ant-abcdefghijklmnopqrstuvwxyz123456 and keep pnpm.",
      scope: { kind: "workspace", workspaceId: "ws" },
      privacy: "shareable",
      now,
    });

    expect(result.status).toBe("committed");
    expect(result.reasonCodes).toContain("privacy_redacted");
    expect(store.list()[0]?.content).toContain("[REDACTED_SECRET]");
    expect(store.list()[0]?.content).not.toContain("sk-ant-");
  });

  it("keeps near-duplicate facts unless replacesId is explicit", async () => {
    const store = new InMemoryMemoryStore([
      {
        id: "m-old-pnpm",
        content: "This workspace uses pnpm for package management.",
        scope: { kind: "workspace", workspaceId: "ws" },
        tags: ["pnpm"],
        privacy: "shareable",
        createdAt: "2026-07-01T00:00:00.000Z",
        source: "user",
      },
    ]);
    let seq = 0;
    const pipeline = new MemoryPipeline({
      store,
      idGenerator: { next: () => `mem_next_${++seq}` },
    });

    const withoutTarget = await pipeline.commit({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      content: "This workspace uses pnpm for package management and lockfiles.",
      scope: { kind: "workspace", workspaceId: "ws" },
      privacy: "shareable",
      now,
    });

    expect(withoutTarget.status).toBe("committed");
    expect(withoutTarget.reasonCodes).not.toContain("memory_superseded");
    expect(store.list().find((fact) => fact.id === "m-old-pnpm")?.isLatest).not.toBe(
      false,
    );

    const withTarget = await pipeline.commit({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      content: "This workspace uses pnpm for package management and lockfiles only.",
      scope: { kind: "workspace", workspaceId: "ws" },
      privacy: "shareable",
      replacesId: "m-old-pnpm",
      now: "2026-07-26T12:06:00.000Z",
    });

    expect(withTarget.status).toBe("committed");
    expect(withTarget.reasonCodes).toContain("memory_superseded");
    expect(store.list().find((fact) => fact.id === "m-old-pnpm")?.isLatest).toBe(
      false,
    );
    expect(store.list().find((fact) => fact.id === "mem_next_2")?.supersedes).toEqual(
      ["m-old-pnpm"],
    );
  });

  it("rejects correction when replacesId is missing from the store", async () => {
    const pipeline = new MemoryPipeline({
      store: new InMemoryMemoryStore(),
      idGenerator: { next: () => "mem_missing" },
    });

    const result = await pipeline.commit({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      content: "Corrected preference.",
      scope: { kind: "workspace", workspaceId: "ws" },
      privacy: "shareable",
      replacesId: "does-not-exist",
      now,
    });

    expect(result.status).toBe("rejected");
    expect(result.reasonCodes).toContain("commit_rejected");
  });

  it("rejects an exact duplicate inside the dedup window", async () => {
    const pipeline = new MemoryPipeline({
      store: new InMemoryMemoryStore(),
      idGenerator: { next: () => "mem_dup" },
    });

    const input = {
      schemaVersion: MEMORY_SCHEMA_VERSION,
      content: "Always use the shared Button component.",
      scope: { kind: "workspace" as const, workspaceId: "ws" },
      privacy: "shareable" as const,
      now,
    };

    const first = await pipeline.commit(input);
    const second = await pipeline.commit(input);

    expect(first.status).toBe("committed");
    expect(second.status).toBe("rejected");
    expect(second.reasonCodes).toContain("memory_duplicate");
  });
});
