import { describe, expect, it } from "vitest";

import {
  extractUserFacts,
  InMemoryMemoryStore,
  MEMORY_SCHEMA_VERSION,
  MemoryPipeline,
  type MemoryFact,
} from "../..";
import { applyLaneBudget } from "../../helpers/rank/laneBudget";

function scoredFact(
  fact: Partial<MemoryFact> & Pick<MemoryFact, "id" | "content">,
) {
  return {
    fact: {
      scope,
      tags: [],
      privacy: "shareable" as const,
      createdAt: "2026-07-01T00:00:00.000Z",
      source: "runtime",
      type: "fact" as const,
      concepts: [],
      files: [],
      importance: 5,
      sourceIds: [],
      version: 1,
      isLatest: true,
      supersedes: [],
      accessCount: 0,
      accessLog: [],
      ...fact,
    },
    score: 0.8,
    streams: ["file"] as const,
  };
}

const scope = { kind: "workspace" as const, workspaceId: "ws" };
const now = "2026-07-26T12:00:00.000Z";

describe("memory acceptance", () => {
  it("recalls a told-once location on a later current-run ask", async () => {
    const store = new InMemoryMemoryStore();
    const pipeline = new MemoryPipeline({ store });
    await pipeline.commit({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      content: "Current run store is the host project folder. Logs: logs/. Plans: plans/.",
      scope,
      type: "workflow",
      pinned: true,
      claimKey: "loc:map",
      tags: ["operating_map"],
      privacy: "shareable",
      now,
    });
    const result = await pipeline.retrieve({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      query: "check the current run logs",
      scope,
      now,
    });
    expect(result.instructions.some((block) => block.content.includes("logs/"))).toBe(
      true,
    );
  });

  it("recalls a told-once preference on a matching later turn", async () => {
    const facts = extractUserFacts("Remember that I prefer pnpm for installs.");
    const store = new InMemoryMemoryStore();
    const pipeline = new MemoryPipeline({ store });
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
      query: "which package manager should I prefer for installs",
      scope,
      now,
    });
    expect(result.instructions.some((block) => block.content.includes("pnpm"))).toBe(
      true,
    );
  });

  it("keeps the pinned map when finish residue fills the store", async () => {
    const store = new InMemoryMemoryStore([
      ...Array.from({ length: 6 }, (_, index) => ({
        id: `residue-${index}`,
        content: `Finished earlier chat residue ${index}`,
        scope,
        tags: ["runtime_finish"],
        privacy: "shareable" as const,
        createdAt: "2026-07-01T00:00:00.000Z",
        source: "runtime",
      })),
      {
        id: "map",
        content: "Logs: logs/.",
        scope,
        tags: ["operating_map"],
        type: "workflow" as const,
        pinned: true,
        claimKey: "loc:map",
        privacy: "shareable" as const,
        createdAt: "2026-07-01T00:00:00.000Z",
        source: "host",
      },
    ]);
    const pipeline = new MemoryPipeline({ store });
    const result = await pipeline.retrieve({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      query: "check the current run logs",
      scope,
      now,
    });
    expect(result.instructions[0]?.content).toContain("Logs: logs/");
    expect(result.instructions[0]?.lane).toBe("procedural");
  });

  it("flags a stale file-anchored note after the file hash changes", async () => {
    const store = new InMemoryMemoryStore([
      {
        id: "note",
        content: "plan: LoginForm uses the shared Button.",
        scope,
        tags: ["plan_fact", "repository_note"],
        type: "architecture",
        files: ["src/LoginForm.tsx"],
        privacy: "shareable",
        createdAt: "2026-07-01T00:00:00.000Z",
        source: "runtime",
        applicability: { fileHashes: { "src/LoginForm.tsx": "a".repeat(64) } },
      },
    ]);
    const pipeline = new MemoryPipeline({ store });
    const result = await pipeline.retrieve({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      query: "update LoginForm",
      scope,
      fileTargets: ["src/LoginForm.tsx"],
      fileHashes: { "src/LoginForm.tsx": "b".repeat(64) },
      now,
    });
    expect(
      result.instructions.some((block) =>
        block.content.includes("[needs_revalidation]"),
      ),
    ).toBe(true);
  });

  it("does not dump episodic history on an unrelated ask", async () => {
    const store = new InMemoryMemoryStore([
      {
        id: "episode",
        content: "Phase layout moved cases and validated.",
        scope,
        tags: ["runtime_finish", "episode"],
        type: "fact",
        claimKey: "phase:layout-1",
        files: ["docs/CASE_LAYOUT.md"],
        privacy: "shareable",
        createdAt: "2026-07-01T00:00:00.000Z",
        source: "runtime",
      },
    ]);
    const pipeline = new MemoryPipeline({ store });
    const result = await pipeline.retrieve({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      query: "explain this README",
      scope,
      now,
    });
    expect(result.instructions.map((block) => block.id)).not.toContain("episode");
  });

  it("recalls layout facts for later plan drafting", async () => {
    const store = new InMemoryMemoryStore([
      {
        id: "layout",
        content: "plan: Cases live under cases/. Files: cases",
        scope,
        tags: ["plan_fact", "repository_note", "layout"],
        type: "architecture",
        claimKey: "layout:plan",
        files: ["cases"],
        privacy: "shareable",
        createdAt: "2026-07-01T00:00:00.000Z",
        source: "runtime",
      },
      {
        id: "inventory",
        content: "plan: package.json declares script case:new",
        scope,
        tags: ["plan_evidence"],
        type: "fact",
        privacy: "shareable",
        createdAt: "2026-07-01T00:00:00.000Z",
        source: "runtime",
      },
    ]);
    const pipeline = new MemoryPipeline({ store });
    const result = await pipeline.retrieve({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      query: "draft the layout plan",
      scope,
      route: "plan",
      now,
    });
    expect(result.instructions.some((block) => block.id === "layout")).toBe(true);
    expect(result.instructions.map((block) => block.id)).not.toContain(
      "inventory",
    );
  });

  it("keeps a related episode when execute continues the same files", () => {
    const kept = applyLaneBudget(
      [
        scoredFact({
          id: "episode",
          content: "Phase 1 moved js cases.",
          tags: ["runtime_finish", "episode"],
          type: "fact",
          claimKey: "phase:layout-1",
          files: ["src/layout.ts"],
          pinned: false,
        }),
      ],
      "continue the layout work",
      ["src/layout.ts"],
      "execute",
    );
    expect(kept.map((row) => row.fact.id)).toEqual(["episode"]);
  });
});
