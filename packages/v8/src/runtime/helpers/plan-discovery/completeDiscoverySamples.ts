import type { DiscoveryObservation } from "../../../modules/planning";
import type { GrantSurface } from "../../tools/CheckToolAgainstGrant";
import type { RuntimeToolExecutorPort } from "../../ports/RuntimeToolExecutorPort";
import { recordDiscoveryRead } from "./recordDiscoveryRead";

const DATA_FILE = /\.(?:ya?ml|json|toml)$/i;
const TEST_FILE = /(?:^|\/)(?:tests?|__tests__)\/|\.(?:test|spec)\.[cm]?[jt]sx?$/i;

/**
 * Read listed data files and discovered tests that the model loop left unread.
 */
export async function completeDiscoverySamples(params: {
  observation: DiscoveryObservation;
  tools: RuntimeToolExecutorPort;
  grant: GrantSurface;
  toolCalls: number;
  fileReads: number;
  maxToolCalls: number;
  maxFileReads: number;
}): Promise<{ toolCalls: number; fileReads: number }> {
  let toolCalls = params.toolCalls;
  let fileReads = params.fileReads;
  const known = new Set(
    (params.observation.filesRead ?? []).map((file) => file.path),
  );
  const candidates: string[] = [];
  const add = (path: string) => {
    const normalized = path.replace(/\\/g, "/").replace(/^\.\//, "");
    if (!normalized || known.has(normalized) || candidates.includes(normalized)) {
      return;
    }
    if (!DATA_FILE.test(normalized) && !TEST_FILE.test(normalized)) return;
    if (/(?:^|\/)package\.json$/i.test(normalized)) return;
    candidates.push(normalized);
  };

  for (const listing of params.observation.listings ?? []) {
    const dir = listing.path.replace(/\\/g, "/").replace(/\/+$/, "");
    for (const entry of listing.entries) {
      add(dir ? `${dir}/${entry}` : entry);
    }
  }
  for (const hit of params.observation.searchHits ?? []) add(hit.path);

  const ordered = [
    ...candidates.filter((path) => DATA_FILE.test(path)),
    ...candidates.filter((path) => !DATA_FILE.test(path)),
  ];
  for (const path of ordered.slice(0, 16)) {
    if (toolCalls >= params.maxToolCalls || fileReads >= params.maxFileReads) {
      break;
    }
    const result = await params.tools.execute({
      toolId: "read_file",
      args: { path },
      grant: params.grant,
      invocationId: `discovery_sample_${toolCalls + 1}`,
    });
    toolCalls += 1;
    fileReads += 1;
    if (!result.ok) continue;
    recordDiscoveryRead(
      params.observation,
      result.output,
      path,
      "discovery_sample_read",
    );
    known.add(path);
  }

  return { toolCalls, fileReads };
}
