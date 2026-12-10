import { describe, expect, it } from "vitest";

import { resolvePlanBand } from "../../helpers/plan/ResolvePlanBand";

describe("resolvePlanBand", () => {
  it("maps small → normal and medium → medium", () => {
    expect(resolvePlanBand({ taskSize: "small" })).toBe("normal");
    expect(resolvePlanBand({ taskSize: "medium" })).toBe("medium");
  });

  it("maps large → big unless scope/intent is very_big", () => {
    expect(resolvePlanBand({ taskSize: "large" })).toBe("big");
    expect(
      resolvePlanBand({
        taskSize: "large",
        scope: "multi_package",
        primaryIntent: "architecture",
      }),
    ).toBe("very_big");
    expect(
      resolvePlanBand({
        taskSize: "large",
        primaryIntent: "migrate packages",
      }),
    ).toBe("very_big");
  });
});
