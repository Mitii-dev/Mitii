/**
 * Command or script-body signatures of a check that needs a live browser or
 * device runtime to start. Such a check proves the change only where that
 * runtime exists, so planning keeps it out of the automated Verify set when a
 * runnable check is also declared. Add or remove an entry to tune detection.
 */

export const EXTERNAL_RUNTIME_KINDS = ["browser", "device"] as const;

export type ExternalRuntimeKind = (typeof EXTERNAL_RUNTIME_KINDS)[number];

export type ExternalRuntimeRunner = {
  id: string;
  kind: ExternalRuntimeKind;
  pattern: RegExp;
};

export const EXTERNAL_RUNTIME_RUNNERS: readonly ExternalRuntimeRunner[] = [
  { id: "webdriverio", kind: "browser", pattern: /(?:^|[\s/])wdio(?:\s|$)/ },
  { id: "playwright_test", kind: "browser", pattern: /\bplaywright\s+test\b/ },
  { id: "cypress_run", kind: "browser", pattern: /\bcypress\s+run\b/ },
  { id: "testcafe", kind: "browser", pattern: /(?:^|[\s/])testcafe\s/ },
  { id: "nightwatch", kind: "browser", pattern: /(?:^|[\s/])nightwatch(?:\s|$)/ },
  { id: "appium", kind: "device", pattern: /(?:^|[\s/])appium(?:\s|$)/ },
  { id: "detox_test", kind: "device", pattern: /\bdetox\s+test\b/ },
  { id: "maestro_test", kind: "device", pattern: /\bmaestro\s+test\b/ },
  { id: "flutter_drive", kind: "device", pattern: /\bflutter\s+drive\b/ },
  { id: "android_emulator", kind: "device", pattern: /\bemulator\s+-avd\b/ },
  {
    id: "simulator_boot",
    kind: "device",
    pattern: /\bxcrun\s+simctl\s+(?:boot|launch)\b/,
  },
];

/**
 * File-path signatures of runner configuration. A plan that writes one of
 * these, or a step that names one, wires a live-runtime suite; a script the
 * same plan creates and then runs belongs to that suite.
 */
export const EXTERNAL_RUNTIME_CONFIGS: readonly ExternalRuntimeRunner[] = [
  { id: "webdriverio_config", kind: "browser", pattern: /(?:^|[\\/])wdio(?:\.[\w-]+)*\.conf\.[cm]?[jt]s$/ },
  { id: "playwright_config", kind: "browser", pattern: /(?:^|[\\/])playwright(?:\.[\w-]+)*\.config\.[cm]?[jt]s$/ },
  { id: "cypress_config", kind: "browser", pattern: /(?:^|[\\/])cypress(?:\.[\w-]+)*\.config\.[cm]?[jt]s$/ },
  { id: "nightwatch_config", kind: "browser", pattern: /(?:^|[\\/])nightwatch(?:\.[\w-]+)*\.conf(?:ig)?\.[cm]?[jt]s$/ },
  { id: "testcafe_config", kind: "browser", pattern: /(?:^|[\\/])\.testcaferc\.(?:json|[cm]?js)$/ },
  { id: "detox_config", kind: "device", pattern: /(?:^|[\\/])(?:\.detoxrc(?:\.json|\.[cm]?js)?|detox\.config\.[cm]?[jt]s)$/ },
  { id: "appium_config", kind: "device", pattern: /(?:^|[\\/])\.appiumrc(?:\.json|\.ya?ml|\.[cm]?js)?$/ },
];

/** Flags that list, plan, or describe checks without starting a runtime. */
const NON_LAUNCHING_FLAG = /(?:^|\s)--(?:list|dry-run|help|version)\b/;
/** A lone `list` / `help` argument forwarded after `--` (`npm run x -- list`). */
const NON_LAUNCHING_POSITIONAL = /(?:^|\s)--\s+(?:list|help)$/;

/** True when the command only lists, plans, or describes checks. */
export function isNonLaunchingCommand(command: string | undefined): boolean {
  const value = command?.trim();
  if (!value) return false;
  return NON_LAUNCHING_FLAG.test(value) || NON_LAUNCHING_POSITIONAL.test(value);
}

export type ExternalRuntimeMatch = { id: string; kind: ExternalRuntimeKind };

export function matchExternalRuntimeRunner(
  text: string | undefined,
  runners: readonly ExternalRuntimeRunner[] = EXTERNAL_RUNTIME_RUNNERS,
): ExternalRuntimeMatch | undefined {
  const value = text?.trim();
  if (!value || isNonLaunchingCommand(value)) return undefined;
  const hit = runners.find((runner) => runner.pattern.test(value));
  return hit ? { id: hit.id, kind: hit.kind } : undefined;
}

/** Runner configuration a path names (`wdio.desktop.conf.ts`, `playwright.config.ts`, …). */
export function matchExternalRuntimeConfig(
  path: string | undefined,
  configs: readonly ExternalRuntimeRunner[] = EXTERNAL_RUNTIME_CONFIGS,
): ExternalRuntimeMatch | undefined {
  const value = path?.trim().replace(/^['"`]+|['"`,.;:)]+$/g, "");
  if (!value) return undefined;
  const hit = configs.find((config) => config.pattern.test(value));
  return hit ? { id: hit.id, kind: hit.kind } : undefined;
}
