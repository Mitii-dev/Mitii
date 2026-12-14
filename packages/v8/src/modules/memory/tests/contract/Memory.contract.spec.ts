import { describe, expect, it } from "vitest";

import {
  MEMORY_SCHEMA_VERSION,
  memoryForgetInputSchema,
  memoryForgetResultSchema,
  memoryInstructionBlockSchema,
  memoryRetrieveInputSchema,
} from "../..";

describe("Memory contracts", () => {
  it("accepts retrieve input and keeps schema version", () => {
    const parsed = memoryRetrieveInputSchema.parse({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      query: "pnpm",
      scope: { kind: "workspace", workspaceId: "ws" },
    });
    expect(parsed.schemaVersion).toBe(MEMORY_SCHEMA_VERSION);
    expect(parsed.maxFacts).toBeGreaterThan(0);
  });

  it("rejects forget input without id or sourceIds", () => {
    const result = memoryForgetInputSchema.safeParse({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      scope: { kind: "workspace", workspaceId: "ws" },
    });
    expect(result.success).toBe(false);
  });

  it("accepts residue prune without an id", () => {
    const input = memoryForgetInputSchema.parse({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      scope: { kind: "workspace", workspaceId: "ws" },
      pruneResidue: true,
    });
    expect(input.pruneResidue).toBe(true);
  });

  it("accepts forget by id and returns a forgotten result shape", () => {
    const input = memoryForgetInputSchema.parse({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      scope: { kind: "workspace", workspaceId: "ws" },
      id: "m-1",
    });
    expect(input.id).toBe("m-1");
    const output = memoryForgetResultSchema.parse({
      schemaVersion: MEMORY_SCHEMA_VERSION,
      status: "forgotten",
      forgottenIds: ["m-1"],
      warnings: [],
      reasonCodes: ["memory_forgotten"],
      durationMs: 1,
    });
    expect(output.forgottenIds).toEqual(["m-1"]);
  });

  it("tags retrieve instruction blocks with a lane", () => {
    const block = memoryInstructionBlockSchema.parse({
      id: "m-1",
      content: "Logs are in .mitii/logs/.",
      lane: "procedural",
      provenance: {
        memoryId: "m-1",
        source: "memory",
        scopeKind: "workspace",
        score: 1,
        privacy: "shareable",
        createdAt: "2026-07-26T12:00:00.000Z",
      },
    });
    expect(block.lane).toBe("procedural");
  });
});
