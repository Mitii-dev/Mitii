/**
 * Splits plan step paths into files the agent can edit and workspace output
 * (ignored / generated). Output paths stay scope on the plan but never become
 * settlement writes.
 */
export interface PlanningWriteTargetPartition {
  /** Paths an agent mutates directly. */
  writable: string[];
  /** Paths the workspace marks as ignored or generated. */
  generated: string[];
}

export interface PlanningWriteTargetPort {
  partitionWritable(
    paths: readonly string[],
  ): Promise<PlanningWriteTargetPartition>;
}
