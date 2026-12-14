/** Verb and glyph for each tool the activity timeline knows how to phrase. */

export type ActivityGlyph =
  | 'terminal'
  | 'file'
  | 'edit'
  | 'search'
  | 'folder'
  | 'git'
  | 'web'
  | 'tool';

export interface ToolVerb {
  verb: string;
  glyph: ActivityGlyph;
}

/** Tools whose call is a program invocation shown as a terminal line. */
export const COMMAND_TOOLS: ReadonlySet<string> = new Set([
  'run_command',
  'run_readonly_command',
  'run_mutating_command',
]);

const VERBS: Readonly<Record<string, ToolVerb>> = {
  read_file: { verb: 'Read', glyph: 'file' },
  read_many_files: { verb: 'Read', glyph: 'file' },
  read_chunks: { verb: 'Read', glyph: 'file' },
  read_diagnostics: { verb: 'Checked diagnostics', glyph: 'file' },
  read_package_scripts: { verb: 'Read scripts', glyph: 'file' },
  apply_patch: { verb: 'Edited', glyph: 'edit' },
  write_batch: { verb: 'Wrote', glyph: 'edit' },
  move_file: { verb: 'Moved', glyph: 'edit' },
  delete_file: { verb: 'Deleted', glyph: 'edit' },
  delete_directory: { verb: 'Deleted', glyph: 'folder' },
  list_directory: { verb: 'Listed', glyph: 'folder' },
  glob_files: { verb: 'Found files', glyph: 'search' },
  search_files: { verb: 'Searched', glyph: 'search' },
  read_git_status: { verb: 'Git status', glyph: 'git' },
  read_git_log: { verb: 'Git log', glyph: 'git' },
  read_git_show: { verb: 'Git show', glyph: 'git' },
  read_git_branches: { verb: 'Git branches', glyph: 'git' },
  git_diff: { verb: 'Git diff', glyph: 'git' },
  git_write: { verb: 'Git', glyph: 'git' },
  web_search: { verb: 'Searched the web', glyph: 'web' },
  fetch_url: { verb: 'Fetched', glyph: 'web' },
  fetch_docs: { verb: 'Fetched docs', glyph: 'web' },
};

function humanize(toolName: string): string {
  const words = toolName.replace(/[_-]+/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : 'Tool';
}

export function verbFor(toolName: string): ToolVerb {
  return VERBS[toolName] ?? { verb: humanize(toolName), glyph: 'tool' };
}
