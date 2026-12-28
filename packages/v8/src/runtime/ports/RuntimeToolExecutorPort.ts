import type { GrantSurface } from "../tools/CheckToolAgainstGrant";

/** Thin tool execute boundary — grant checked before call. */
export interface RuntimeToolExecuteInput {
  toolId: string;
  args: unknown;
  grant: GrantSurface;
  invocationId: string;
  /** Cancels the call (kills a running command). */
  signal?: AbortSignal;
  /** Live process output while a command runs. Observational only. */
  onOutput?: (chunk: { stream: "stdout" | "stderr"; text: string }) => void;
  /** Model-facing content budget for this call; read tools window their result to it. */
  maxContentChars?: number;
}

export interface RuntimeToolExecuteResult {
  ok: boolean;
  output?: unknown;
  reasonCode?: string;
  /** Human-readable rejection detail (e.g. schema issues) for the model. */
  warnings?: string[];
}

export interface RuntimeToolExecutorPort {
  execute(input: RuntimeToolExecuteInput): Promise<RuntimeToolExecuteResult>;
}
