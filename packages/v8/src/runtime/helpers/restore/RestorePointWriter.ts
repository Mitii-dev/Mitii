import type { AgentEngineRunCheckpointStorePort } from "../../adapters/checkpoint/RunCheckpoint";
import type { AgentEngineToolRuntimePort } from "../../contracts/host/ports/AgentEnginePorts";
import type { WriteRestorePointDeps } from "./WriteRestorePoint";

export type RestorePointWriter = WriteRestorePointDeps & {
  checkpointStore?: AgentEngineRunCheckpointStorePort;
  tools?: Pick<
    AgentEngineToolRuntimePort,
    "getMutationCheckpoint" | "restoreMutationSnapshot"
  >;
};
