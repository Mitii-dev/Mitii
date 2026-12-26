import {
  argumentLeavesWorkspace,
  resolveCommandPathOperand,
} from "./CommandPathReach";
import * as path from "node:path";
import { splitShellScript, type ScriptSegment } from "./CommandRiskScript";
import { assessGitCommand } from "./GitCommandRisk";
import {
  assessment,
  ROUTINE_ASSESSMENT,
  type CommandRiskAssessment,
} from "./CommandRiskTypes";
import {
  COMMAND_RISK_RANK,
  CONTAINER_DESTRUCTIVE_SUBCOMMANDS,
  CONTAINER_PROGRAMS,
  DESTRUCTIVE_PROGRAMS,
  HTTP_CLIENT_PROGRAMS,
  HTTP_WRITE_FLAGS,
  HTTP_WRITE_METHODS,
  PRIVILEGED_PROGRAMS,
  RECURSIVE_DESTRUCTIVE_PROGRAMS,
  REGISTRY_PROGRAMS,
  REGISTRY_PUBLISH_SUBCOMMANDS,
  REMOTE_INFRA_PROGRAMS,
  STDIN_EXECUTORS,
  SYSTEM_PACKAGE_PROGRAMS,
  SYSTEM_PROGRAMS,
  TRANSPARENT_WRAPPERS,
} from "../rules/commandRisk";

export type { CommandRiskAssessment } from "./CommandRiskTypes";

const MAX_WRAPPER_DEPTH = 4;
const SHELL_INTERPRETERS = new Set(["sh", "bash", "zsh", "dash", "ksh", "fish"]);
const REMOTE_SHELL_PROGRAMS = new Set(["ssh", "scp", "sftp", "rsync", "nc", "ncat", "telnet", "ftp"]);
const GLOBAL_INSTALL_SUBCOMMANDS = new Set(["install", "add", "i", "remove", "uninstall", "rm", "update", "upgrade", "link"]);
const MACHINE_PACKAGE_SUBCOMMANDS = new Set(["install", "remove", "uninstall", "purge", "upgrade", "update", "autoremove", "tap", "untap"]);
/** Wrapper options that consume the next argument. */
const WRAPPER_OPTIONS_WITH_VALUE = new Set(["-n", "-I", "-P", "-L", "-d", "-s", "-u", "-S", "-c"]);
const ENV_ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;

function programName(token: string): string {
  const parts = token.split(/[\\/]/);
  return (parts[parts.length - 1] ?? token).toLowerCase();
}

function higher(
  a: CommandRiskAssessment,
  b: CommandRiskAssessment | undefined,
): CommandRiskAssessment {
  if (!b) return a;
  return COMMAND_RISK_RANK[b.risk] > COMMAND_RISK_RANK[a.risk] ? b : a;
}

/** Drop leading assignments and wrappers (`env`, `nohup`, `xargs`, …). */
function stripWrappers(tokens: readonly string[]): string[] {
  let rest = [...tokens];
  for (let depth = 0; depth < MAX_WRAPPER_DEPTH; depth += 1) {
    while (rest.length > 0 && ENV_ASSIGNMENT.test(rest[0]!)) rest.shift();
    const head = rest[0] ? programName(rest[0]) : undefined;
    if (!head || !TRANSPARENT_WRAPPERS.has(head)) break;
    rest = rest.slice(1);
    while (rest.length > 0) {
      const next = rest[0]!;
      if (ENV_ASSIGNMENT.test(next) || /^\d+[smhd]?$/.test(next)) {
        rest.shift();
      } else if (next.startsWith("-")) {
        rest.shift();
        if (WRAPPER_OPTIONS_WITH_VALUE.has(next)) rest.shift();
      } else break;
    }
  }
  return rest;
}

function subcommandOf(args: readonly string[]): string | undefined {
  return args.find((arg) => !arg.startsWith("-"));
}

function hasShortOrLongFlag(args: readonly string[], ...flags: string[]): boolean {
  return args.some((arg) => flags.includes(arg));
}

function hasRecursiveFlag(args: readonly string[]): boolean {
  return args.some(
    (arg) =>
      arg === "--recursive" || (/^-[A-Za-z]+$/.test(arg) && /[rR]/.test(arg)),
  );
}

/** The program-level finding for one segment, before paths are considered. */
function assessProgram(
  tokens: readonly string[],
  workspaceRoot: string | undefined,
  depth: number,
  hostProjectStoreRoot?: string,
): CommandRiskAssessment {
  const argv = stripWrappers(tokens);
  const head = argv[0];
  if (!head) return ROUTINE_ASSESSMENT;
  const name = programName(head);
  const args = argv.slice(1);

  if (PRIVILEGED_PROGRAMS.has(name)) {
    return assessment("critical", "command_risk_privileged", "Runs with elevated privileges.");
  }
  if (SYSTEM_PROGRAMS.has(name) || name.startsWith("mkfs")) {
    return assessment("critical", "command_risk_system", "Changes the machine, not the repository.");
  }
  if (SHELL_INTERPRETERS.has(name)) {
    const script = shellScript(args);
    if (script !== undefined && depth < MAX_WRAPPER_DEPTH) {
      return classifyScript(script, workspaceRoot, depth + 1, hostProjectStoreRoot);
    }
  }
  if (name === "git") return assessGitCommand(argv) ?? ROUTINE_ASSESSMENT;
  if (DESTRUCTIVE_PROGRAMS.has(name)) {
    return assessment("destructive", "command_risk_destructive_program", `\`${name}\` deletes or overwrites what it targets.`);
  }
  if (RECURSIVE_DESTRUCTIVE_PROGRAMS.has(name) && hasRecursiveFlag(args)) {
    return assessment("destructive", "command_risk_recursive_change", `\`${name}\` applied recursively changes many files.`);
  }
  if (name === "find") {
    return assessFind(args, workspaceRoot, depth, hostProjectStoreRoot);
  }
  if (name === "rsync" && hasShortOrLongFlag(args, "--delete", "--remove-source-files")) {
    return assessment("destructive", "command_risk_destructive_program", "`rsync --delete` removes files at the destination.");
  }
  if (REMOTE_SHELL_PROGRAMS.has(name)) {
    return assessment("outside_workspace", "command_risk_remote_access", `\`${name}\` talks to another machine.`);
  }
  if (HTTP_CLIENT_PROGRAMS.has(name)) return assessHttpClient(args);
  if (CONTAINER_PROGRAMS.has(name)) return assessContainer(args);
  const infra = REMOTE_INFRA_PROGRAMS.get(name);
  if (infra) {
    const sub = subcommandOf(args);
    if (sub && infra.has(sub)) {
      return assessment("critical", "command_risk_remote_infrastructure", `\`${name} ${sub}\` changes remote infrastructure.`);
    }
  }
  if (SYSTEM_PACKAGE_PROGRAMS.has(name)) {
    const sub = subcommandOf(args);
    if (sub && MACHINE_PACKAGE_SUBCOMMANDS.has(sub)) {
      return assessment("outside_workspace", "command_risk_machine_package", `\`${name} ${sub}\` changes software installed on this machine.`);
    }
  }
  if (REGISTRY_PROGRAMS.has(name)) return assessRegistry(name, args);
  return ROUTINE_ASSESSMENT;
}

function shellScript(args: readonly string[]): string | undefined {
  let index = 0;
  let inline = false;
  while (index < args.length && args[index]!.startsWith("-")) {
    if (/^-[A-Za-z]*c[A-Za-z]*$/.test(args[index]!)) inline = true;
    index += 1;
  }
  return inline ? args[index] : undefined;
}

function assessFind(
  args: readonly string[],
  workspaceRoot: string | undefined,
  depth: number,
  hostProjectStoreRoot?: string,
): CommandRiskAssessment {
  if (args.includes("-delete")) {
    return assessment("destructive", "command_risk_destructive_program", "`find -delete` removes every match.");
  }
  let result = ROUTINE_ASSESSMENT;
  for (let i = 0; i < args.length; i += 1) {
    if (!["-exec", "-execdir", "-ok", "-okdir"].includes(args[i]!)) continue;
    const inner: string[] = [];
    for (let j = i + 1; j < args.length && args[j] !== ";" && args[j] !== "+" && args[j] !== "\\;"; j += 1) {
      inner.push(args[j]!);
    }
    if (depth < MAX_WRAPPER_DEPTH) {
      result = higher(
        result,
        classifySegment(
          { tokens: inner, redirectTargets: [], pipedFromPrevious: false },
          workspaceRoot,
          depth + 1,
          hostProjectStoreRoot,
        ),
      );
    }
  }
  return result;
}

function assessHttpClient(args: readonly string[]): CommandRiskAssessment {
  const sendsData = args.some(
    (arg) =>
      HTTP_WRITE_FLAGS.has(arg) ||
      [...HTTP_WRITE_FLAGS].some((flag) => flag.startsWith("--") && arg.startsWith(`${flag}=`)),
  );
  const methodIndex = args.findIndex((arg) => arg === "-X" || arg === "--request");
  const method = methodIndex >= 0 ? args[methodIndex + 1]?.toUpperCase() : undefined;
  const inlineMethod = args.find((arg) => arg.startsWith("--request="))?.slice(10).toUpperCase();
  if (sendsData || (method && HTTP_WRITE_METHODS.has(method)) || (inlineMethod && HTTP_WRITE_METHODS.has(inlineMethod))) {
    return assessment("outside_workspace", "command_risk_remote_write", "Sends data to a remote server.");
  }
  return ROUTINE_ASSESSMENT;
}

function assessContainer(args: readonly string[]): CommandRiskAssessment {
  const destructive = args.some((arg) => CONTAINER_DESTRUCTIVE_SUBCOMMANDS.has(arg));
  return destructive
    ? assessment("destructive", "command_risk_container_discard", "Removes containers, images, or volumes.")
    : ROUTINE_ASSESSMENT;
}

function assessRegistry(name: string, args: readonly string[]): CommandRiskAssessment {
  const sub = subcommandOf(args);
  if (sub && REGISTRY_PUBLISH_SUBCOMMANDS.has(sub)) {
    return assessment("critical", "command_risk_registry_publish", `\`${name} ${sub}\` changes a package registry or credentials.`);
  }
  const global =
    hasShortOrLongFlag(args, "-g", "--global", "--location=global") ||
    (name === "yarn" && sub === "global") ||
    (name === "cargo" && sub === "install") ||
    (name === "pip" && args.includes("--user"));
  if (global && (name === "cargo" || (sub && (GLOBAL_INSTALL_SUBCOMMANDS.has(sub) || sub === "global")) || args.includes("--user"))) {
    return assessment("outside_workspace", "command_risk_global_install", "Installs outside this repository.");
  }
  return ROUTINE_ASSESSMENT;
}

function classifySegment(
  segment: ScriptSegment,
  workspaceRoot: string | undefined,
  depth: number,
  hostProjectStoreRoot?: string,
): CommandRiskAssessment {
  const program = assessProgram(
    segment.tokens,
    workspaceRoot,
    depth,
    hostProjectStoreRoot,
  );
  const operands = [...segment.tokens.slice(1), ...segment.redirectTargets];
  const reaches = operands.some((token) =>
    argumentLeavesWorkspaceOutsideStore(
      token,
      workspaceRoot,
      hostProjectStoreRoot,
    ),
  );
  if (!reaches) return program;
  if (program.risk === "destructive") {
    return assessment("critical", "command_risk_destructive_outside_workspace", "Deletes or overwrites something outside the workspace.");
  }
  return higher(
    assessment("outside_workspace", "command_risk_outside_workspace_path", "Reads or writes a path outside the workspace."),
    program,
  );
}

function classifyScript(
  script: string,
  workspaceRoot: string | undefined,
  depth: number,
  hostProjectStoreRoot?: string,
): CommandRiskAssessment {
  const segments = splitShellScript(script);
  let result = ROUTINE_ASSESSMENT;
  let previous: ScriptSegment | undefined;
  for (const segment of segments) {
    result = higher(
      result,
      classifySegment(segment, workspaceRoot, depth, hostProjectStoreRoot),
    );
    if (segment.pipedFromPrevious && previous) {
      const target = stripWrappers(segment.tokens)[0];
      const source = stripWrappers(previous.tokens)[0];
      if (
        target &&
        source &&
        STDIN_EXECUTORS.has(programName(target)) &&
        HTTP_CLIENT_PROGRAMS.has(programName(source))
      ) {
        result = higher(result, assessment("critical", "command_risk_pipe_to_executor", "Runs downloaded code without reviewing it."));
      }
    }
    previous = segment;
  }
  return result;
}

/**
 * Classify a command by what it can do, not by which program family it is.
 * `argv` is the exact argument vector; shell interpreters with an inline
 * script are judged by every program the script runs.
 */
export function classifyCommandRisk(input: {
  argv: readonly string[];
  /** Absolute workspace root; without it, absolute paths count as outside. */
  workspaceRoot?: string;
  /** Real `.mitii` store root; paths that resolve there stay in-workspace. */
  hostProjectStoreRoot?: string;
}): CommandRiskAssessment {
  const segment: ScriptSegment = {
    tokens: [...input.argv],
    redirectTargets: [],
    pipedFromPrevious: false,
  };
  return classifySegment(
    segment,
    input.workspaceRoot,
    0,
    input.hostProjectStoreRoot,
  );
}

function argumentLeavesWorkspaceOutsideStore(
  token: string,
  workspaceRoot: string | undefined,
  hostProjectStoreRoot: string | undefined,
): boolean {
  if (!argumentLeavesWorkspace(token, workspaceRoot)) return false;
  if (!workspaceRoot || !hostProjectStoreRoot) return true;
  const resolved = resolveCommandPathOperand(token, workspaceRoot);
  if (!resolved) return true;
  const store = path.posix.normalize(hostProjectStoreRoot.replace(/\\/g, "/"));
  const relative = path.posix.relative(store, resolved.replace(/\\/g, "/"));
  return !(
    relative === "" ||
    (!relative.startsWith("..") && !path.posix.isAbsolute(relative))
  );
}
