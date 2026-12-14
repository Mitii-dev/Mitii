import {
  extractImportPaths,
  type DiscoveryObservation,
} from "../../../modules/planning";
import type { GrantSurface } from "../../tools/CheckToolAgainstGrant";
import type { RuntimeToolExecutorPort } from "../../ports/RuntimeToolExecutorPort";
import { recordDiscoveryRead } from "./recordDiscoveryRead";
import { continueTruncatedDiscoveryRead } from "./continueTruncatedDiscoveryRead";

/**
 * Read unread import targets and finish truncated discovery reads.
 */
export async function followDiscoveryImports(params: {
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
  const observation = params.observation;

  for (const file of [...(observation.filesRead ?? [])]) {
    if (!file.truncated || !file.nextStartLine) continue;
    if (toolCalls >= params.maxToolCalls || fileReads >= params.maxFileReads) break;
    await continueTruncatedDiscoveryRead({
      observation,
      path: file.path,
      nextStartLine: file.nextStartLine,
      tools: params.tools,
      grant: params.grant,
      invocationId: `discovery_continue_${toolCalls + 1}`,
      reason: "discovery_continue_read",
    });
    toolCalls += 1;
    fileReads += 1;
  }

  const known = new Set((observation.filesRead ?? []).map((file) => file.path));
  const targets: string[] = [];
  for (const file of observation.filesRead ?? []) {
    if (!file.excerpt) continue;
    for (const imported of extractImportPaths(file.path, file.excerpt)) {
      if (known.has(imported) || targets.includes(imported)) continue;
      targets.push(imported);
      if (targets.length >= 8) break;
    }
    if (targets.length >= 8) break;
  }

  for (const path of targets) {
    if (toolCalls >= params.maxToolCalls || fileReads >= params.maxFileReads) break;
    const candidates = [path, `${path}.js`, `${path}.ts`, `${path}.mjs`];
    for (const candidate of candidates) {
      if (known.has(candidate)) break;
      const result = await params.tools.execute({
        toolId: "read_file",
        args: { path: candidate },
        grant: params.grant,
        invocationId: `discovery_import_${toolCalls + 1}`,
      });
      toolCalls += 1;
      fileReads += 1;
      if (!result.ok) continue;
      recordDiscoveryRead(
        observation,
        result.output,
        candidate,
        "discovery_import_follow",
      );
      known.add(candidate);
      break;
    }
  }

  return { toolCalls, fileReads };
}
