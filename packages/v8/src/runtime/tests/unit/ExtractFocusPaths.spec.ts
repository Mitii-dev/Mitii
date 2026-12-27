import { describe, expect, it } from "vitest";

import { extractFocusPaths } from "../../helpers/orient/ExtractFocusPaths";

describe("extractFocusPaths", () => {
  it("keeps workspace paths", () => {
    expect(
      extractFocusPaths("Edit src/app/main.ts and README.md please"),
    ).toEqual(["src/app/main.ts", "README.md"]);
  });

  it("ignores IP addresses and version numbers", () => {
    expect(
      extractFocusPaths(
        "Start a server on 127.0.0.1, then call 10.0.0.5:8080 and pin v2 to 1.2.3",
      ),
    ).toEqual([]);
  });

  it("keeps a numeric-looking segment inside a real path", () => {
    expect(extractFocusPaths("See docs/1.2.3/notes.md")).toEqual([
      "docs/1.2.3/notes.md",
    ]);
  });

  it("ignores call expressions and quoted code", () => {
    expect(
      extractFocusPaths(
        'What does this print: node -e "console.log(process.version)"',
      ),
    ).toEqual([]);
    expect(
      extractFocusPaths("Make a script using os.tmpdir() and fs.writeFileSync()"),
    ).toEqual([]);
  });

  it("keeps a path that sits next to parentheses in prose", () => {
    expect(
      extractFocusPaths("Fix the parser (see src/parse.ts) and its tests"),
    ).toEqual(["src/parse.ts"]);
  });

  it("drops abbreviations and extension-less word pairs from prose", () => {
    expect(
      extractFocusPaths(
        "Add profiles, e.g. npm run x, parallel/load tests, pass/fail counts, i.e. a summary",
      ),
    ).toEqual([]);
  });

  it("keeps files and explicitly marked paths", () => {
    expect(
      extractFocusPaths(
        "Update src/a.ts, look in @packages/foo and ./tools/bin, then list scripts/ and README.md.",
      ),
    ).toEqual(["src/a.ts", "packages/foo", "tools/bin", "scripts", "README.md"]);
  });

  it("keeps nested folder mentions and two-segment folders the host reported", () => {
    expect(extractFocusPaths("refactor packages/v8/src/runtime please")).toEqual([
      "packages/v8/src/runtime",
    ]);
    expect(extractFocusPaths("fix packages/demo tests")).toEqual([]);
    expect(
      extractFocusPaths("fix packages/demo tests, pass/fail only", 12, {
        knownPaths: ["packages/demo"],
      }),
    ).toEqual(["packages/demo"]);
  });
});
