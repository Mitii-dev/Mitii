import { describe, expect, it } from "vitest";

import {
  queryNeedsLayoutInventory,
} from "./pinDiscoveryLayoutInventory";

describe("queryNeedsLayoutInventory", () => {
  it("detects layout / cases / migration asks", () => {
    expect(
      queryNeedsLayoutInventory(
        "rewrite mitii-bench’s older case / folder structure",
      ),
    ).toBe(true);
    expect(queryNeedsLayoutInventory("migrate catalog and starters")).toBe(
      true,
    );
  });

  it("ignores unrelated asks", () => {
    expect(queryNeedsLayoutInventory("fix TS2322 in Login.ts")).toBe(false);
  });
});
