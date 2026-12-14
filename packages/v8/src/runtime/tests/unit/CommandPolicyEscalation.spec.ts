import { describe, expect, it } from "vitest";

import {
  describePolicyException,
  policyExceptionFor,
} from "../../tools/CommandPolicyEscalation";
import {
  recordRunCreatedEntries,
  targetsRunCreatedPath,
} from "../../helpers/turn/RunCreatedPaths";
import { detectEnvironmentDenial } from "../../helpers/task/EnvironmentDenial";

describe("policyExceptionFor", () => {
  const argv = ["git", "init"];
  it("escalates a run_command refused as outside the grant", () => {
    for (const reasonCode of ["command_not_allowed", "command_injection"]) {
      expect(
        policyExceptionFor({ toolId: "run_command", args: { argv }, reasonCode }),
      ).toEqual({ toolId: "run_command", reason: reasonCode, argv });
    }
  });

  it("escalates a refused read-only command to the program-execution tool", () => {
    expect(
      policyExceptionFor({
        toolId: "run_readonly_command",
        args: { argv },
        reasonCode: "command_not_allowed",
      }),
    ).toEqual({ toolId: "run_command", reason: "command_not_allowed", argv });
  });

  it("keeps malformed calls and other tools as corrections", () => {
    expect(
      policyExceptionFor({
        toolId: "run_command",
        args: { argv },
        reasonCode: "invalid_arguments",
      }),
    ).toBeUndefined();
    expect(
      policyExceptionFor({
        toolId: "read_file",
        args: { argv },
        reasonCode: "command_not_allowed",
      }),
    ).toBeUndefined();
    expect(
      policyExceptionFor({
        toolId: "run_command",
        args: { argv: [] },
        reasonCode: "command_not_allowed",
      }),
    ).toBeUndefined();
  });

  it("describes the exception for the approval card", () => {
    expect(describePolicyException({ reason: "command_not_allowed", argv })).toContain(
      "git init",
    );
  });
});

describe("run-created scratch paths", () => {
  function makeStore() {
    const slices = new Map<string, unknown>();
    return {
      getSlice: <T>(key: string) => slices.get(key) as T | undefined,
      setSlice: (key: string, value: unknown) => void slices.set(key, value),
    };
  }

  it("allows deleting a created directory and anything inside it", () => {
    const store = makeStore();
    recordRunCreatedEntries(store, ["scratch"]);
    expect(targetsRunCreatedPath(store, "delete_directory", { path: "scratch" })).toBe(true);
    expect(targetsRunCreatedPath(store, "delete_file", { path: "scratch/a/b.txt" })).toBe(true);
  });

  it("does not exempt siblings, the root, or parent escapes", () => {
    const store = makeStore();
    recordRunCreatedEntries(store, ["scratch"]);
    for (const path of ["scratch2", "src", ".", "", "../scratch"]) {
      expect(targetsRunCreatedPath(store, "delete_directory", { path })).toBe(false);
    }
    expect(targetsRunCreatedPath(store, "read_file", { path: "scratch" })).toBe(false);
  });
});

describe("detectEnvironmentDenial", () => {
  it("returns the OS refusal line", () => {
    expect(
      detectEnvironmentDenial({
        exitCode: 1,
        stderr: "ok\nError: listen EPERM: operation not permitted 127.0.0.1\n",
      }),
    ).toContain("listen EPERM");
    expect(
      detectEnvironmentDenial({ result: { stdout: "mkdir: Operation not permitted" } }),
    ).toContain("Operation not permitted");
  });

  it("is silent for ordinary failures", () => {
    expect(detectEnvironmentDenial({ stderr: "AssertionError: 1 !== 2" })).toBeUndefined();
    expect(detectEnvironmentDenial(undefined)).toBeUndefined();
  });
});
