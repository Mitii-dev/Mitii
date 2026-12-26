import { describe, expect, it } from "vitest";

import {
  MAX_APPROVED_COMMANDS,
  toolGrantSchema,
} from "../../../modules/decision-policy";
import {
  InMemoryFileSystemAdapter,
  InMemoryNetworkAdapter,
  InMemoryProcessAdapter,
  ToolRuntimePipeline,
  directory,
} from "../../../tool-runtime";
import { executeViaToolRuntime } from "../../adapters/tools/ExecuteViaToolRuntime";
import { grantSurfaceToToolGrant } from "../../adapters/tools/GrantSurfaceToToolGrant";
import { withApprovedCommand } from "../../tools/ApprovedCommandGrant";
import {
  rememberApprovedArgv,
  withRememberedApprovedCommands,
} from "../../tools/RememberApprovedCommands";

const argv = (n: number) => ["bash", "-lc", `echo step-${n}`];

function rows(count: number): string[][] {
  return Array.from({ length: count }, (_, i) => argv(i + 1));
}

describe("approved-command cap", () => {
  it("keeps the newest approval when remembered approvals are full", () => {
    const remembered = withRememberedApprovedCommands(
      { allowedTools: ["run_command"] },
      rows(MAX_APPROVED_COMMANDS),
    );
    const next = withApprovedCommand(remembered, "run_command", argv(99));
    expect(next.approvedCommands).toHaveLength(MAX_APPROVED_COMMANDS);
    expect(next.approvedCommands?.at(-1)).toEqual(argv(99));
    expect(next.approvedCommands?.[0]).toEqual(argv(2));
    const lifted = grantSurfaceToToolGrant(next);
    expect(
      toolGrantSchema.shape.approvedCommands.safeParse(lifted.approvedCommands)
        .success,
    ).toBe(true);
  });

  it("does not duplicate a re-approved argv and keeps it newest", () => {
    const next = rememberApprovedArgv(rows(3), argv(1));
    expect(next).toEqual([argv(2), argv(3), argv(1)]);
  });

  it("caps remembered approvals across a long run", () => {
    let remembered: string[][] = [];
    for (let i = 1; i <= MAX_APPROVED_COMMANDS + 4; i += 1) {
      remembered = rememberApprovedArgv(remembered, argv(i));
    }
    expect(remembered).toHaveLength(MAX_APPROVED_COMMANDS);
    expect(remembered.at(-1)).toEqual(argv(MAX_APPROVED_COMMANDS + 4));
  });

  it("lifts an oversized grant surface into a schema-valid tool grant", () => {
    const lifted = grantSurfaceToToolGrant({
      allowedTools: ["run_command"],
      approvedCommands: rows(MAX_APPROVED_COMMANDS + 3),
    });
    expect(lifted.approvedCommands).toHaveLength(MAX_APPROVED_COMMANDS);
    expect(toolGrantSchema.safeParse(lifted).success).toBe(true);
  });
});

describe("tool runtime invalid input", () => {
  it("returns a failed call instead of throwing out of the run", async () => {
    const tools = executeViaToolRuntime({
      pipeline: new ToolRuntimePipeline({
        fileSystem: new InMemoryFileSystemAdapter("/workspace", directory({})),
        process: new InMemoryProcessAdapter(async () => ({
          exitCode: 0,
          stdout: "",
          stderr: "",
          timedOut: false,
          cancelled: false,
          truncated: false,
        })),
        network: new InMemoryNetworkAdapter(() => ({ status: 200, body: "" })),
      }),
      workspaceRoot: "/workspace",
    });
    const result = await tools.execute({
      toolId: "read_file",
      args: { path: "a.txt" },
      grant: {
        allowedTools: ["read_file"],
        maximumWorkspaceEffect: "read",
        approvalMode: "never",
      },
      invocationId: "",
    });
    expect(result.ok).toBe(false);
    expect(result.reasonCode).toBe("invalid_input");
    expect(result.warnings?.[0]).toContain("schema validation");
  });
});
