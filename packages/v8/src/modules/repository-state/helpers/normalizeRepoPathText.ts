/**
 * Lenient normalization for repo-relative path text that arrives from models,
 * users, tool output, and plans. Never throws and never touches the file
 * system; use `PathNormalizer` when containment must be enforced.
 */
export interface NormalizeRepoPathTextOptions {
  /** Drop leading `@` mentions (editor-style `@src/foo.ts`). Default false. */
  readonly stripAtPrefix?: boolean;
  /** Value returned when the normalized path is empty. Default `""`. */
  readonly emptyFallback?: string;
  /**
   * Drop a trailing in-file locator: `#section`, `:12`, `:12:3`, or `:12-20`.
   * Default false.
   */
  readonly stripLocator?: boolean;
}

const SECTION_LOCATOR = /#[^/\\]*$/;
const LINE_LOCATOR = /:\d+(?::\d+|-\d+)?$/;

export function normalizeRepoPathText(
  value: string,
  options: NormalizeRepoPathTextOptions = {},
): string {
  let text = value.trim();
  if (options.stripAtPrefix === true) {
    text = text.replace(/^@+/, "");
  }
  if (options.stripLocator === true) {
    text = text.replace(SECTION_LOCATOR, "").replace(LINE_LOCATOR, "");
  }
  const normalized = text
    .replace(/\\/g, "/")
    .replace(/\/+/g, "/")
    .replace(/^\.\//, "")
    .replace(/\/+$/, "");
  return normalized || (options.emptyFallback ?? "");
}
