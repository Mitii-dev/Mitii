import { unwrapShellCommand } from "./internal/ShellWrapperPolicy";

/** The program a command line really runs once interpreter wrappers are peeled. */
export function innermostCommandArgv(argv: readonly string[]): string[] {
  const unwrapped = unwrapShellCommand(argv);
  if (!unwrapped || "malformed" in unwrapped) return [...argv];
  const last = unwrapped.inner[unwrapped.inner.length - 1];
  return last ? [...last.argv] : [...argv];
}
