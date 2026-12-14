/**
 * A command interpreter invoked with an inline script (`<shell> -c "<script>"`)
 * runs a program the argv never names. Policy has to judge that inner program,
 * or one allowed interpreter prefix opens every command.
 */

/** Interpreters whose `-c` flag runs the next argument as a command line. */
const COMMAND_INTERPRETERS = new Set([
  "sh",
  "bash",
  "zsh",
  "dash",
  "ksh",
  "fish",
  "csh",
  "tcsh",
]);

/** Variables that change what a program loads or how it is found. */
const LOADER_ENV_NAME = /^(?:LD_[A-Z_]+|DYLD_[A-Z_]+|PATH|NODE_OPTIONS|BASH_ENV|ENV|SHELLOPTS|IFS|PS4)$/;
const ENV_ASSIGNMENT = /^([A-Za-z_][A-Za-z0-9_]*)=/;
const MAX_WRAPPER_DEPTH = 3;

export interface ShellWrapperInner {
  /** The program and arguments the script runs. */
  argv: string[];
  /** Names of leading VAR=value assignments in the script. */
  assignedEnv: string[];
}

function basename(program: string): string {
  const parts = program.split(/[\\/]/);
  return parts[parts.length - 1] ?? program;
}

/**
 * The inner command of an interpreter `-c` call, or undefined when argv is not
 * one. Throws nothing: callers decide how to treat malformed wrappers.
 */
export function parseShellWrapper(
  argv: readonly string[],
): ShellWrapperInner | { malformed: string } | undefined {
  const program = argv[0];
  if (!program || !COMMAND_INTERPRETERS.has(basename(program))) {
    return undefined;
  }
  let index = 1;
  let runsInlineScript = false;
  while (index < argv.length && argv[index]!.startsWith("-")) {
    if (/^-[A-Za-z]*c[A-Za-z]*$/.test(argv[index]!)) runsInlineScript = true;
    index += 1;
  }
  if (!runsInlineScript) return undefined;
  const script = argv[index];
  if (script === undefined || script.trim().length === 0) {
    return { malformed: "shell wrapper has no script" };
  }
  if (argv.length > index + 1) {
    return { malformed: "shell wrapper passes extra positional arguments" };
  }
  const tokens = script.trim().split(/\s+/);
  const assignedEnv: string[] = [];
  while (tokens.length > 0) {
    const match = ENV_ASSIGNMENT.exec(tokens[0]!);
    if (!match) break;
    assignedEnv.push(match[1]!);
    tokens.shift();
  }
  if (tokens.length === 0) {
    return { malformed: "shell wrapper script only assigns variables" };
  }
  return { argv: tokens, assignedEnv };
}

/** The chain of inner commands a (possibly nested) wrapper would run. */
export function unwrapShellCommand(
  argv: readonly string[],
): { inner: ShellWrapperInner[] } | { malformed: string } | undefined {
  const chain: ShellWrapperInner[] = [];
  let current: readonly string[] = argv;
  for (let depth = 0; depth < MAX_WRAPPER_DEPTH; depth += 1) {
    const parsed = parseShellWrapper(current);
    if (!parsed) break;
    if ("malformed" in parsed) return parsed;
    chain.push(parsed);
    current = parsed.argv;
  }
  if (chain.length === 0) return undefined;
  if (parseShellWrapper(current)) {
    return { malformed: "shell wrappers are nested too deeply" };
  }
  return { inner: chain };
}

export function isLoaderEnvName(name: string): boolean {
  return LOADER_ENV_NAME.test(name);
}
