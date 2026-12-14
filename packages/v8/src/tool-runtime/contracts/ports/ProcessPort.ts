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
}

export interface ProcessExecResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  cancelled: boolean;
  truncated: boolean;
}

/**
 * Argv-only process execution. MUST NOT invoke a shell.
 */
export interface ProcessPort {
  execFile(request: ProcessExecRequest): Promise<ProcessExecResult>;
}
