import { describe, expect, it } from "vitest";

import {
  InMemoryManifestReader,
  VerificationPipeline,
} from "../../../modules/verification";
import { baseVerificationInput } from "../../../modules/verification/tests/fixtures/grants";
import {
  createTools,
  toolResult,
} from "../../../modules/verification/tests/fixtures/pipelineTools";
import { createAgentRunHandleFromRuntimeResult } from "../../adapters/bridge/AgentRunHandleFromRuntimeResult";
import { createPipelineVerificationRunner } from "../../adapters/verification/CreatePipelineVerificationRunner";
import { runEventSchema } from "../../contracts/host";
import { verificationRequestSchema } from "../../contracts/verify/VerificationRequest";
import { interpretRunnerOutcome } from "../../helpers/verify/InterpretRunnerOutcome";

function pipelineWithTypecheck(exitCode: number): VerificationPipeline {
  const manifests = new InMemoryManifestReader({
    "package.json": JSON.stringify({ packageManager: "pnpm@10.13.1" }),
    "app/package.json": JSON.stringify({ scripts: { build: "pnpm exec tsc" } }),
  });
  const tools = createTools((input) => {
    if (input.toolName === "run_readonly_command") {
      return toolResult({
        callId: input.callId,
        toolName: input.toolName,
        status: "succeeded",
        output: {
          argv: (input.arguments as { argv: string[] }).argv,
          exitCode,
          stdout: exitCode === 0 ? "ok" : "x".repeat(900),
          stderr: "",
          truncated: false,
        },
      });
    }
    return toolResult({
      callId: input.callId,
      toolName: input.toolName,
      status: "succeeded",
      output:
        input.toolName === "read_diagnostics"
          ? { diagnostics: [] }
          : {
              staged: [],
              unstaged: ["app/src/main.ts"],
              untracked: [],
              diff: "diff --git a/app/src/main.ts",
              truncated: false,
            },
    });
  });
  return new VerificationPipeline({ tools, manifests });
}

async function verificationEventFor(exitCode: number) {
  const runner = createPipelineVerificationRunner({
    pipeline: pipelineWithTypecheck(exitCode),
    buildInput: () =>
      baseVerificationInput({
        changedFiles: ["app/src/main.ts"],
        projects: [
          {
            projectId: "workspace-root",
            rootPath: ".",
            primaryLanguageId: "typescript",
            manifestPaths: [],
          },
        ],
        verification: {
          required: true,
          minimumEvidence: ["diagnostics", "typecheck", "diff_review"],
          allowUnavailable: false,
        },
      }),
  });
  const request = verificationRequestSchema.parse({
    schemaVersion: 1,
    runId: "checks-run",
    required: true,
    checks: ["diagnostics", "typecheck", "diff_review"],
  });
  const raw = await runner.run(request);
  const { outcome } = interpretRunnerOutcome({
    request,
    policyCodes: [],
    raw,
    newRegressions: [],
    baselineLeftovers: [],
  });
  const handle = createAgentRunHandleFromRuntimeResult({
    schemaVersion: 1,
    runId: "checks-run",
    status: "completed",
    route: "agent_execute",
    answer: "done",
    verify: {
      ranVerify: true,
      invalidated: false,
      finished: true,
      runnerStatus: outcome.status,
      reasonCodes: outcome.reasonCodes.slice(0, 12),
      checksRun: outcome.checksRun,
      ...(outcome.checks ? { checks: outcome.checks } : {}),
    },
    reasonCodes: ["runtime_start_completed"],
  });
  for await (const event of handle.events) {
    expect(() => runEventSchema.parse(event)).not.toThrow();
    if (event.type === "verification_completed") return { event, raw, outcome };
  }
  throw new Error("no verification_completed event");
}

describe("runner check results reach verification_completed", () => {
  it("carries each executed check id, kind and outcome", async () => {
    const { event, raw } = await verificationEventFor(0);
    expect(raw.checks?.length).toBeGreaterThan(0);
    expect(raw.checksRun).toContain("typecheck");
    expect(event.checks.length).toBe(raw.checks!.length);
    expect(event.checks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "typecheck", outcome: "passed" }),
      ]),
    );
    for (const check of event.checks) {
      expect(check.checkId.length).toBeGreaterThan(0);
    }
  });

  it("reports the failing check, not an empty list, when the runner fails", async () => {
    const { event, outcome } = await verificationEventFor(2);
    expect(outcome.status).not.toBe("passed");
    expect(event.status).toBe("implemented_unverified");
    expect(event.reasonCodes).toEqual(["checks_failed"]);
    expect(event.checks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "typecheck", outcome: "failed" }),
      ]),
    );
    for (const check of event.checks) {
      expect(check.summary.length).toBeLessThanOrEqual(500);
    }
  });
});
