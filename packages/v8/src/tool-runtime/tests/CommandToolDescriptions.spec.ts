import { describe, expect, it } from "vitest";

import {
  DEFAULT_COMMAND_TIMEOUT_MS,
  DEFAULT_READONLY_COMMAND_TIMEOUT_MS,
} from "../defaults";
import { runCommandTool } from "../actions/handlers/runCommandTool";
import { runReadonlyCommandTool } from "../actions/handlers/runReadonlyCommandTool";

const cases = [
  ["run_command", runCommandTool, DEFAULT_COMMAND_TIMEOUT_MS],
  ["run_readonly_command", runReadonlyCommandTool, DEFAULT_READONLY_COMMAND_TIMEOUT_MS],
] as const;

describe("command tool descriptions", () => {
  it.each(cases)("%s tells the model how long a call lives", (_name, tool, limitMs) => {
    const text = tool.definition.description;
    expect(text).toContain(`${limitMs / 1000}s`);
    expect(text).toContain("timeout");
  });

  it.each(cases)("%s tells the model commands are non-interactive", (_name, tool) => {
    const text = tool.definition.description;
    expect(text).toContain("stdin is closed");
    expect(text).toContain("awaiting_input");
  });

  it.each(cases)("%s runs under its own time limit", (_name, tool, limitMs) => {
    expect(tool.definition.timeoutMs).toBe(limitMs);
  });

  it("read-only checks stop sooner than mutating commands", () => {
    expect(DEFAULT_READONLY_COMMAND_TIMEOUT_MS).toBeLessThan(DEFAULT_COMMAND_TIMEOUT_MS);
  });

  it.each(cases)("%s exposes optional stdin answers to the model", (_name, tool) => {
    const schema = tool.definition.modelInputSchema as {
      properties: Record<string, { type?: string }>;
      required: string[];
    };
    expect(schema.properties.stdin?.type).toBe("string");
    expect(schema.required).not.toContain("stdin");
  });
});
