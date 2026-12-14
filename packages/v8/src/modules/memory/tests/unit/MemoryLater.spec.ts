import { describe, expect, it } from "vitest";

import { linkEntityNotes } from "../../helpers/extract/linkEntityNotes";
import { indexEntityMemoryIds } from "../../helpers/extract/indexEntityMemoryIds";
import { boostEntityLinks } from "../../helpers/rank/boostEntityLinks";
import {
  InMemoryMemoryStore,
  MEMORY_SCHEMA_VERSION,
  MemoryPipeline,
} from "../..";
import { pruneUnusedResidue } from "../../helpers/forget/pruneUnusedResidue";
import { memoryHashStale } from "../../helpers/rank/hashStaleness";
import { applyLaneBudget } from "../../helpers/rank/laneBudget";
import { routeMemoryIntent } from "../../helpers/rank/intentRoute";
import { formatMemoryInject } from "../../helpers/inject/buildMemoryIndex";
import { boostHopNeighbors } from "../../helpers/rank/hopNeighbors";

describe("memory later lanes", () => {
  it("routes location asks toward procedural memory", () => {
    expect(routeMemoryIntent("where are the logs")).toContain("procedural");
    expect(routeMemoryIntent("how do we run the layout check")).toContain(
      "procedural",
    );
  });

  it("keeps workflow facts ahead of later ranked evidence", () => {
    const kept = applyLaneBudget(
      [
        {
          fact: {
            id: "note",
            content: "entry lives here",
            tags: [],
            type: "fact",
            files: [],
            pinned: false,
          },
          score: 0.95,
          streams: ["bm25"],
        } as never,
        {
          fact: {
            id: "flow",
            content: "run the layout check after the move",
            tags: [],
            type: "workflow",
            files: [],
            pinned: false,
          },
          score: 0.4,
          streams: ["bm25"],
        } as never,
      ],
      "how do we run the layout check",
    );
    expect(kept[0]?.fact.id).toBe("flow");
  });

  it("caps episodic residue so it cannot fill the bag", () => {
    const scored = Array.from({ length: 6 }, (_, index) => ({
      fact: {
        id: `e${index}`,
        content: `episode ${index}`,
        tags: ["runtime_finish"],
        type: "fact" as const,
        files: [],
        pinned: false,
      },
      score: 1 - index * 0.01,
      streams: ["bm25"],
    }));
    expect(applyLaneBudget(scored as never, "previous run").length).toBeLessThanOrEqual(2);
  });

  it("flags stale notes when file hashes drift", () => {
    expect(
      memoryHashStale(
        { applicability: { fileHashes: { "src/a.ts": "a".repeat(64) } } },
        { "src/a.ts": "b".repeat(64) },
      ),
    ).toBe(true);
    expect(
      memoryHashStale(
        { applicability: { fileHashes: { "./src\\a.ts": "a".repeat(64) } } },
        { "src/a.ts": "b".repeat(64) },
      ),
    ).toBe(true);
  });

  it("links entity notes to names and files", () => {
    const linked = linkEntityNotes({
      content: "LoginForm uses Button",
      files: ["./src\\LoginForm.tsx"],
    });
    expect(linked.files).toEqual(["src/LoginForm.tsx"]);
    expect(linked.tags).toContain("entity:loginform");
  });

  it("links entity names to the memory ids that mention them", () => {
    const index = indexEntityMemoryIds([
      {
        id: "note-1",
        concepts: ["loginform"],
        files: ["src/LoginForm.tsx"],
        tags: ["entity:loginform"],
        isLatest: true,
      },
    ]);
    expect(index.get("loginform")).toEqual(["note-1"]);
    expect(index.get("src/loginform.tsx")).toEqual(["note-1"]);
  });

  it("boosts a fact linked to the entity named by the ask", () => {
    const boosted = boostEntityLinks(
      [
        {
          fact: {
            id: "other",
            concepts: ["theme"],
            files: [],
            tags: [],
            isLatest: true,
          } as never,
          score: 0.42,
          streams: ["bm25"],
        },
        {
          fact: {
            id: "note-1",
            concepts: ["loginform"],
            files: ["src/LoginForm.tsx"],
            tags: ["entity:loginform"],
            isLatest: true,
          } as never,
          score: 0.4,
          streams: ["bm25"],
        },
      ],
      "update LoginForm",
    );
    expect(boosted[0]?.fact.id).toBe("note-1");
    expect(boosted.find((row) => row.fact.id === "note-1")?.score).toBeGreaterThan(
      0.4,
    );
  });

  it("stores normalized file anchors and entity tags on commit", async () => {
    const store = new InMemoryMemoryStore();
    const pipeline = new MemoryPipeline({
      store,
      idGenerator: { next: () => "mem_entity" },
    });
    await pipeline.commit({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      content: "LoginForm uses the shared Button.",
      scope: { kind: "workspace", workspaceId: "ws" },
      files: ["./src\\LoginForm.tsx"],
      privacy: "shareable",
      now: "2026-07-26T12:00:00.000Z",
    });
    const stored = store.list()[0];
    expect(stored?.files).toEqual(["src/LoginForm.tsx"]);
    expect(stored?.tags).toContain("entity:loginform");
  });

  it("prunes unused finish residue", () => {
    const ids = pruneUnusedResidue(
      [
        {
          id: "old",
          tags: ["runtime_finish"],
          pinned: false,
          isLatest: true,
          accessCount: 0,
          createdAt: "2020-01-01T00:00:00.000Z",
        } as never,
        {
          id: "pinned",
          tags: ["runtime_finish"],
          pinned: true,
          isLatest: true,
          accessCount: 0,
          createdAt: "2020-01-01T00:00:00.000Z",
        } as never,
      ],
      new Date("2026-01-01T00:00:00.000Z"),
    );
    expect(ids).toEqual(["old"]);
  });

  it("keeps architecture facts ahead while planning", () => {
    const kept = applyLaneBudget(
      [
        {
          fact: {
            id: "ep",
            content: "episode",
            tags: ["runtime_finish"],
            type: "fact",
            files: [],
            pinned: false,
          },
          score: 0.95,
          streams: ["bm25"],
        },
        {
          fact: {
            id: "arch",
            content: "layout lives under cases/",
            tags: [],
            type: "architecture",
            files: ["cases"],
            pinned: false,
          },
          score: 0.4,
          streams: ["bm25"],
        },
      ] as never,
      "draft the layout plan",
      [],
      "plan",
    );
    expect(kept[0]?.fact.id).toBe("arch");
  });

  it("tags injected facts with their lane", () => {
    expect(formatMemoryInject({ content: "logs live in .mitii/logs", lane: "procedural" })).toBe(
      "[procedural] logs live in .mitii/logs",
    );
  });

  it("boosts hop-1 neighbors that share a file", () => {
    const boosted = boostHopNeighbors([
      {
        fact: { id: "a", files: ["src/a.ts"], concepts: [] } as never,
        score: 0.9,
        streams: ["bm25"],
      },
      {
        fact: { id: "b", files: ["src/a.ts"], concepts: [] } as never,
        score: 0.2,
        streams: ["bm25"],
      },
    ]);
    expect(boosted.find((row) => row.fact.id === "b")?.score).toBeGreaterThan(0.2);
  });

  it("keeps the stable index when a new ask follows a finished campaign", () => {
    const kept = applyLaneBudget(
      [
        {
          fact: {
            id: "map",
            content: "logs live in .mitii/logs",
            tags: [],
            type: "workflow",
            claimKey: "loc:map",
            files: [],
            pinned: true,
          },
          score: 0.4,
          streams: ["bm25"],
        } as never,
        {
          fact: {
            id: "ep",
            content: "episode",
            tags: ["runtime_finish"],
            type: "fact",
            files: ["docs/CASE_LAYOUT.md"],
            pinned: false,
          },
          score: 0.9,
          streams: ["bm25"],
        } as never,
      ],
      "add a heading",
      ["docs/CASE_LAYOUT.md"],
      "index",
    );
    expect(kept.map((row) => row.fact.id)).toEqual(["map"]);
  });

  it("drops episodic residue on an unrelated ask", () => {
    const kept = applyLaneBudget(
      [
        {
          fact: {
            id: "ep",
            content: "episode",
            tags: ["runtime_finish"],
            type: "fact",
            files: [],
            pinned: false,
          },
          score: 0.9,
          streams: ["bm25"],
        } as never,
      ],
      "explain this README",
    );
    expect(kept).toEqual([]);
  });
});
