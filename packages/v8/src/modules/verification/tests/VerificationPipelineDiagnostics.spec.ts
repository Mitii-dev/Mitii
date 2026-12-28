import { describe, expect, it } from "vitest";

import { InMemoryManifestReader } from "..";
import type { VerificationDiagnostic, VerificationInput } from "..";
import { VerificationPipeline } from "../flow/VerificationPipeline";
import { baseVerificationInput } from "./fixtures/grants";
import { createTools, toolResult } from "./fixtures/pipelineTools";

const UNDECLARED_CLIENT = {
  path: "src/auth.jsx",
  severity: "error" as const,
  message: "Cannot find name 'client'.",
  startLine: 53,
  startColumn: 23,
  source: "typescript",
  code: "TS2304",
};

function pipelineWith(diagnosticsOutput: Record<string, unknown>) {
  const tools = createTools((input) => {
    if (input.toolName === "run_readonly_command") {
      return toolResult({
        callId: input.callId,
        toolName: input.toolName,
        status: "succeeded",
        output: {
          argv: (input.arguments as { argv: string[] }).argv,
          exitCode: 0,
          stdout: "built",
          stderr: "",
          truncated: false,
        },
      });
    }
    return toolResult({
      callId: input.callId,
      toolName: input.toolName,
      status: "succeeded",
      output:
        input.toolName === "read_diagnostics"
          ? diagnosticsOutput
          : { staged: [], unstaged: [], untracked: [], diff: "diff --git", truncated: false },
    });
  });
  return new VerificationPipeline({
    tools,
    manifests: new InMemoryManifestReader({
      "package.json": JSON.stringify({ scripts: { build: "vite build" } }),
    }),
  });
}

function input(overrides: Partial<VerificationInput>): VerificationInput {
  return baseVerificationInput({
    projects: [
      {
        projectId: "root",
        rootPath: ".",
        primaryLanguageId: "javascript",
        manifestPaths: ["package.json"],
      },
    ],
    verification: {
      required: true,
      minimumEvidence: ["diagnostics", "tests", "diff_review"],
      allowUnavailable: true,
    },
    ...overrides,
  });
}

function diagnosticsCheck(result: { checks: Array<{ checkId: string }> }) {
  return result.checks.find((check) => check.checkId === "diagnostics:workspace") as
    | { outcome: string; summary: string }
    | undefined;
}

describe("VerificationPipeline — diagnostics checks are judged on what they report", () => {
  it("fails a passing build when diagnostics report a new error in a changed file", async () => {
    const result = await pipelineWith({ diagnostics: [UNDECLARED_CLIENT] }).verify(
      input({ changedFiles: ["src/auth.jsx", "src/api/client.js"] }),
    );

    expect(diagnosticsCheck(result)?.outcome).toBe("failed");
    expect(diagnosticsCheck(result)?.summary).toContain(
      "src/auth.jsx:53 Cannot find name 'client'.",
    );
    expect(result.checks.find((check) => check.kind === "build")?.outcome).toBe("passed");
    expect(result.status).toBe("verification_failed");
    expect(result.reasonCodes).toContain("checks_failed");
  });

  it("still passes when diagnostics report nothing", async () => {
    const result = await pipelineWith({ diagnostics: [] }).verify(
      input({ changedFiles: ["src/auth.jsx", "src/api/client.js"] }),
    );

    expect(diagnosticsCheck(result)?.outcome).toBe("passed");
    expect(result.status).toBe("verified_success");
  });

  it("does not fail on warnings or on errors already in the baseline", async () => {
    const warning = { ...UNDECLARED_CLIENT, severity: "warning" as const, code: "W1" };
    const baseline: VerificationDiagnostic[] = [{ ...UNDECLARED_CLIENT }];
    const result = await pipelineWith({ diagnostics: [UNDECLARED_CLIENT, warning] }).verify(
      input({ changedFiles: ["src/auth.jsx"], baselineDiagnostics: baseline }),
    );

    expect(diagnosticsCheck(result)?.outcome).toBe("passed");
    expect(result.status).toBe("verified_success");
  });

  it("is unavailable, not passed, when no requested file is analyzed", async () => {
    const result = await pipelineWith({
      diagnostics: [],
      uncheckedPaths: ["src/styles.css"],
    }).verify(
      input({
        changedFiles: ["src/styles.css"],
        verification: {
          required: true,
          minimumEvidence: ["diagnostics", "diff_review"],
          allowUnavailable: true,
        },
      }),
    );

    expect(diagnosticsCheck(result)).toEqual(
      expect.objectContaining({
        outcome: "unavailable",
        summary: expect.stringContaining("no diagnostics provider analyzes src/styles.css"),
      }),
    );
    expect(result.status).toBe("implemented_unverified");
  });

  it("names files it could not analyze when others were analyzed", async () => {
    const result = await pipelineWith({
      diagnostics: [],
      uncheckedPaths: ["src/styles.css"],
    }).verify(input({ changedFiles: ["src/auth.jsx", "src/styles.css"] }));

    expect(diagnosticsCheck(result)?.outcome).toBe("passed");
    expect(diagnosticsCheck(result)?.summary).toContain("Not analyzed: src/styles.css.");
    expect(result.status).toBe("verified_success");
  });
});
