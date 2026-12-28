/**
 * Output signatures of a command its execution environment refused or could
 * not host: OS permission, sandbox, a missing program, an unreachable local
 * service, a browser / device runtime that would not start, or configuration
 * (environment variables, `.env` keys) the machine does not provide. Such a failure
 * says nothing about the change under test, so callers report it as blocked or
 * unavailable rather than failed. Add or remove an entry to tune detection.
 */

export const ENVIRONMENT_FAILURE_KINDS = [
  "os_permission",
  "sandbox",
  "missing_program",
  "service_unreachable",
  "browser_runtime",
  "device_runtime",
  "missing_config",
] as const;

export type EnvironmentFailureKind = (typeof ENVIRONMENT_FAILURE_KINDS)[number];

export type EnvironmentFailureSignature = {
  id: string;
  kind: EnvironmentFailureKind;
  pattern: RegExp;
};

export const ENVIRONMENT_FAILURE_SIGNATURES: readonly EnvironmentFailureSignature[] = [
  { id: "eperm", kind: "os_permission", pattern: /\bEPERM\b/ },
  { id: "eacces", kind: "os_permission", pattern: /\bEACCES\b/ },
  {
    id: "operation_not_permitted",
    kind: "os_permission",
    pattern: /\bOperation not permitted\b/i,
  },
  { id: "sandbox_exec", kind: "sandbox", pattern: /\bsandbox-exec:/ },
  {
    id: "sandbox_deny",
    kind: "sandbox",
    pattern: /\bsandbox\b.*\b(?:deny|denied|blocked|forbidden|restricted)\b/i,
  },
  {
    id: "command_not_found",
    kind: "missing_program",
    pattern: /\bcommand not found\b|\bis not recognized as an internal or external command\b/i,
  },
  {
    id: "spawn_enoent",
    kind: "missing_program",
    pattern: /\bspawn\s+\S+\s+ENOENT\b/,
  },
  {
    id: "execvp_failed",
    kind: "missing_program",
    pattern: /\bexecvp\(\)\s+of\s+.+\bfailed\b/,
  },
  {
    id: "local_connection_refused",
    kind: "service_unreachable",
    pattern: /\bECONNREFUSED\b.*(?:127\.0\.0\.1|localhost|::1|0\.0\.0\.0)/i,
  },
  {
    id: "webdriver_session_not_created",
    kind: "browser_runtime",
    pattern: /\bsession not created:|\bSessionNotCreatedError\b/i,
  },
  {
    id: "chrome_failed_to_start",
    kind: "browser_runtime",
    pattern: /\b(?:Chrome|Chromium|Microsoft Edge|msedge) failed to start\b|\bDevToolsActivePort file doesn't exist\b/i,
  },
  {
    id: "browser_binary_missing",
    kind: "browser_runtime",
    pattern: /\bcannot find (?:Chrome|Chromium|Firefox|Edge|msedge) binary\b/i,
  },
  {
    id: "browser_instance_exited",
    kind: "browser_runtime",
    pattern: /\b(?:Chrome|Chromium|Firefox|Edge|browser) instance exited\b/i,
  },
  {
    id: "browser_launch_failed",
    kind: "browser_runtime",
    pattern: /\bFailed to launch (?:the )?browser process\b/i,
  },
  {
    id: "browser_not_reachable",
    kind: "browser_runtime",
    pattern: /\b(?:chrome|browser) not reachable\b/i,
  },
  {
    id: "no_device_connected",
    kind: "device_runtime",
    pattern: /\bno (?:connected )?(?:devices?|emulators?)(?:\/emulators?)? (?:found|connected|attached)\b/i,
  },
  {
    id: "adb_device_offline",
    kind: "device_runtime",
    pattern: /\badb\b.*\bdevice (?:offline|unauthorized|not found)\b/i,
  },
  {
    id: "dotenv_key_missing",
    kind: "missing_config",
    pattern: /\b[A-Z][A-Z0-9_]{2,}\b[`'"]? (?:is )?(?:missing|not set|not defined|undefined) (?:from|in) (?:your |the )?\.env\b/,
  },
  {
    id: "env_var_not_set",
    kind: "missing_config",
    pattern: /\benvironment variable [`'"]?[A-Z][A-Z0-9_]{2,}[`'"]? (?:is )?(?:not set|missing|required|undefined|not defined)\b/i,
  },
  {
    id: "missing_required_env",
    kind: "missing_config",
    pattern: /\bmissing required env(?:ironment)?(?: var(?:iable)?s?)?\b[:\s]+[`'"]?[A-Z][A-Z0-9_]{2,}/i,
  },
  {
    id: "dotenv_file_missing",
    kind: "missing_config",
    pattern: /\bENOENT\b.*[\\/'"\s]\.env(?:\.[\w-]+)?['"]?(?:\s|$)/,
  },
];

export type EnvironmentFailureMatch = {
  id: string;
  kind: EnvironmentFailureKind;
  /** The output line carrying the signature, trimmed. */
  line: string;
};

const MAX_LINE_CHARS = 200;

/** First output line matching a registered signature; undefined if none. */
export function matchEnvironmentFailure(
  text: string | undefined,
  signatures: readonly EnvironmentFailureSignature[] = ENVIRONMENT_FAILURE_SIGNATURES,
): EnvironmentFailureMatch | undefined {
  if (!text) return undefined;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const hit = signatures.find((signature) => signature.pattern.test(line));
    if (hit) {
      return { id: hit.id, kind: hit.kind, line: line.slice(0, MAX_LINE_CHARS) };
    }
  }
  return undefined;
}
