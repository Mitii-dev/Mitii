import { describe, expect, it } from "vitest";

import {
  formatRunSummaryMarkdown,
  mergeAnswerWithSummary,
} from "../../helpers/parity/FormatRunSummaryMarkdown";

describe("formatRunSummaryMarkdown", () => {
  it("renders counts and what-changed", () => {
    const md = formatRunSummaryMarkdown({
      schemaVersion: 1,
      kind: "summary",
      headline: "Cwd restore fixed",
      whatChanged: ["Restored process.cwd() in api.test.js"],
      verified: {
        status: "passed",
        command: "node --test api.test.js",
        passed: 3,
        failed: 0,
        total: 3,
      },
      leftOpen: ["Optional sibling audit"],
      blockers: [],
      reasonCodes: ["run_summary_llm"],
    });
    expect(md).toMatch(/## Summary/);
    expect(md).toMatch(/3 passed/);
    expect(md).toMatch(/api\.test\.js/);
    expect(md).toMatch(/What's left/);
  });

  it("mergeAnswerWithSummary strips leftover heuristics", () => {
    const draft = [
      "Done. Applied the change.",
      "",
      "Implementation of **api.test.js** is done.",
      "Next we still have **Address verification failures**.",
      "",
      "Verified: Needs repair (repair_requested)",
    ].join("\n");
    const merged = mergeAnswerWithSummary(
      draft,
      "## Summary\nCwd restore fixed and verified",
    );
    expect(merged).toContain("Done. Applied the change.");
    expect(merged).toContain("## Summary");
    expect(merged).not.toMatch(/Needs repair/);
  });
});
