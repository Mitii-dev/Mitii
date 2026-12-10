import type { DiscoveryBrief } from "../contracts";
import { extractPackageScripts } from "./extractPackageScripts";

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
  if (scripts.length === 0) return [...commands];

  const declared = scripts.map((script) => scriptInvocation(script.manifestPath, script.name));
  const rewritten = commands.map((command) => rewriteDirTest(command, scripts, declared));
  const merged = [...rewritten];
  for (const command of declared) {
    if (merged.length >= 12) break;
    if (!merged.some((item) => item.includes(command))) {
      // Keep declared scripts available without replacing a more specific command.
      if (/\btest\b/.test(command) && !merged.some((item) => /\btest\b/.test(item))) {
        merged.push(command);
      }
    }
  }
  return [...new Set(merged.map((item) => item.trim()).filter(Boolean))].slice(0, 12);
}

function scriptInvocation(manifestPath: string, name: string): string {
  const dir = manifestPath.replace(/\\/g, "/").replace(/\/package\.json$/i, "");
  if (!dir || dir === "package.json") return `pnpm ${name}`;
  return `pnpm --dir ${dir} ${name}`;
}

function rewriteDirTest(
  command: string,
  scripts: ReadonlyArray<{ manifestPath: string; name: string }>,
  declared: readonly string[],
): string {
  const match = command.match(/^pnpm --dir (\S+) test\b/);
  if (!match) return command;
  const dir = match[1] ?? "";
  const index = scripts.findIndex(
    (script) =>
      script.name === "test" &&
      script.manifestPath.replace(/\\/g, "/").startsWith(dir),
  );
  return index >= 0 ? declared[index] ?? command : command;
}
