import type {
  WorkspaceFileEntry,
  WorkspaceSnapshot,
} from "../../../repository-state/index";

/** Highlight markers and ellipsis that lexical snippets add around chunk text. */
const PREVIEW_DECORATIONS = /\[\[|\]\]/g;
const PREVIEW_ELLIPSIS = "…";
const MINIMUM_FRAGMENT_LENGTH = 3;

function normalizeForComparison(text: string): string {
  return text
    .replace(PREVIEW_DECORATIONS, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function resolveSnapshotFile(
  snapshot: WorkspaceSnapshot,
  relativePath: string,
  rootId: string | undefined,
): WorkspaceFileEntry | undefined {
  const matches = snapshot.entries.filter(
    (entry): entry is WorkspaceFileEntry =>
      entry.kind === "file" &&
      entry.relativePath === relativePath &&
      (!rootId || entry.rootId === rootId),
  );
  return matches.length === 1 ? matches[0] : undefined;
}

/**
 * True when every fragment of an indexed preview still appears in the live
 * lines it was indexed from. Lexical snippets are contiguous chunk text plus
 * highlight markers and edge ellipses, so a mismatch means the file changed
 * after indexing.
 */
export function previewMatchesLiveContent(
  preview: string,
  liveContent: string,
  startLine?: number,
  endLine?: number,
): boolean {
  const lines = liveContent.split(/\r?\n/);
  const from = startLine !== undefined ? Math.max(0, startLine - 1) : 0;
  const to = endLine !== undefined ? Math.min(lines.length, endLine) : lines.length;
  if (from >= lines.length || to <= from) return false;
  const live = normalizeForComparison(lines.slice(from, to).join("\n"));

  const fragments = preview
    .split(PREVIEW_ELLIPSIS)
    .map(normalizeForComparison)
    .filter((fragment) => fragment.length >= MINIMUM_FRAGMENT_LENGTH);
  if (fragments.length === 0) return true;
  return fragments.every((fragment) => live.includes(fragment));
}
