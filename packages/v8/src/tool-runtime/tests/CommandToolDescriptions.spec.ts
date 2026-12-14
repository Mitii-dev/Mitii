import { describe, expect, it } from "vitest";

import { DEFAULT_COMMAND_TIMEOUT_MS } from "../defaults";
import { runCommandTool } from "../actions/handlers/runCommandTool";
import { runReadonlyCommandTool } from "../actions/handlers/runReadonlyCommandTool";

describe("command tool descriptions", () => {
  it.each([
    ["run_command", runCommandTool],
    ["run_readonly_command", runReadonlyCommandTool],
  ])("%s tells the model how long a call lives", (_name, tool) => {
    const text = tool.definition.description;
    expect(text).toContain(`${DEFAULT_COMMAND_TIMEOUT_MS / 1000}s`);
    expect(text).toContain("timeout");
  });

  it.each([
    ["run_command", runCommandTool],
    ["run_readonly_command", runReadonlyCommandTool],
  ])("%s runs under the command time limit", (_name, tool) => {
    expect(tool.definition.timeoutMs).toBe(DEFAULT_COMMAND_TIMEOUT_MS);
  });
});
