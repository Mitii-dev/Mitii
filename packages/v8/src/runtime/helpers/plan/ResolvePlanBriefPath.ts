/** Workspace-relative plan file the agent can open during execute. */
export function resolvePlanBriefPath(path?: string): string {
  const trimmed = path?.trim().replace(/\\/g, "/");
  if (
    trimmed &&
    !trimmed.startsWith("/") &&
    !/^[a-zA-Z]:\//.test(trimmed) &&
    !trimmed.split("/").includes("..")
  ) {
    return trimmed;
  }
  return ".mitii/plans";
}
