/** A piece of live output from a running process. */
export interface ProcessOutputChunk {
  stream: "stdout" | "stderr";
  text: string;
}

export interface ProcessExecRequest {
  argv: readonly string[];
  cwd: string;
  env?: Readonly<Record<string, string>>;
  timeoutMs: number;
  maxOutputBytes: number;
  signal?: AbortSignal;
  /**
   * Receives output as it is produced, before the process ends. Purely
   * observational: it never changes the result and must not throw.
   */
  onOutput?: (chunk: ProcessOutputChunk) => void;
  /**
   * Text written to the command's stdin, which is then closed. When absent,
   * stdin is closed immediately so interactive prompts read end-of-input.
   */
  stdin?: string;
  /**
   * Quiet time after a prompt-looking output line before the command is
   * stopped as waiting for input. 0 disables detection; default applies when absent.
   */
  promptIdleMs?: number;
}

export interface ProcessExecResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  cancelled: boolean;
  truncated: boolean;
  /** Stopped because the output ended in a prompt and then went quiet. */
  awaitingInput?: boolean;
  /** Last output before the stop, showing what the command was asking. */
  promptTail?: string;
}

/**
 * Argv-only process execution. MUST NOT invoke a shell.
 */
export interface ProcessPort {
  execFile(request: ProcessExecRequest): Promise<ProcessExecResult>;
}
