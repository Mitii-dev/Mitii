import {
  NON_INTERACTIVE_COMMAND_ENV,
  STRIPPED_COMMAND_ENV_PREFIXES,
} from "../defaults";

/**
 * Child-process environment with prompts, pagers, and editors disabled.
 * Caller-provided values win over the non-interactive defaults, except
 * leaked package-manager config, which is always dropped.
 */
export function buildNonInteractiveEnv(
  base: Readonly<Record<string, string | undefined>> | undefined,
): Record<string, string> {
  const env: Record<string, string> = { ...NON_INTERACTIVE_COMMAND_ENV };
  for (const [key, value] of Object.entries(base ?? {})) {
    if (typeof value !== "string") continue;
    if (STRIPPED_COMMAND_ENV_PREFIXES.some((prefix) => key.startsWith(prefix))) {
      continue;
    }
    env[key] = value;
  }
  return env;
}
