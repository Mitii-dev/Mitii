/** New asks keep only focus named by the current request and host pins. */
export function isolateNewAsk(params: {
  turnKind?: string;
  message: string;
  pinnedPaths?: readonly string[];
  focusedFile?: string;
  dirtyPaths?: readonly string[];
}): { dropDirtyPaths: boolean; focusHints: string[] } {
  const isNew =
    !params.turnKind ||
    params.turnKind === "new" ||
    params.turnKind === "steer";
  const focusHints = [
    ...(params.pinnedPaths ?? []),
    ...(params.focusedFile ? [params.focusedFile] : []),
  ];
  void params.dirtyPaths;
  if (!isNew) {
    return { dropDirtyPaths: false, focusHints };
  }
  return { dropDirtyPaths: true, focusHints };
}

function normalizePath(path: string): string {
  return path.replace(/\\/g, "/").replace(/\/+$/, "").trim().toLowerCase();
}

function messageNamesPath(message: string, path: string): boolean {
  const text = message.toLowerCase();
  const normalized = normalizePath(path);
  if (!normalized) return false;
  if (text.includes(normalized)) return true;
  const base = normalized.split("/").pop() ?? "";
  return base.length > 2 && text.includes(base);
}

/** Drop leftover campaign paths unless the current ask names them. */
export function dropLeftoverCampaignFocus(input: {
  drop: boolean;
  message: string;
  leftoverPaths: readonly string[];
  paths: readonly string[];
  keepPaths?: readonly string[];
}): string[] {
  if (!input.drop || input.leftoverPaths.length === 0) {
    return [...input.paths];
  }
  const leftover = new Set(input.leftoverPaths.map(normalizePath).filter(Boolean));
  const keep = new Set((input.keepPaths ?? []).map(normalizePath).filter(Boolean));
  return input.paths.filter((path) => {
    const normalized = normalizePath(path);
    if (keep.has(normalized) || messageNamesPath(input.message, path)) {
      return true;
    }
    return ![...leftover].some(
      (item) =>
        item === normalized ||
        normalized.endsWith(`/${item}`) ||
        item.endsWith(`/${normalized}`),
    );
  });
}
