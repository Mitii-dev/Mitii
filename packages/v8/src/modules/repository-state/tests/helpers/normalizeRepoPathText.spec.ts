import { describe, expect, it } from "vitest";

import { normalizeRepoPathText } from "../../helpers/normalizeRepoPathText";

describe("normalizeRepoPathText", () => {
  it("normalizes slashes, dot-prefix, duplicate and trailing slashes", () => {
    expect(normalizeRepoPathText("  .\\src\\\\app//index.ts/ ")).toBe(
      "src/app/index.ts",
    );
  });

  it("keeps @ mentions unless stripAtPrefix is set", () => {
    expect(normalizeRepoPathText("@src/a.ts")).toBe("@src/a.ts");
    expect(normalizeRepoPathText("@@src/a.ts", { stripAtPrefix: true })).toBe(
      "src/a.ts",
    );
  });

  it("returns the empty fallback only for empty results", () => {
    expect(normalizeRepoPathText("./")).toBe("");
    expect(normalizeRepoPathText("  ", { emptyFallback: "." })).toBe(".");
    expect(normalizeRepoPathText("a", { emptyFallback: "." })).toBe("a");
  });

  it("strips trailing in-file locators only when stripLocator is set", () => {
    const strip = { stripLocator: true } as const;
    expect(normalizeRepoPathText("package.json#scripts")).toBe("package.json#scripts");
    expect(normalizeRepoPathText("package.json#scripts", strip)).toBe("package.json");
    expect(normalizeRepoPathText("README.md#Run tests", strip)).toBe("README.md");
    expect(normalizeRepoPathText("src/a.ts:12", strip)).toBe("src/a.ts");
    expect(normalizeRepoPathText("src/a.ts:12:3", strip)).toBe("src/a.ts");
    expect(normalizeRepoPathText("src/a.ts:12-20", strip)).toBe("src/a.ts");
    expect(normalizeRepoPathText("./src\\a.ts:7", strip)).toBe("src/a.ts");
    expect(normalizeRepoPathText("src/a.ts", strip)).toBe("src/a.ts");
    expect(normalizeRepoPathText("docs/#notes/a.md", strip)).toBe("docs/#notes/a.md");
  });
});
