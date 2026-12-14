import { spawn } from "node:child_process";

import { StringDecoder } from "node:string_decoder";

import {
  KILL_SETTLE_GRACE_MS,
  killProcessTree,
  treeSpawnOptions,
} from "./processTree";
import type { ProcessExecRequest, ProcessExecResult, ProcessPort } from "../contracts";

/** Decode chunks per stream (multi-byte characters can span chunks). */
function createLiveOutput(
  onOutput: ProcessExecRequest["onOutput"],
): (stream: "stdout" | "stderr", chunk: Buffer) => void {
  if (!onOutput) return () => undefined;
  const decoders = {
    stdout: new StringDecoder("utf8"),
    stderr: new StringDecoder("utf8"),
  };
  return (stream, chunk) => {
    const text = decoders[stream].write(chunk);
    if (text.length === 0) return;
    try {
      onOutput({ stream, text });
    } catch {
      // Observers must never affect the command.
    }
  };
}

/**
 * Argv-only process execution. Never passes a shell command string.
 */
export class NodeProcessAdapter implements ProcessPort {
  public execFile(request: ProcessExecRequest): Promise<ProcessExecResult> {
    const [command, ...args] = request.argv;
    if (!command) {
      return Promise.resolve({
        exitCode: null,
        stdout: "",
        stderr: "Empty argv",
        timedOut: false,
        cancelled: false,
        truncated: false,
      });
    }

    return new Promise((resolve) => {
      let timedOut = false;
      let cancelled = false;
      let truncated = false;
      let stdout = "";
      let stderr = "";
      let stdoutBytes = 0;
      let stderrBytes = 0;

      const child = spawn(command, args, {
        cwd: request.cwd,
        env: request.env as NodeJS.ProcessEnv,
        shell: false,
        windowsHide: true,
        ...treeSpawnOptions(),
      });

      let settled = false;
      const settle = (exitCode: number | null, errorText?: string): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        request.signal?.removeEventListener("abort", onAbort);
        resolve({
          exitCode,
          stdout,
          stderr: errorText ? stderr || errorText : stderr,
          timedOut,
          cancelled,
          truncated,
        });
      };
      // The tree is dead after a kill; do not wait forever for stdio that a
      // surviving descendant might still hold open.
      const killTree = (): void => {
        killProcessTree(child);
        setTimeout(() => {
          child.stdout?.destroy();
          child.stderr?.destroy();
          settle(null);
        }, KILL_SETTLE_GRACE_MS).unref();
      };

      const timer = setTimeout(() => {
        timedOut = true;
        killTree();
      }, request.timeoutMs);

      const onAbort = (): void => {
        cancelled = true;
        killTree();
      };
      if (request.signal?.aborted) {
        onAbort();
      } else {
        request.signal?.addEventListener("abort", onAbort, { once: true });
      }

      const append = (
        chunk: Buffer,
        current: string,
        bytes: number,
      ): { text: string; bytes: number } => {
        if (bytes >= request.maxOutputBytes) {
          truncated = true;
          return { text: current, bytes };
        }
        const remaining = request.maxOutputBytes - bytes;
        if (chunk.byteLength > remaining) {
          truncated = true;
          return {
            text: current + chunk.subarray(0, remaining).toString("utf8"),
            bytes: request.maxOutputBytes,
          };
        }
        return {
          text: current + chunk.toString("utf8"),
          bytes: bytes + chunk.byteLength,
        };
      };

      const liveOutput = createLiveOutput(request.onOutput);
      child.stdout?.on("data", (chunk: Buffer) => {
        liveOutput("stdout", chunk);
        const next = append(chunk, stdout, stdoutBytes);
        stdout = next.text;
        stdoutBytes = next.bytes;
      });
      child.stderr?.on("data", (chunk: Buffer) => {
        liveOutput("stderr", chunk);
        const next = append(chunk, stderr, stderrBytes);
        stderr = next.text;
        stderrBytes = next.bytes;
      });

      child.on("error", (error) => settle(null, error.message));

      child.on("close", (code) => settle(code));
    });
  }
}
