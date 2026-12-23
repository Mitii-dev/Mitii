import { describe, expect, it, vi } from "vitest";

import { SelectedPreviewContextSource } from "../helpers/context-assembly/SelectedPreviewContextSource";
import { previewMatchesLiveContent } from "../helpers/context-assembly/previewFreshness";
import {
  createItem,
  createSnapshot,
} from "./unit/context-assembly/fixtures/assemblyFixtures";

const INDEXED = [
  "export function total(items) {",
  "  return items.reduce((sum, item) => sum + item.price, 0);",
  "}",
].join("\n");

function previewRequest(preview: string) {
  return {
    item: createItem({
      entityKind: "chunk",
      representation: "targeted_excerpt",
      startLine: 1,
      endLine: 3,
      retrievalCandidate: {
        preview,
        contentHash: "h".repeat(64),
      } as never,
    }),
    representation: "targeted_excerpt" as const,
    maximumBytes: 10_000,
  };
}

describe("previewMatchesLiveContent", () => {
  it("accepts a snippet with highlight markers and edge ellipses", () => {
    expect(
      previewMatchesLiveContent(
        "… items.[[reduce]]((sum, item) => sum + item.price …",
        INDEXED,
        1,
        3,
      ),
    ).toBe(true);
  });

  it("rejects a snippet whose text changed on disk", () => {
    expect(
      previewMatchesLiveContent(
        "items.[[reduce]]((sum, item) => sum + item.price",
        INDEXED.replace("item.price", "item.cost"),
        1,
        3,
      ),
    ).toBe(false);
  });

  it("rejects a range past the end of a shortened file", () => {
    expect(previewMatchesLiveContent("anything", "one line", 5, 8)).toBe(false);
  });
});

describe("SelectedPreviewContextSource stale guard", () => {
  const preview = "items.[[reduce]]((sum, item) => sum + item.price, 0);";

  it("serves the indexed preview when the live file still matches", async () => {
    const readText = vi.fn(async () => INDEXED);
    const source = new SelectedPreviewContextSource({
      fileSystem: { readText } as never,
    });
    const result = await source.load(previewRequest(preview), {
      snapshot: createSnapshot({ "src/app.ts": INDEXED }),
    });
    expect(result.status).toBe("loaded");
    expect(result.content).toBe(preview);
  });

  it("declines a stale preview so a live source loads the file", async () => {
    const readText = vi.fn(async () => INDEXED.replace("price", "cost"));
    const source = new SelectedPreviewContextSource({
      fileSystem: { readText } as never,
    });
    const result = await source.load(previewRequest(preview), {
      snapshot: createSnapshot({ "src/app.ts": INDEXED }),
    });
    expect(result.status).toBe("unavailable");
    expect(result.message).toMatch(/stale/);
  });

  it("reports not_found for a hit whose file was deleted", async () => {
    const source = new SelectedPreviewContextSource({
      fileSystem: { readText: vi.fn() } as never,
    });
    const result = await source.load(previewRequest(preview), {
      snapshot: createSnapshot({ "src/other.ts": "x" }),
    });
    expect(result.status).toBe("not_found");
  });

  it("serves the preview unchecked when no file system is wired", async () => {
    const source = new SelectedPreviewContextSource();
    const result = await source.load(previewRequest(preview), {
      snapshot: createSnapshot({}),
    });
    expect(result.status).toBe("loaded");
  });
});
