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
});
