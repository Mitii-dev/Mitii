import type { DiscoveryBrief } from "../contracts";
import { extractPackageScripts } from "./extractPackageScripts";
import { cleanVerificationCommands } from "./cleanVerificationCommands";
import {
  resolveObservedPackageManager,
  scriptInvocationForManager,
} from "./resolveObservedPackageManager";

/**
 * Prefer commands the repository already declares.
 */
export function preferDeclaredVerificationCommands(
  commands: readonly string[],
  brief: DiscoveryBrief | undefined,
): string[] {
  const scripts = (brief?.filesRead ?? []).flatMap((file) =>
    file.excerpt ? extractPackageScripts(file.path, file.excerpt) : [],
  );
  const cleaned = cleanVerificationCommands(commands);
  if (scripts.length === 0) return cleaned;

  const manager = resolveObservedPackageManager(brief);
  const declared = scripts.map((script) =>
    scriptInvocationForManager(manager, script.manifestPath, script.name),
  );
  const rewritten = cleaned.map((command) =>
    rewriteDirTest(command, scripts, declared),
  );
  const withCwd = rewritten.map((command) =>
    pinWorkingDirectory(command, scripts, manager),
  );
  const merged = [...withCwd];
  for (const command of declared) {
    if (merged.length >= 12) break;
    if (merged.some((item) => item.includes(command))) continue;
    if (/\b(?:bench|preflight|case:new|cases:open)\b/.test(command)) continue;
    if (/\btest\b/.test(command) && !merged.some((item) => /\btest\b/.test(item))) {
      merged.push(command);
    }
  }
  return [...new Set(merged.map((item) => item.trim()).filter(Boolean))].slice(0, 12);
}

function rewriteDirTest(
  command: string,
  scripts: ReadonlyArray<{ manifestPath: string; name: string }>,
  declared: readonly string[],
): string {
  const match =
    command.match(/^pnpm --dir (\S+) test\b/) ??
    command.match(/^npm --prefix (\S+) (?:run )?test\b/) ??
    command.match(/^yarn --cwd (\S+) test\b/);
  if (!match) return command;
  const dir = match[1] ?? "";
  const index = scripts.findIndex(
    (script) =>
      script.name === "test" &&
      script.manifestPath.replace(/\\/g, "/").startsWith(dir),
  );
  return index >= 0 ? declared[index] ?? command : command;
}

function pinWorkingDirectory(
  command: string,
  scripts: ReadonlyArray<{ manifestPath: string; name: string; command: string }>,
  manager: ReturnType<typeof resolveObservedPackageManager>,
): string {
  if (!/^node --test\b/.test(command)) return command;
  const match = scripts.find((script) =>
    script.command.includes("node --test"),
  );
  if (!match) return command;
  return scriptInvocationForManager(manager, match.manifestPath, match.name);
}
