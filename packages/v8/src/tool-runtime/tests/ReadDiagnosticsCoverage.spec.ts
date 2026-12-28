import { describe, expect, it } from "vitest";

import {
  InMemoryFileSystemAdapter,
  InMemoryProcessAdapter,
  ToolRuntimePipeline,
  directory,
  file,
} from "../index";
import type { DiagnosticItem, DiagnosticsPort } from "../index";
import { readDiagnosticsOutputSchema } from "../internal/ToolCatalog";
import { createReadOnlyGrant } from "./fixtures/grants";

const WORKSPACE = "/workspace";

function runtimeWith(diagnostics: DiagnosticsPort) {
  return new ToolRuntimePipeline({
    fileSystem: new InMemoryFileSystemAdapter(
      WORKSPACE,
      directory({
        src: directory({
          "util.ts": file("export const n = 1;\n"),
          "main.py": file("print(1)\n"),
          styles: directory({ "app.css": file("a {}\n") }),
        }),
      }),
    ),
    process: new InMemoryProcessAdapter(async () => ({
      exitCode: 0,
      stdout: "",
      stderr: "",
      timedOut: false,
      cancelled: false,
      truncated: false,
    })),
    diagnostics,
  });
}

async function readDiagnostics(diagnostics: DiagnosticsPort, paths: string[]) {
  const result = await runtimeWith(diagnostics).execute({
    schemaVersion: 1,
    callId: "d1",
    toolName: "read_diagnostics",
    arguments: { paths },
    grant: createReadOnlyGrant(),
    workspaceRoot: WORKSPACE,
  });
  expect(result.status).toBe("succeeded");
  return readDiagnosticsOutputSchema.parse(result.output);
}

const typeScriptOnly: DiagnosticsPort = {
  readDiagnostics: async () => [],
  coversFile: (path) => path.endsWith(".ts"),
};

describe("read_diagnostics coverage", () => {
  it("lists requested files the host does not analyze", async () => {
    const output = await readDiagnostics(typeScriptOnly, [
      "src/util.ts",
      "src/main.py",
      "src/styles/app.css",
    ]);

    expect(output.diagnostics).toEqual([]);
    expect(output.uncheckedPaths).toEqual(["src/main.py", "src/styles/app.css"]);
  });

  it("does not list directories or files that do not exist", async () => {
    const output = await readDiagnostics(typeScriptOnly, [
      "src/styles",
      "src/deleted.py",
      "src/util.ts",
    ]);

    expect(output.uncheckedPaths).toBeUndefined();
  });

  it("omits the field when the host does not report coverage", async () => {
    const finding: DiagnosticItem = {
      path: "src/main.py",
      severity: "error",
      message: "boom",
      startLine: 1,
    };
    const output = await readDiagnostics(
      { readDiagnostics: async () => [finding] },
      ["src/main.py"],
    );

    expect(output).toEqual({ diagnostics: [finding] });
  });

  it("keeps the output contract strict", () => {
    expect(() =>
      readDiagnosticsOutputSchema.parse({ diagnostics: [], uncheckedPaths: [1] }),
    ).toThrow();
    expect(
      readDiagnosticsOutputSchema.parse({ diagnostics: [], uncheckedPaths: ["a.py"] }),
    ).toEqual({ diagnostics: [], uncheckedPaths: ["a.py"] });
  });
});
