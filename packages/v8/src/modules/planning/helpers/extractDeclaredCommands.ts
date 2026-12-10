/**
 * Collect command tokens and long flags declared by source excerpts.
 */
export function extractDeclaredCommands(excerpt: string): {
  commands: string[];
  flags: string[];
} {
  const commands = new Set<string>();
  const flags = new Set<string>();
  const caseLabel = /\bcase\s+["'`]([A-Za-z0-9:_-]+)["'`]\s*:/g;
  for (const match of excerpt.matchAll(caseLabel)) {
    if (match[1]) commands.add(match[1]);
  }
  const flag = /--[A-Za-z][\w-]*/g;
  for (const match of excerpt.matchAll(flag)) {
    flags.add(match[0]);
    if (flags.size >= 24) break;
  }
  return {
    commands: [...commands].slice(0, 24),
    flags: [...flags].slice(0, 24),
  };
}
