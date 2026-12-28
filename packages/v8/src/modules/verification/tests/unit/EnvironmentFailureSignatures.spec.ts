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
    [
      "browser_runtime",
      "SessionNotCreatedError: Could not start a new session. Response code 500",
    ],
    [
      "browser_runtime",
      "unknown error: Chrome failed to start: exited abnormally. (chrome not reachable)",
    ],
    [
      "browser_runtime",
      "unknown error: DevToolsActivePort file doesn't exist",
    ],
    ["browser_runtime", "unknown error: cannot find Chrome binary"],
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
      "AssertionError: expected user session not created to be false",
      "1) login: Error: session not created for guest user",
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

  it.each([
    "Error: APPIUM_HOST is missing from your .env file.",
    "    at Config.require (scripts/helpers/config.ts:13:16)\nError: DATABASE_URL not set in .env",
    "Error: Environment variable 'STRIPE_KEY' is not set",
    "environment variable API_TOKEN is required",
    "Missing required environment variable: SENTRY_DSN",
    "Error: ENOENT: no such file or directory, open '/repo/.env'",
    "ENOENT: no such file or directory, open '.env.local'",
  ])("classifies missing configuration: %s", (text) => {
    expect(matchEnvironmentFailure(text)?.kind).toBe("missing_config");
  });

  it("does not treat env-flavoured product failures as missing configuration", () => {
    for (const text of [
      "AssertionError: expected env to equal 'prod'",
      "KeyError: 'API_TOKEN'",
      "expected process.env.NODE_ENV to be 'test'",
      "Error: ENOENT: no such file or directory, open 'src/environment.ts'",
      "TypeError: Cannot read properties of undefined (reading 'env')",
      "test: config throws when API_TOKEN is missing (expected)",
    ]) {
      expect(matchEnvironmentFailure(text), text).toBeUndefined();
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
