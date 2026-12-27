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

/** Flags that list, plan, or describe checks without starting a runtime. */
const NON_LAUNCHING_FLAG = /(?:^|\s)--(?:list|dry-run|help|version)\b/;

export type ExternalRuntimeMatch = { id: string; kind: ExternalRuntimeKind };

export function matchExternalRuntimeRunner(
  text: string | undefined,
  runners: readonly ExternalRuntimeRunner[] = EXTERNAL_RUNTIME_RUNNERS,
): ExternalRuntimeMatch | undefined {
  const value = text?.trim();
  if (!value || NON_LAUNCHING_FLAG.test(value)) return undefined;
  const hit = runners.find((runner) => runner.pattern.test(value));
  return hit ? { id: hit.id, kind: hit.kind } : undefined;
}
