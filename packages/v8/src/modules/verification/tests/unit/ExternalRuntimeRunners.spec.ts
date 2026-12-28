import { describe, expect, it } from "vitest";

import {
  EXTERNAL_RUNTIME_CONFIGS,
  EXTERNAL_RUNTIME_KINDS,
  EXTERNAL_RUNTIME_RUNNERS,
  isNonLaunchingCommand,
  matchExternalRuntimeConfig,
  matchExternalRuntimeRunner,
} from "../../index";

describe("matchExternalRuntimeRunner", () => {
  it.each([
    ["wdio run wdio.desktop.conf.ts", "webdriverio", "browser"],
    ["npx playwright test", "playwright_test", "browser"],
    ["cypress run --spec a.cy.ts", "cypress_run", "browser"],
    ["appium --port 4723", "appium", "device"],
    ["detox test -c ios.sim", "detox_test", "device"],
    ["flutter drive --target=test_driver/app.dart", "flutter_drive", "device"],
    ["emulator -avd Pixel_7", "android_emulator", "device"],
  ])("matches %s", (text, id, kind) => {
    expect(matchExternalRuntimeRunner(text)).toEqual({ id, kind });
  });

  it("ignores commands that only list or describe checks", () => {
    expect(matchExternalRuntimeRunner("playwright test --list")).toBeUndefined();
    expect(matchExternalRuntimeRunner("wdio run conf.ts --dry-run")).toBeUndefined();
  });

  it("ignores unit runners and empty input", () => {
    expect(matchExternalRuntimeRunner("vitest run")).toBeUndefined();
    expect(matchExternalRuntimeRunner("node --test")).toBeUndefined();
    expect(matchExternalRuntimeRunner("")).toBeUndefined();
    expect(matchExternalRuntimeRunner(undefined)).toBeUndefined();
  });

  it("registers only known kinds and accepts a custom table", () => {
    for (const runner of EXTERNAL_RUNTIME_RUNNERS) {
      expect(EXTERNAL_RUNTIME_KINDS).toContain(runner.kind);
    }
    expect(
      matchExternalRuntimeRunner("robot suite", [
        { id: "robot", kind: "device", pattern: /\brobot\b/ },
      ]),
    ).toEqual({ id: "robot", kind: "device" });
  });
});

describe("matchExternalRuntimeConfig", () => {
  it.each([
    ["wdio.conf.ts", "webdriverio_config", "browser"],
    ["wdio.desktop.conf.ts", "webdriverio_config", "browser"],
    ["config/wdio.mobile.conf.mjs", "webdriverio_config", "browser"],
    ["playwright.config.ts", "playwright_config", "browser"],
    ["e2e/playwright.ci.config.js", "playwright_config", "browser"],
    ["cypress.config.cjs", "cypress_config", "browser"],
    ["nightwatch.conf.js", "nightwatch_config", "browser"],
    [".testcaferc.json", "testcafe_config", "browser"],
    [".detoxrc.json", "detox_config", "device"],
    ["detox.config.js", "detox_config", "device"],
    [".appiumrc.yaml", "appium_config", "device"],
    ["`wdio.desktop.conf.ts`,", "webdriverio_config", "browser"],
  ])("matches %s", (path, id, kind) => {
    expect(matchExternalRuntimeConfig(path)).toEqual({ id, kind });
  });

  it.each([
    "vite.config.ts",
    "vitest.config.ts",
    "src/wdio-helpers.ts",
    "playwright.ts",
    "scripts/wdio.ts",
    "cypress/e2e/login.cy.ts",
    "",
  ])("ignores %s", (path) => {
    expect(matchExternalRuntimeConfig(path)).toBeUndefined();
  });

  it("registers only known kinds", () => {
    for (const config of EXTERNAL_RUNTIME_CONFIGS) {
      expect(EXTERNAL_RUNTIME_KINDS).toContain(config.kind);
    }
  });
});

describe("isNonLaunchingCommand", () => {
  it.each([
    "npm run test:profile -- --list",
    "wdio run conf.ts --dry-run",
    "npx playwright --version",
    "npm run test:profile -- list",
    "pnpm test:profile -- help",
  ])("is true for %s", (command) => {
    expect(isNonLaunchingCommand(command)).toBe(true);
  });

  it.each([
    "npm run test:profile -- smoke desktop",
    "npm run test:profile -- list smoke",
    "npm run list",
    "node scripts/list.js",
    "npm run test:profile -- --listing",
    "",
    undefined,
  ])("is false for %s", (command) => {
    expect(isNonLaunchingCommand(command)).toBe(false);
  });
});
