import { describe, expect, it } from "vitest";

import { resolveCommandTimeoutMs } from "../actions/commandTimeout";
import { runCommandInputSchema } from "../catalog/families/mutation";
import { runReadonlyCommandInputSchema } from "../catalog/families/processNetworkMeta";

describe("resolveCommandTimeoutMs", () => {
  it("uses the tool limit when no window is requested", () => {
    expect(resolveCommandTimeoutMs(undefined, 120_000)).toBe(120_000);
  });
  it("honours a shorter window", () => {
    expect(resolveCommandTimeoutMs(5, 120_000)).toBe(5_000);
  });
  it("never exceeds the tool limit", () => {
    expect(resolveCommandTimeoutMs(900, 120_000)).toBe(120_000);
  });
});

describe("command input schemas", () => {
  it.each([runCommandInputSchema, runReadonlyCommandInputSchema])(
    "accept an optional whole-second window and reject bad ones",
    (schema) => {
      expect(schema.safeParse({ argv: ["a"] }).success).toBe(true);
      expect(schema.safeParse({ argv: ["a"], timeoutSec: 5 }).success).toBe(true);
      expect(schema.safeParse({ argv: ["a"], timeoutSec: 0 }).success).toBe(false);
      expect(schema.safeParse({ argv: ["a"], timeoutSec: 1.5 }).success).toBe(false);
    },
  );
});
