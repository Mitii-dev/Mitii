import { describe, expect, it } from "vitest";

import { NodeProcessAdapter } from "../adapters/NodeProcessAdapter";

const adapter = new NodeProcessAdapter();
const base = { cwd: process.cwd(), maxOutputBytes: 10_000 };

describe("NodeProcessAdapter", () => {
  it("returns output and exit code for a normal command", async () => {
    const result = await adapter.execFile({
      ...base,
      argv: ["node", "-e", "console.log('hi')"],
      timeoutMs: 10_000,
    });
    expect(result).toMatchObject({ exitCode: 0, stdout: "hi\n", timedOut: false });
  });

  it("ends on timeout even when a descendant keeps the pipes open", async () => {
    const started = Date.now();
    const result = await adapter.execFile({
      ...base,
      // The parent shell waits on a background sleeper that inherits stdio.
      argv: ["sh", "-c", "sleep 30 & wait"],
      timeoutMs: 300,
    });
    expect(result.timedOut).toBe(true);
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it("ends on abort and reports cancellation", async () => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 200);
    const started = Date.now();
    const result = await adapter.execFile({
      ...base,
      argv: ["sh", "-c", "sleep 30 & wait"],
      timeoutMs: 20_000,
      signal: controller.signal,
    });
    expect(result.cancelled).toBe(true);
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it("reports a missing program without throwing", async () => {
    const result = await adapter.execFile({
      ...base,
      argv: ["definitely-not-a-program-xyz"],
      timeoutMs: 5_000,
    });
    expect(result.exitCode).toBeNull();
    expect(result.stderr.length).toBeGreaterThan(0);
  });

  it("streams output while the command is still running", async () => {
    const seen: Array<{ at: number; text: string }> = [];
    const started = Date.now();
    const result = await adapter.execFile({
      ...base,
      argv: [
        "node",
        "-e",
        "console.log('first'); setTimeout(() => console.log('second'), 400);",
      ],
      timeoutMs: 10_000,
      onOutput: (chunk) => seen.push({ at: Date.now() - started, text: chunk.text }),
    });
    expect(seen.map((s) => s.text).join("")).toBe("first\nsecond\n");
    expect(result.exitCode).toBe(0);
    // The first line is seen well before the command finishes.
    expect(seen[0]!.at).toBeLessThan(350);
  });

  it("is not affected by an observer that throws", async () => {
    const result = await adapter.execFile({
      ...base,
      argv: ["node", "-e", "console.log('ok')"],
      timeoutMs: 10_000,
      onOutput: () => {
        throw new Error("observer failed");
      },
    });
    expect(result).toMatchObject({ exitCode: 0, stdout: "ok\n" });
  });

  it("closes stdin so a readline question ends instead of waiting for the timeout", async () => {
    const started = Date.now();
    const result = await adapter.execFile({
      ...base,
      argv: [
        "node",
        "-e",
        "const rl=require('node:readline').createInterface({input:process.stdin,output:process.stdout});" +
          "rl.question('Name: ',(a)=>{console.log('got',a);rl.close();});" +
          "rl.on('close',()=>process.exit(0));",
      ],
      timeoutMs: 30_000,
    });
    expect(result.timedOut).toBe(false);
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it("stops a command left waiting at a y/N prompt and reports awaitingInput", async () => {
    const started = Date.now();
    const result = await adapter.execFile({
      ...base,
      // Keeps running after the question, like a CLI reading a raw TTY.
      argv: [
        "node",
        "-e",
        "process.stdout.write('Continue? (y/N) '); setInterval(() => {}, 1000);",
      ],
      timeoutMs: 30_000,
      promptIdleMs: 300,
    });
    expect(result.awaitingInput).toBe(true);
    expect(result.timedOut).toBe(false);
    expect(result.promptTail).toContain("Continue? (y/N)");
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it("does not treat a quiet command without a prompt as waiting for input", async () => {
    const result = await adapter.execFile({
      ...base,
      argv: ["node", "-e", "console.log('working'); setTimeout(() => {}, 600);"],
      timeoutMs: 10_000,
      promptIdleMs: 100,
    });
    expect(result.awaitingInput).toBeUndefined();
    expect(result.exitCode).toBe(0);
  });

  it("delivers stdin answers and then closes stdin", async () => {
    const result = await adapter.execFile({
      ...base,
      argv: [
        "node",
        "-e",
        "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log('answer='+d.trim()));",
      ],
      timeoutMs: 10_000,
      stdin: "yes\n",
    });
    expect(result).toMatchObject({ exitCode: 0, stdout: "answer=yes\n" });
  });

  it("runs commands with a non-interactive environment", async () => {
    const result = await adapter.execFile({
      ...base,
      argv: ["node", "-e", "console.log(process.env.CI, process.env.GIT_TERMINAL_PROMPT)"],
      env: { PATH: process.env.PATH ?? "", npm_config_recursive: "true" },
      timeoutMs: 10_000,
    });
    expect(result.stdout).toBe("1 0\n");
  });

  it("does not start a command whose signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const result = await adapter.execFile({
      ...base,
      argv: ["sh", "-c", "sleep 30 & wait"],
      timeoutMs: 20_000,
      signal: controller.signal,
    });
    expect(result.cancelled).toBe(true);
  });
});
