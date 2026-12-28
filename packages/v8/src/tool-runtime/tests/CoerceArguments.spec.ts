import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  coerceArgumentsToSchema,
  TOOL_ARGS_JSON_STRING_COERCED,
} from "../index";

const patchSchema = z
  .object({
    patches: z.array(
      z.object({ path: z.string(), oldText: z.string(), newText: z.string() }).strict(),
    ),
  })
  .strict();

const claimSchema = z.discriminatedUnion("outcome", [
  z
    .object({
      outcome: z.literal("complete"),
      summary: z.string(),
      unchanged: z.array(z.object({ path: z.string(), reason: z.string() }).strict()).optional(),
    })
    .strict(),
  z.object({ outcome: z.literal("blocked"), summary: z.string(), blocker: z.string().optional() }).strict(),
]);

describe("coerceArgumentsToSchema", () => {
  it("parses an array sent as plain JSON text and notes it once", () => {
    const notes: string[] = [];
    const value = coerceArgumentsToSchema(
      { patches: '[{"path":"a.ts","oldText":"x","newText":"y"},{"path":"b.ts","oldText":"1","newText":"2"}]' },
      patchSchema,
      notes,
    );
    expect(patchSchema.parse(value).patches).toHaveLength(2);
    expect(notes).toEqual([TOOL_ARGS_JSON_STRING_COERCED]);
  });

  it("regression: parses a double-escaped patches string (Dec 27 10:35)", () => {
    const sent = String.raw`[{\"path\":\"test/specs/a.spec.ts\",\"oldText\":\"describe('Login'\",\"newText\":\"describe('Login [smoke]'\\n\"}]`;
    const notes: string[] = [];
    const value = coerceArgumentsToSchema({ patches: sent }, patchSchema, notes);
    expect(patchSchema.parse(value).patches[0]).toEqual({
      path: "test/specs/a.spec.ts",
      oldText: "describe('Login'",
      newText: "describe('Login [smoke]'\n",
    });
    expect(notes).toEqual([TOOL_ARGS_JSON_STRING_COERCED]);
  });

  it("parses JSON encoded twice", () => {
    const value = coerceArgumentsToSchema(
      { patches: JSON.stringify(JSON.stringify([{ path: "a", oldText: "b", newText: "c" }])) },
      patchSchema,
    );
    expect(patchSchema.safeParse(value).success).toBe(true);
  });

  it("parses an object sent as a string, including the whole argument object", () => {
    const schema = z.object({ options: z.object({ depth: z.number() }).strict() }).strict();
    expect(coerceArgumentsToSchema({ options: '{"depth":"2"}' }, schema)).toEqual({ options: { depth: 2 } });
    expect(coerceArgumentsToSchema('{"options":{"depth":3}}', schema)).toEqual({ options: { depth: 3 } });
  });

  it("chooses the discriminated-union option from the discriminator", () => {
    const notes: string[] = [];
    const value = coerceArgumentsToSchema(
      { outcome: "complete", summary: "ok", unchanged: '[{"path":"a.ts","reason":"already done"}]' },
      claimSchema,
      notes,
    );
    expect(claimSchema.parse(value)).toEqual({
      outcome: "complete",
      summary: "ok",
      unchanged: [{ path: "a.ts", reason: "already done" }],
    });
    expect(notes).toEqual([TOOL_ARGS_JSON_STRING_COERCED]);
  });

  it("leaves invalid JSON, wrong container kinds and unknown discriminators for validation to reject", () => {
    const notes: string[] = [];
    const broken = coerceArgumentsToSchema({ patches: "[{path: a.ts}" }, patchSchema, notes);
    expect(patchSchema.safeParse(broken).success).toBe(false);
    const wrongKind = coerceArgumentsToSchema({ patches: '{"path":"a"}' }, patchSchema, notes);
    expect(wrongKind).toEqual({ patches: '{"path":"a"}' });
    const unknown = coerceArgumentsToSchema({ outcome: "maybe", summary: "x" }, claimSchema, notes);
    expect(claimSchema.safeParse(unknown).success).toBe(false);
    expect(notes).toEqual([]);
  });

  it("keeps key-case and unknown-key errors", () => {
    const value = coerceArgumentsToSchema(
      { outcome: "complete", Summary: "ok", unchanged: "[]" },
      claimSchema,
    );
    expect(claimSchema.safeParse(value).success).toBe(false);
  });
});
