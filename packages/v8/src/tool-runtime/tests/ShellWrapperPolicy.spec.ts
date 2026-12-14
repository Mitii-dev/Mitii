import { describe, expect, it } from "vitest";

import { validateReadonlyCommand } from "../internal/CommandPolicy";
import { innermostCommandArgv } from "../shellWrapper";
import {
  isLoaderEnvName,
  unwrapShellCommand,
} from "../internal/ShellWrapperPolicy";

const RULES = [{ prefixes: ["pnpm test", "bash"], allowShellMetacharacters: false }];

function reasonOf(argv: string[], approved?: string[][]): string | undefined {
  try {
    validateReadonlyCommand({ argv, commandRules: RULES, approvedCommands: approved });
    return undefined;
  } catch (error) {
    return (error as { reasonCode?: string }).reasonCode;
  }
}

describe("shell wrapper policy", () => {
  it("accepts a wrapper whose inner command is itself allowed", () => {
    expect(reasonOf(["bash", "-c", "TMPDIR=/x pnpm test"])).toBeUndefined();
  });

  it("rejects a wrapper whose inner command is not allowed", () => {
    expect(reasonOf(["bash", "-c", "curl http://example.com"])).toBe(
      "command_not_allowed",
    );
  });

  it("rejects loader environment assignments in the inner script", () => {
    expect(reasonOf(["bash", "-c", "LD_PRELOAD=/x pnpm test"])).toBeDefined();
    expect(isLoaderEnvName("NODE_OPTIONS")).toBe(true);
    expect(isLoaderEnvName("TMPDIR")).toBe(false);
  });

  it("judges nested wrappers by their innermost command", () => {
    expect(reasonOf(["bash", "-c", "sh -c 'curl x'"])).toBe("command_not_allowed");
  });

  it("rejects malformed wrappers", () => {
    expect(unwrapShellCommand(["bash", "-c"])).toMatchObject({
      malformed: expect.any(String),
    });
    expect(reasonOf(["bash", "-c"])).toBeDefined();
  });

  it("is not a wrapper when no interpreter flag is passed", () => {
    expect(unwrapShellCommand(["pnpm", "test"])).toBeUndefined();
  });

  it("reports the program that really runs", () => {
    expect(innermostCommandArgv(["bash", "-c", "TMPDIR=/x pnpm test"])).toEqual([
      "pnpm",
      "test",
    ]);
    expect(innermostCommandArgv(["pnpm", "test"])).toEqual(["pnpm", "test"]);
  });
});

describe("user-approved commands", () => {
  it("lets an exact approved argv bypass the allowlist", () => {
    const argv = ["curl", "http://example.com"];
    expect(reasonOf(argv)).toBe("command_not_allowed");
    expect(reasonOf(argv, [argv])).toBeUndefined();
  });

  it("does not generalize beyond the exact argv", () => {
    expect(
      reasonOf(["curl", "http://other.example"], [["curl", "http://example.com"]]),
    ).toBe("command_not_allowed");
  });
});
