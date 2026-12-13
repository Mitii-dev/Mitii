/**
 * Memory module → RuntimeMemoryRetrievalPort.
 */

import {
  MEMORY_SCHEMA_VERSION,
  type MemoryPipeline,
  type MemoryScope,
} from "../../../modules/memory";
import { hashFocusFiles } from "../../helpers/memory/HashFocusFiles";
import { recallTurnMemory } from "../../helpers/memory/RecallTurnMemory";
import type { RuntimeMemoryRetrievalPort } from "../../ports/RuntimeEnrichRetrievalPorts";
import {
  commitOperatingMap,
  type OperatingMapLocators,
} from "../../helpers/memory/CommitOperatingMap";

export interface CreateMemoryPipelineRetrievalOptions {
  pipeline: MemoryPipeline;
  scope: MemoryScope;
  locators?: Partial<OperatingMapLocators>;
  workspaceRoot?: string;
}

export function createMemoryPipelineRetrieval(
  options: CreateMemoryPipelineRetrievalOptions,
): RuntimeMemoryRetrievalPort {
  let mapReady: Promise<void> | undefined;
  return {
    async retrieve(input) {
      mapReady ??= commitOperatingMap({
        pipeline: options.pipeline,
        scope: options.scope,
        locators: options.locators,
      }).then(() => undefined);
      await mapReady;
      const max = input.maxItems ?? 24;
      const fileHashes =
        input.fileHashes ??
        (await hashFocusFiles(options.workspaceRoot, input.focusPaths ?? []));
      const result = await options.pipeline.retrieve({
        schemaVersion: MEMORY_SCHEMA_VERSION,
        query: input.query.trim() || "memory",
        scope: options.scope,
        maxFacts: max,
        fileTargets: [...(input.focusPaths ?? [])],
        ...(input.indexOnly
          ? { route: "index" }
          : input.route
            ? { route: input.route }
            : {}),
        ...(fileHashes ? { fileHashes } : {}),
      });

      const facts = recallTurnMemory(
        result.instructions.slice(0, max),
        input.query,
      );

      return {
        facts,
        reasonCodes: [
          "memory_pipeline_retrieved",
          ...result.reasonCodes.map(String),
        ],
      };
    },
  };
}
