import { MEMORY_LANES } from "../constants";

export type MemoryLane = (typeof MEMORY_LANES)[number];

export const MEMORY_LANE_BUDGET = {
  mapFacts: 5,
  workflowFacts: 4,
  evidenceFacts: 5,
} as const;
