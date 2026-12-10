import type { DiscoveryObservation } from "../../../modules/planning";
import type { GrantSurface } from "../../tools/CheckToolAgainstGrant";
import type { RuntimeToolExecutorPort } from "../../ports/RuntimeToolExecutorPort";
import {
  captureDiscoveryExcerpt,
  mergeDiscoveryFileRead,
} from "./captureDiscoveryExcerpt";

/**
 * Read the next window of a truncated file and merge it into the excerpt.
 */
export async function continueTruncatedDiscoveryRead(params: {
  observation: DiscoveryObservation;
  path: string;
  nextStartLine: number;
  tools: RuntimeToolExecutorPort;
  grant: GrantSurface;
  invocationId: string;
  reason: string;
}): Promise<boolean> {
  const result = await params.tools.execute({
    toolId: "read_file",
    args: { path: params.path, startLine: params.nextStartLine },
    grant: params.grant,
    invocationId: params.invocationId,
  });
  if (!result.ok) return false;
  const outputText =
    typeof result.output === "string"
      ? result.output
      : JSON.stringify(result.output);
  const captured = captureDiscoveryExcerpt(outputText, params.path);
  params.observation.filesRead = mergeDiscoveryFileRead(
    params.observation.filesRead ?? [],
    { ...captured, path: params.path },
    params.reason,
  );
  if (captured.truncated && captured.nextStartLine) {
    const current = (params.observation.filesRead ?? []).find(
      (file) => file.path === params.path,
    );
    if (current && (current.excerpt?.length ?? 0) < 4_000) {
      return continueTruncatedDiscoveryRead({
        ...params,
        nextStartLine: captured.nextStartLine,
        invocationId: `${params.invocationId}_next`,
      });
    }
  }
  return true;
}
