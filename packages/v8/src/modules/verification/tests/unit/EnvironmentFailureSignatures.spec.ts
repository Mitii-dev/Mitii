import { describe, expect, it } from "vitest";

import {
  ENVIRONMENT_FAILURE_KINDS,
  ENVIRONMENT_FAILURE_SIGNATURES,
  matchEnvironmentFailure,
} from "../../index";

describe("matchEnvironmentFailure", () => {
  it.each([
    ["os_permission", "Error: listen EPERM: operation not permitted 127.0.0.1"],
    ["os_permission", "open '/etc/x': EACCES"],
    ["sandbox", "sandbox-exec: execvp() of 'rg' failed: No such file or directory"],
    ["missing_program", "bash: wdio: command not found"],
    ["missing_program", "Error: spawn appium ENOENT"],
    ["service_unreachable", "connect ECONNREFUSED 127.0.0.1:4723"],
    [
      "browser_runtime",
      "WARN webdriver: WebDriverError: session not created: Chrome instance exited. Examine ChromeDriver verbose log",
    ],
    ["browser_runtime", "Error: Failed to launch the browser process!"],
    ["device_runtime", "No connected devices found"],
    ["device_runtime", "adb: device offline"],
  ])("classifies %s", (kind, text) => {
    expect(matchEnvironmentFailure(`ok\n${text}\n`)?.kind).toBe(kind);
  });

  it("returns the matching line, trimmed", () => {
    const hit = matchEnvironmentFailure("line one\n   bash: wdio: command not found  \n");
    expect(hit).toMatchObject({ id: "command_not_found", line: "bash: wdio: command not found" });
  });

  it("is silent for product failures and diagnostics", () => {
    for (const text of [
      "AssertionError: expected 1 to equal 2",
      "src/a.ts(10,7): error TS2415: Class 'A' incorrectly extends base class 'B'",
      "1 failing\n  1) login works: Error: element not interactable",
      "connect ECONNREFUSED 10.0.0.5:443",
      "",
      undefined,
    ]) {
      expect(matchEnvironmentFailure(text)).toBeUndefined();
    }
  });

  it("only uses registered kinds", () => {
    for (const signature of ENVIRONMENT_FAILURE_SIGNATURES) {
      expect(ENVIRONMENT_FAILURE_KINDS).toContain(signature.kind);
    }
  });

  it("accepts a caller-supplied signature table", () => {
    expect(
      matchEnvironmentFailure("custom runtime missing", [
        { id: "custom", kind: "missing_program", pattern: /custom runtime missing/ },
      ])?.id,
    ).toBe("custom");
  });
});
