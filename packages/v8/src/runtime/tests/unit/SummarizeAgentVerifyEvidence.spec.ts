import { describe, expect, it } from "vitest";

import {
  agentTestChecksFailed,
  extractAgentVerifyEvidence,
  summarizeAgentVerifyEvidence,
} from "../../helpers/task/SummarizeAgentVerifyEvidence";

describe("summarizeAgentVerifyEvidence", () => {
  it("prefers the latest successful selective test command", () => {
    const note = summarizeAgentVerifyEvidence([
      {
        toolName: "run_readonly_command",
        status: "succeeded",
        outputPreview: JSON.stringify({
          argv: ["node", "--test", "packages/checks/test/http-desugar.test.js"],
          exitCode: 1,
          stderr: "fail",
        }),
      },
      {
        toolName: "run_readonly_command",
        status: "succeeded",
        outputPreview: JSON.stringify({
          argv: ["node", "--test", "packages/checks/test/http-desugar.test.js"],
          exitCode: 0,
          stdout: "ok",
        }),
      },
    ]);
    expect(note).toMatch(/Passed via/);
    expect(note).toContain("http-desugar.test.js");
  });

  it("reports failed exit codes", () => {
    const note = summarizeAgentVerifyEvidence([
      {
        toolName: "run_readonly_command",
        status: "succeeded",
        summary: 'argv="node --test packages/checks/test/http-desugar.test.js"',
        outputPreview: JSON.stringify({
          argv: ["node", "--test", "packages/checks/test/http-desugar.test.js"],
          exitCode: 1,
          stderr: "Could not find test file",
        }),
      },
    ]);
    expect(note).toMatch(/Failed via/);
    expect(note).toMatch(/exit 1/);
  });

  it("uses first-class exitCode when preview JSON is truncated", () => {
    const evidence = extractAgentVerifyEvidence([
      {
        toolId: "run_readonly_command",
        status: "succeeded",
        exitCode: 1,
        summary:
          'argv="node --test packages/checks/test/suite-lifecycle.test.js"',
        // Truncated mid-object the way 240-char previews used to drop exitCode.
        outputPreview:
          '{"argv":["node","--test","packages/checks/test/suite-lifecycle.test.js"],"stdout":"lots of noise that would push exitCode off the end",',
      },
    ]);
    expect(evidence?.outcome).toBe("failed");
    expect(evidence?.exitCode).toBe(1);
    expect(evidence?.note).toMatch(/Failed via/);
    expect(evidence?.note).toMatch(/exit 1/);
    expect(evidence?.note).not.toMatch(/exit code unknown/);
  });

  it("recovers exitCode from truncated compact preview", () => {
    const evidence = extractAgentVerifyEvidence([
      {
        toolId: "run_readonly_command",
        status: "succeeded",
        outputPreview:
          '{"exitCode":1,"argv":["node","--test","a.test.js"],"hint":"AssertionError: expected',
      },
    ]);
    expect(evidence?.outcome).toBe("failed");
    expect(evidence?.exitCode).toBe(1);
    expect(evidence?.command).toContain("a.test.js");
  });

  it("prefers selective pass over a later broad package-suite fail", () => {
    const evidence = extractAgentVerifyEvidence([
      {
        toolName: "run_readonly_command",
        status: "succeeded",
        outputPreview: JSON.stringify({
          argv: ["node", "--test", "packages/checks/test/http-check.test.js"],
          exitCode: 0,
          hint: "✔ desugars nested http.start",
        }),
      },
      {
        toolName: "run_readonly_command",
        status: "succeeded",
        outputPreview: JSON.stringify({
          argv: ["pnpm", "--filter", "@mitii-bench/checks", "test"],
          exitCode: 1,
          hint: "EPERM mkdtemp",
        }),
      },
    ]);
    expect(evidence?.outcome).toBe("passed");
    expect(evidence?.scope).toBe("selective");
    expect(evidence?.command).toContain("http-check.test.js");
  });

  it("maps env-shaped selective fails to could_not_run", () => {
    const evidence = extractAgentVerifyEvidence([
      {
        toolName: "run_readonly_command",
        status: "succeeded",
        outputPreview: JSON.stringify({
          argv: ["node", "--test", "packages/checks/test/suite-lifecycle.test.js"],
          exitCode: 1,
          hint: "listen EPERM: operation not permitted 127.0.0.1",
        }),
      },
    ]);
    expect(evidence?.outcome).toBe("could_not_run");
    expect(evidence?.scope).toBe("selective");
  });

  it("does not promote pass-line telemetry as a failure hint", () => {
    const evidence = extractAgentVerifyEvidence([
      {
        toolName: "run_readonly_command",
        status: "succeeded",
        outputPreview: JSON.stringify({
          argv: ["node", "--test", "packages/checks/test/suite-lifecycle.test.js"],
          exitCode: 1,
          hint: "✔ compiles start stop pretest posttest (0.5ms)",
        }),
      },
    ]);
    expect(evidence?.outcome).toBe("failed");
    expect(evidence?.hint).toBeUndefined();
    expect(evidence?.note).not.toMatch(/✔/);
  });

  it("treats a test command as failed until that same command later passes", () => {
    expect(
      agentTestChecksFailed([
        {
          toolId: "run_readonly_command",
          status: "succeeded",
          outputPreview: JSON.stringify({
            argv: ["pnpm", "run", "test"],
            exitCode: 1,
          }),
        },
        {
          toolId: "run_readonly_command",
          status: "succeeded",
          outputPreview: JSON.stringify({
            argv: ["node", "--test", "packages/runner/test/loader.test.js"],
            exitCode: 0,
          }),
        },
      ]),
    ).toBe(true);
    expect(
      agentTestChecksFailed([
        {
          toolId: "run_readonly_command",
          status: "succeeded",
          outputPreview: JSON.stringify({
            argv: ["pnpm", "run", "test"],
            exitCode: 1,
          }),
        },
        {
          toolId: "run_readonly_command",
          status: "succeeded",
          outputPreview: JSON.stringify({
            argv: ["pnpm", "run", "test"],
            exitCode: 0,
          }),
        },
      ]),
    ).toBe(false);
  });

  it("does not count a red regression test once a later run covers it", () => {
    const run = (argv: string[], exitCode: number) => ({
      toolId: "run_command",
      status: "succeeded",
      outputPreview: JSON.stringify({ argv, exitCode }),
    });
    const redTest = ["node", "--test", "packages/checks/test/config.test.js"];
    // Red test first (the failing regression), then the whole package green.
    expect(
      agentTestChecksFailed([
        run(redTest, 1),
        run(["pnpm", "--filter", "@bench/checks", "test"], 0),
      ]),
    ).toBe(false);
    // Red test, then a wider selective run that includes the same file.
    expect(
      agentTestChecksFailed([
        run(redTest, 1),
        run([...redTest, "packages/checks/test/other.test.js"], 0),
      ]),
    ).toBe(false);
    // A different test file passing says nothing about the red one.
    expect(
      agentTestChecksFailed([
        run(redTest, 1),
        run(["node", "--test", "packages/runner/test/loader.test.js"], 0),
      ]),
    ).toBe(true);
    // A package-wide failure is not covered by another package-wide run.
    expect(
      agentTestChecksFailed([
        run(["pnpm", "run", "test"], 1),
        run(["pnpm", "--filter", "@bench/checks", "test"], 0),
      ]),
    ).toBe(true);
  });

  it("counts a failed typecheck command as a failed verify check", () => {
    expect(
      agentTestChecksFailed([
        {
          toolId: "run_command",
          status: "succeeded",
          outputPreview: JSON.stringify({
            argv: ["pnpm", "typecheck"],
            exitCode: 1,
          }),
        },
      ]),
    ).toBe(true);
  });
});
