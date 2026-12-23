import { describe, expect, it } from "vitest";

import {
  InMemoryFileSystemAdapter,
  InMemoryProcessAdapter,
  ToolRuntimePipeline,
  directory,
} from "../index";
import type { ProcessExecRequest } from "../contracts";
import { runCommandInputSchema, runCommandOutputSchema } from "../catalog/families/mutation";
import {
  runReadonlyCommandInputSchema,
  runReadonlyCommandOutputSchema,
} from "../catalog/families/processNetworkMeta";
import { TOOL_REASON_CODES } from "../constants";
import { MAX_COMMAND_STDIN_CHARS } from "../defaults";
import { createReadOnlyGrant } from "./fixtures/grants";

const WORKSPACE = "/workspace";

function runtimeWith(handler: (request: ProcessExecRequest) => {
  awaitingInput?: boolean;
  promptTail?: string;
}) {
  const seen: ProcessExecRequest[] = [];
  const runtime = new ToolRuntimePipeline({
    fileSystem: new InMemoryFileSystemAdapter(WORKSPACE, directory({})),
    process: new InMemoryProcessAdapter(async (request) => {
      seen.push(request);
      return {
        exitCode: null,
        stdout: "Case id: ",
        stderr: "",
        timedOut: false,
        cancelled: false,
        truncated: false,
        ...handler(request),
      };
    }),
  });
  return { runtime, seen };
}

const grant = createReadOnlyGrant({
  commandRules: [{ prefixes: ["pnpm"], allowShellMetacharacters: false }],
});

describe("interactive command contract", () => {
  it("lists awaiting_input as a stable reason code", () => {
    expect(TOOL_REASON_CODES).toContain("awaiting_input");
  });

  it("maps a command stopped at a prompt to reason awaiting_input with the prompt text", async () => {
    const { runtime } = runtimeWith(() => ({
      awaitingInput: true,
      promptTail: "Case id:",
    }));
    const result = await runtime.execute({
      schemaVersion: 1,
      callId: "c1",
      toolName: "run_readonly_command",
      arguments: { argv: ["pnpm", "case:new"] },
      grant,
      workspaceRoot: WORKSPACE,
    });
    expect(result.status).toBe("timed_out");
    expect(result.reasonCode).toBe("awaiting_input");
    expect(result.warnings.join(" ")).toContain("stdin");
    expect(result.output).toMatchObject({ awaitingInput: true, promptTail: "Case id:" });
  });

  it("passes stdin answers through to the process", async () => {
    const { runtime, seen } = runtimeWith(() => ({}));
    const result = await runtime.execute({
      schemaVersion: 1,
      callId: "c2",
      toolName: "run_readonly_command",
      arguments: { argv: ["pnpm", "case:new"], stdin: "my-case\n" },
      grant,
      workspaceRoot: WORKSPACE,
    });
    expect(result.reasonCode).not.toBe("awaiting_input");
    expect(seen[0]?.stdin).toBe("my-case\n");
  });

  it.each([runCommandInputSchema, runReadonlyCommandInputSchema])(
    "input schema accepts bounded stdin only",
    (schema) => {
      expect(schema.safeParse({ argv: ["a"], stdin: "y\n" }).success).toBe(true);
      expect(
        schema.safeParse({ argv: ["a"], stdin: "y".repeat(MAX_COMMAND_STDIN_CHARS + 1) })
          .success,
      ).toBe(false);
    },
  );

  it.each([runCommandOutputSchema, runReadonlyCommandOutputSchema])(
    "output schema keeps the old shape and accepts awaitingInput fields",
    (schema) => {
      const base = { argv: ["a"], exitCode: 0, stdout: "", stderr: "", truncated: false };
      expect(schema.safeParse(base).success).toBe(true);
      expect(
        schema.safeParse({ ...base, awaitingInput: true, promptTail: "Name:" }).success,
      ).toBe(true);
      expect(schema.safeParse({ ...base, unknown: 1 }).success).toBe(false);
    },
  );
});
