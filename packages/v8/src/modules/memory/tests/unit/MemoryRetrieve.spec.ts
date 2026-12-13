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

describe("MemoryPipeline retrieve", () => {  it("rejects invalid retrieve input", async () => {
    const pipeline = new MemoryPipeline({
      store: new InMemoryMemoryStore(seed),
    });

    await expect(
      pipeline.retrieve({
        schemaVersion: MEMORY_SCHEMA_VERSION,
        query: "pnpm",
        scope: { kind: "workspace" } as never,
      }),
    ).rejects.toBeInstanceOf(MemoryError);
  });

  it("emits logger stage events for the retrieve path", async () => {
    const stages: string[] = [];
    const log: ModuleLoggerPort = {
      stage(event) {
        stages.push(event.stage);
      },
    };
    await new MemoryPipeline({
      store: new InMemoryMemoryStore(seed),
      log,
    }).retrieve({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      query: "install packages with pnpm",
      scope: { kind: "workspace", workspaceId: "ws" },
      now,
    });
    expect(stages).toEqual([
      MEMORY_STAGES.filterCandidates,
      MEMORY_STAGES.scoreRelevance,
      MEMORY_STAGES.applyBudget,
    ]);
  });

  it("keeps provenance scores inside the retrieve contract", async () => {
    const pipeline = new MemoryPipeline({
      store: new InMemoryMemoryStore([
        {
          id: "m-used",
          content: "This workspace uses pnpm for package management.",
          scope: { kind: "workspace", workspaceId: "ws" },
          tags: ["pnpm", "package"],
          privacy: "shareable",
          createdAt: "2026-07-01T00:00:00.000Z",
          source: "user",
          accessCount: 20,
          files: ["package.json"],
          concepts: ["pnpm"],
        },
        {
          id: "m-neighbor",
          content: "pnpm scripts live beside package.json.",
          scope: { kind: "workspace", workspaceId: "ws" },
          tags: ["pnpm"],
          privacy: "shareable",
          createdAt: "2026-07-01T00:00:00.000Z",
          source: "user",
          accessCount: 20,
          files: ["package.json"],
          concepts: ["pnpm"],
        },
      ]),
    });
    const result = await pipeline.retrieve({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      query: "install packages with pnpm",
      scope: { kind: "workspace", workspaceId: "ws" },
      fileTargets: ["package.json"],
      now,
    });
    expect(result.status).toBe("retrieved");
    expect(result.instructions.length).toBeGreaterThan(0);
    expect(
      result.instructions.every(
        (block) =>
          block.provenance.score >= 0 && block.provenance.score <= 1,
      ),
    ).toBe(true);
  });

  it("retrieves relevant workspace memory with provenance", async () => {
    const pipeline = new MemoryPipeline({
      store: new InMemoryMemoryStore(seed),
    });

    const result = await pipeline.retrieve({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      query: "install packages with pnpm",
      scope: { kind: "workspace", workspaceId: "ws" },
      now,
    });

    expect(result.status).toBe("retrieved");
    expect(result.reasonCodes).toContain("memory_retrieved");
    expect(result.reasonCodes).toContain("stale_memory_filtered");
    expect(result.instructions.map((block) => block.id)).toEqual(["m-pnpm"]);
    expect(result.instructions[0]?.provenance.source).toBe("memory");
    expect(result.omissions.some((item) => item.memoryId === "m-unrelated")).toBe(
      true,
    );
  });

  it("flags file-anchored notes after the live hash changes", async () => {
    const pipeline = new MemoryPipeline({
      store: new InMemoryMemoryStore([
        {
          id: "m-anchor",
          content: "LoginForm lives in src/LoginForm.tsx",
          scope: { kind: "workspace", workspaceId: "ws" },
          tags: ["login"],
          privacy: "shareable",
          createdAt: "2026-07-01T00:00:00.000Z",
          source: "user",
          files: ["src/LoginForm.tsx"],
          applicability: { fileHashes: { "src/LoginForm.tsx": "a".repeat(64) } },
        },
      ]),
    });
    const result = await pipeline.retrieve({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      query: "LoginForm file",
      scope: { kind: "workspace", workspaceId: "ws" },
      now,
      fileHashes: { "src/LoginForm.tsx": "b".repeat(64) },
    });
    expect(result.instructions[0]?.content).toContain("needs_revalidation");
  });

  it("points repository notes at live file context", async () => {
    const pipeline = new MemoryPipeline({
      store: new InMemoryMemoryStore([
        {
          id: "m-repo",
          content: "plan: Cases live under cases/<lang>/tasks.",
          scope: { kind: "workspace", workspaceId: "ws" },
          tags: ["plan_fact", "repository_note"],
          privacy: "shareable",
          createdAt: "2026-07-01T00:00:00.000Z",
          source: "runtime",
          type: "architecture",
          files: ["cases/js/tasks"],
        },
      ]),
    });
    const result = await pipeline.retrieve({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      query: "cases layout file",
      scope: { kind: "workspace", workspaceId: "ws" },
      fileTargets: ["cases/js/tasks"],
      now,
    });
    expect(result.instructions[0]?.lane).toBe("repository");
    expect(result.instructions[0]?.content).toContain("cases/js/tasks");
    expect(result.instructions[0]?.content).toContain(
      "Live repository context stays current",
    );
  });

  it("filters private memory for a different requester", async () => {
    const pipeline = new MemoryPipeline({
      store: new InMemoryMemoryStore(seed),
    });

    const result = await pipeline.retrieve({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      query: "pnpm credentials",
      scope: { kind: "user", userId: "alice" },
      requesterUserId: "bob",
      now,
    });

    expect(result.status).toBe("empty");
    expect(result.reasonCodes).toContain("privacy_filtered");
    expect(result.instructions).toEqual([]);
  });

  it("filters private memory when requester identity is missing", async () => {
    const pipeline = new MemoryPipeline({
      store: new InMemoryMemoryStore(seed),
    });

    const result = await pipeline.retrieve({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      query: "pnpm credentials",
      scope: { kind: "user", userId: "alice" },
      now,
    });

    expect(result.status).toBe("empty");
    expect(result.reasonCodes).toContain("privacy_filtered");
    expect(result.instructions).toEqual([]);
  });

  it("omits memory that exceeds the dedicated budget", async () => {
    const pipeline = new MemoryPipeline({
      store: new InMemoryMemoryStore(seed),
    });

    const result = await pipeline.retrieve({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      query: "pnpm package management",
      scope: { kind: "workspace", workspaceId: "ws" },
      budgetTokens: 5,
      now,
    });

    expect(result.reasonCodes).toContain("budget_omitted_memory");
    expect(result.usedTokens).toBeLessThanOrEqual(5);
  });

  it("retrieves file-targeted facts that do not overlap the query text", async () => {
    const pipeline = new MemoryPipeline({
      store: new InMemoryMemoryStore([
        {
          id: "m-button",
          content: "Always use the shared Button component.",
          scope: { kind: "workspace", workspaceId: "ws" },
          files: ["src/LoginForm.tsx", "src/ui/Button.tsx"],
          concepts: ["button"],
          privacy: "shareable",
          createdAt: "2026-07-10T00:00:00.000Z",
          source: "user",
        },
        {
          id: "m-logos",
          content: "The team prefers blue logos.",
          scope: { kind: "workspace", workspaceId: "ws" },
          tags: ["design"],
          privacy: "shareable",
          createdAt: "2026-07-10T00:00:00.000Z",
          source: "user",
        },
      ]),
    });

    const result = await pipeline.retrieve({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      query:
        "When the user clicks Sign in, show a loading label and disable it.",
      scope: { kind: "workspace", workspaceId: "ws" },
      fileTargets: ["src/LoginForm.tsx"],
      now,
    });

    expect(result.status).toBe("retrieved");
    expect(result.reasonCodes).toContain("memory_file_boosted");
    expect(result.instructions.map((block) => block.id)).toContain("m-button");
    expect(result.instructions.map((block) => block.id)).not.toContain(
      "m-logos",
    );
  });

  it("omits superseded facts from retrieve", async () => {
    const pipeline = new MemoryPipeline({
      store: new InMemoryMemoryStore([
        {
          id: "m-old",
          content: "This workspace uses yarn.",
          scope: { kind: "workspace", workspaceId: "ws" },
          tags: ["yarn", "package"],
          privacy: "shareable",
          createdAt: "2026-01-01T00:00:00.000Z",
          source: "user",
          isLatest: false,
        },
        {
          id: "m-new",
          content: "This workspace uses pnpm.",
          scope: { kind: "workspace", workspaceId: "ws" },
          tags: ["pnpm", "package"],
          privacy: "shareable",
          createdAt: "2026-07-01T00:00:00.000Z",
          source: "user",
        },
      ]),
    });

    const result = await pipeline.retrieve({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      query: "install packages with pnpm",
      scope: { kind: "workspace", workspaceId: "ws" },
      now,
    });

    expect(result.reasonCodes).toContain("memory_superseded");
    expect(result.instructions.map((block) => block.id)).toEqual(["m-new"]);
  });

  it("records access on retrieved facts", async () => {
    const store = new InMemoryMemoryStore(seed);
    const pipeline = new MemoryPipeline({ store });

    await pipeline.retrieve({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      query: "install packages with pnpm",
      scope: { kind: "workspace", workspaceId: "ws" },
      now,
    });

    expect(store.list().find((fact) => fact.id === "m-pnpm")?.accessCount).toBeGreaterThan(
      0,
    );
  });

  it("fuses hashed embeddings when a port is injected", async () => {
    const pipeline = new MemoryPipeline({
      store: new InMemoryMemoryStore(seed),
      embedding: new HashMemoryEmbedding(),
    });

    const result = await pipeline.retrieve({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      query: "which package manager does this repo use",
      scope: { kind: "workspace", workspaceId: "ws" },
      now,
    });

    expect(result.reasonCodes).toContain("memory_hybrid");
    expect(result.instructions.map((block) => block.id)).toContain("m-pnpm");
  });

  it("returns unique facts once when mode is layered", async () => {
    const pipeline = new MemoryPipeline({
      store: new InMemoryMemoryStore(seed),
    });

    const result = await pipeline.retrieve({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      query: "install packages with pnpm",
      scope: { kind: "workspace", workspaceId: "ws" },
      now,
      mode: "layered",
    });

    expect(result.reasonCodes).toContain("memory_layered");
    expect(result.layers).toBeDefined();
    expect(result.layers!.l1Index).toEqual([]);
    expect(result.layers!.l2Timeline).toEqual([]);
    expect(result.layers!.l3Facts.some((b) => b.id === "m-pnpm")).toBe(true);
    expect(result.instructions.map((block) => block.id)).toEqual(
      result.layers!.l3Facts.map((block) => block.id),
    );
  });
});
