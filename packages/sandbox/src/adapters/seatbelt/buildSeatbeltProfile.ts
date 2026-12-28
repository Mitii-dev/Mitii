import type { SandboxPolicy } from '../../contracts/policy.js';
import { withResolvedAliases } from '../../helpers/resolvePathAliases.js';
import {
  MACOS_PLATFORM_READ_PATHS,
  writableDefaults,
} from '../../helpers/platformReads.js';

function subpathRule(op: string, path: string): string {
  return `(${op} (subpath ${JSON.stringify(path)}))`;
}

/** Host-local sockets only; other machines stay unreachable. */
const LOOPBACK_RULES = [
  '(allow network-bind (local ip "localhost:*"))',
  '(allow network-inbound (local ip "localhost:*"))',
  '(allow network-outbound (remote ip "localhost:*"))',
];

/**
 * System lookup services (user temp directory, user database, notifications)
 * that ordinary toolchains call at startup. Without them a deny-default
 * profile breaks programs that merely ask where the temp directory is.
 */
const SYSTEM_SERVICE_RULE =
  '(allow mach-lookup (global-name-prefix "com.apple.system"))';

/**
 * GUI app binaries (`*.app/Contents/MacOS/*`: browsers, Electron apps) cannot
 * reach the window server under this profile and abort with a macOS crash
 * dialog; refusing the exec makes them fail fast with "Operation not
 * permitted". Must follow `(allow process-exec)`: the later rule wins.
 */
const GUI_APP_EXEC_DENY_RULE =
  '(deny process-exec (regex #"\\.app/Contents/MacOS/"))';

/**
 * Seatbelt profile: deny-by-default, process spawn allowed, writes limited to
 * workspace / tmp / writablePaths, network gated by policy.
 * Read scope follows isolationProfile (strict | balanced | permissive).
 */
export function buildSeatbeltProfile(policy: SandboxPolicy): string {
  const profile = policy.isolationProfile ?? 'balanced';
  const writable = withResolvedAliases([
    ...writableDefaults(policy.workspaceRoot),
    ...(policy.writablePaths ?? []),
  ]);
  const uniqueWritable = writable;
  const writeRules = uniqueWritable
    .map((path) => subpathRule('allow file-write*', path))
    .join('\n  ');
  const denyReadRules = withResolvedAliases(policy.denyReadPaths ?? [])
    .map((path) => subpathRule('deny file-read*', path))
    .join('\n  ');

  const networkRule =
    policy.network === 'allow'
      ? '(allow network*)'
      : [
          '(deny network*)',
          ...(policy.loopback === 'deny' ? [] : LOOPBACK_RULES),
        ].join('\n');

  let readBlock: string;
  if (profile === 'permissive' || profile === 'balanced') {
    // Broad reads keep toolchain success high; writes/network stay fenced.
    readBlock = '(allow file-read*)';
  } else {
    const readable = withResolvedAliases([
      policy.workspaceRoot,
      ...writable,
      ...MACOS_PLATFORM_READ_PATHS,
      ...(policy.readablePaths ?? []),
    ]);
    readBlock = readable
      .map((path) => subpathRule('allow file-read*', path))
      .join('\n  ');
  }

  return `
(version 1)
(deny default)
(allow process-exec)
${GUI_APP_EXEC_DENY_RULE}
(allow process-fork)
(allow sysctl-read)
${SYSTEM_SERVICE_RULE}
(allow file-write-data (literal "/dev/null"))
(allow file-ioctl (literal "/dev/null"))
(allow file-read-data (literal "/dev/null"))
(allow file-read-metadata)
${readBlock}
${writeRules}
${denyReadRules}
${networkRule}
`.trim();
}
