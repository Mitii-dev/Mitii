import { describe, expect, it } from "vitest";

import {
  PHASE_OUTCOME_REASON_CODES,
  phaseOutcomeClaimSchema,
  phaseOutcomeVerdictSchema,
} from "../../contracts";
import { bindTaskEvidence } from "../../helpers/BindTaskEvidence";
import { evaluatePhaseOutcome } from "../../helpers/EvaluatePhaseOutcome";
import {
  commandLineSatisfies,
  normalizeCommandLine,
} from "../../helpers/VerifyEvidence";
import type { TaskItem } from "../../contracts";

const phase5: TaskItem = {
  id: "phase-5",
  title: "Retire legacy roots",
  status: "active",
  settleOn: "writes",
  write: ["cases/node/old", "cases/node/gone", "packages/runner/src/cli.js"],
};

const complete = (
  extra: Record<string, unknown> = {},
): ReturnType<typeof phaseOutcomeClaimSchema.parse> =>
  phaseOutcomeClaimSchema.parse({
    outcome: "complete",
    summary: "done",
    ...extra,
  });

describe("phaseOutcomeClaimSchema", () => {
  it("accepts complete and blocked claims and rejects unknown keys", () => {
    expect(complete().outcome).toBe("complete");
    expect(
      phaseOutcomeClaimSchema.parse({
        outcome: "blocked",
        summary: "no access",
        blocker: "missing_dependency",
      }).outcome,
    ).toBe("blocked");
    expect(
      phaseOutcomeClaimSchema.safeParse({
        outcome: "complete",
        summary: "x",
        surprise: 1,
      }).success,
    ).toBe(false);
    expect(
      phaseOutcomeClaimSchema.safeParse({ outcome: "complete", summary: "" })
        .success,
    ).toBe(false);
  });

  it("verdicts only use declared reason codes", () => {
    const verdict = evaluatePhaseOutcome({
      item: phase5,
      claim: complete(),
      mutations: [],
      readPaths: [],
      commandRuns: [],
    });
    expect(phaseOutcomeVerdictSchema.parse(verdict)).toEqual(verdict);
    expect(PHASE_OUTCOME_REASON_CODES).toContain(verdict.reasonCode);
  });
});

describe("evaluatePhaseOutcome", () => {
  it("rejects a complete claim while write targets are neither edited nor declared", () => {
    const verdict = evaluatePhaseOutcome({
      item: phase5,
      claim: complete(),
      mutations: [{ kind: "write", path: "packages/runner/src/cli.js" }],
      readPaths: [],
      commandRuns: [],
    });
    expect(verdict).toMatchObject({
      accepted: false,
      reasonCode: "outcome_rejected_writes_open",
    });
    expect(verdict.remainingPaths).toEqual([
      "cases/node/old",
      "cases/node/gone",
    ]);
  });

  it("accepts targets that need no edit when they were inspected", () => {
    const verdict = evaluatePhaseOutcome({
      item: phase5,
      claim: complete({
        unchanged: [
          { path: "cases/node/old", reason: "already removed in phase 4" },
          { path: "cases/node/gone", reason: "already removed in phase 4" },
        ],
      }),
      mutations: [{ kind: "write", path: "packages/runner/src/cli.js" }],
      readPaths: ["cases/node"],
      commandRuns: [],
    });
    expect(verdict).toMatchObject({
      accepted: true,
      reasonCode: "outcome_accepted",
      remainingPaths: [],
    });
    expect(verdict.acceptedUnchanged).toHaveLength(2);
  });

  it("accepts an unread no-change declaration when mutation evidence already covers the path", () => {
    const verdict = evaluatePhaseOutcome({
      item: phase5,
      claim: complete({
        unchanged: [
          { path: "cases/node/old", reason: "moved earlier" },
          { path: "cases/node/gone", reason: "moved earlier" },
        ],
      }),
      mutations: [
        { kind: "write", path: "packages/runner/src/cli.js" },
        { kind: "move", from: "cases/node/old", to: "src/old" },
        { kind: "delete", path: "cases/node/gone" },
      ],
      readPaths: [],
      commandRuns: [],
    });
    expect(verdict).toMatchObject({
      accepted: true,
      reasonCode: "outcome_accepted",
    });
  });

  it("rejects a no-change declaration for a path that was never inspected", () => {
    expect(
      evaluatePhaseOutcome({
        item: phase5,
        claim: complete({
          unchanged: [{ path: "cases/node/old", reason: "trust me" }],
        }),
        mutations: [],
        readPaths: ["docs/README.md"],
        commandRuns: [],
      }),
    ).toMatchObject({
      accepted: false,
      reasonCode: "outcome_rejected_unchanged_unread",
      remainingPaths: ["cases/node/old"],
    });
  });

  it("rejects a no-change declaration outside the declared write set", () => {
    expect(
      evaluatePhaseOutcome({
        item: phase5,
        claim: complete({
          unchanged: [{ path: "unrelated/file.js", reason: "n/a" }],
        }),
        mutations: [],
        readPaths: ["unrelated/file.js"],
        commandRuns: [],
      }),
    ).toMatchObject({
      accepted: false,
      reasonCode: "outcome_rejected_unchanged_out_of_scope",
    });
  });

  describe("phase without declared write targets", () => {
    const operation: TaskItem = {
      id: "ask-1",
      title: "Apply the requested change",
      status: "active",
    };
    const evaluate = (
      commandRuns: Parameters<typeof evaluatePhaseOutcome>[0]["commandRuns"],
      claim = complete(),
    ) =>
      evaluatePhaseOutcome({
        item: operation,
        claim,
        mutations: [],
        readPaths: [],
        commandRuns,
      });

    it("accepts a passing program run as the evidence of the effect", () => {
      expect(
        evaluate([
          { commandLine: "any-program --apply", exitCode: 0, mayChangeWorkspace: true },
        ]),
      ).toMatchObject({
        accepted: true,
        reasonCode: "outcome_accepted_command_evidence",
      });
    });

    it("does not accept observation-only or failing runs", () => {
      expect(
        evaluate([{ commandLine: "inspect --status", exitCode: 0 }]),
      ).toMatchObject({ accepted: false, reasonCode: "outcome_rejected_no_evidence" });
      expect(
        evaluate([
          { commandLine: "any-program", exitCode: 2, mayChangeWorkspace: true },
        ]),
      ).toMatchObject({ accepted: false, reasonCode: "outcome_rejected_command_failed" });
    });

    it("treats an unchanged list as informational when no targets exist", () => {
      expect(
        evaluate(
          [{ commandLine: "any-program", exitCode: 0, mayChangeWorkspace: true }],
          complete({ unchanged: [{ path: "somewhere/else.txt", reason: "n/a" }] }),
        ),
      ).toMatchObject({ accepted: true });
    });
  });

  it("records a blocked claim without needing evidence", () => {
    expect(
      evaluatePhaseOutcome({
        item: phase5,
        claim: { outcome: "blocked", summary: "needs credentials" },
        mutations: [],
        readPaths: [],
        commandRuns: [],
      }),
    ).toMatchObject({ accepted: true, reasonCode: "blocked_recorded" });
  });

  it("rejects when the row is not active", () => {
    expect(
      evaluatePhaseOutcome({
        item: { ...phase5, status: "done" },
        claim: complete(),
        mutations: [],
        readPaths: [],
        commandRuns: [],
      }).reasonCode,
    ).toBe("outcome_rejected_no_active_task");
  });

  it("verify rows need a passing recorded command, never prose", () => {
    const verifyRow: TaskItem = {
      id: "verify",
      title: "Verify",
      status: "active",
      settleOn: "verify",
      verify: "pnpm test",
    };
    const base = {
      item: verifyRow,
      mutations: [],
      readPaths: [],
    } as const;
    expect(
      evaluatePhaseOutcome({
        ...base,
        claim: complete(),
        commandRuns: [{ commandLine: "pnpm test", exitCode: 1 }],
      }).reasonCode,
    ).toBe("outcome_rejected_verify_missing");
    expect(
      evaluatePhaseOutcome({
        ...base,
        claim: complete(),
        commandRuns: [{ commandLine: "pnpm  test -- --run", exitCode: 0 }],
      }).accepted,
    ).toBe(true);
    // A different command the agent names is extra evidence, never the declared proof.
    expect(
      evaluatePhaseOutcome({
        ...base,
        claim: complete({ verifiedBy: "node scripts/check.mjs" }),
        commandRuns: [{ commandLine: "node scripts/check.mjs", exitCode: 0 }],
      }).reasonCode,
    ).toBe("outcome_rejected_verify_missing");
    expect(
      evaluatePhaseOutcome({
        ...base,
        item: { ...verifyRow, verify: undefined },
        claim: complete({ verifiedBy: "node scripts/check.mjs" }),
        commandRuns: [{ commandLine: "node scripts/check.mjs", exitCode: 0 }],
      }).accepted,
    ).toBe(true);
    expect(
      evaluatePhaseOutcome({
        ...base,
        claim: complete({ verifiedBy: "node scripts/check.mjs" }),
        commandRuns: [],
      }).reasonCode,
    ).toBe("outcome_rejected_verify_missing");
  });

  it("matches a verifiedBy claim to a wrapped run by either spelling", () => {
    const verifyRow: TaskItem = {
      id: "verify",
      title: "Verify",
      status: "active",
      settleOn: "verify",
    };
    const run = {
      commandLine: 'bash -c pnpm test',
      programLine: "pnpm test",
      exitCode: 0,
    };
    for (const verifiedBy of ["bash -c pnpm test", "pnpm test"]) {
      expect(
        evaluatePhaseOutcome({
          item: verifyRow,
          mutations: [],
          readPaths: [],
          claim: complete({ verifiedBy }),
          commandRuns: [run],
        }).accepted,
      ).toBe(true);
    }
  });

  it("says a verification run that never exited will not finish on a rerun", () => {
    const verifyRow: TaskItem = {
      id: "verify",
      title: "Verify",
      status: "active",
      settleOn: "verify",
      verify: "pnpm test",
    };
    const base = { item: verifyRow, mutations: [], readPaths: [] } as const;
    expect(
      evaluatePhaseOutcome({
        ...base,
        claim: complete(),
        commandRuns: [{ commandLine: "pnpm test", exitCode: null }],
      }).reasonCode,
    ).toBe("outcome_rejected_verify_timed_out");
    // A different command that never exited says nothing about this row.
    expect(
      evaluatePhaseOutcome({
        ...base,
        claim: complete(),
        commandRuns: [{ commandLine: "node server.js", exitCode: null }],
      }).reasonCode,
    ).toBe("outcome_rejected_verify_missing");
  });

  it("settles a declared non-zero expected exit and rejects a default mismatch", () => {
    const verifyRow: TaskItem = {
      id: "verify",
      title: "Verify",
      status: "active",
      settleOn: "verify",
      verify: "pnpm test",
      expectedExit: 1,
    };
    const base = { item: verifyRow, mutations: [], readPaths: [] } as const;
    expect(
      evaluatePhaseOutcome({
        ...base,
        claim: complete(),
        commandRuns: [{ commandLine: "pnpm test", exitCode: 1 }],
      }).accepted,
    ).toBe(true);
    expect(
      evaluatePhaseOutcome({
        ...base,
        claim: complete(),
        commandRuns: [{ commandLine: "pnpm test", exitCode: 0 }],
      }).reasonCode,
    ).toBe("outcome_rejected_verify_missing");
  });

  it("rejects when expectOutput is missing from recorded output", () => {
    const verifyRow: TaskItem = {
      id: "verify",
      title: "Verify",
      status: "active",
      settleOn: "verify",
      verify: "pnpm test",
      expectOutput: "widget ok",
    };
    const base = { item: verifyRow, mutations: [], readPaths: [] } as const;
    expect(
      evaluatePhaseOutcome({
        ...base,
        claim: complete(),
        commandRuns: [
          { commandLine: "pnpm test", exitCode: 0, outputExcerpt: "failed" },
        ],
      }).reasonCode,
    ).toBe("outcome_rejected_verify_missing");
    expect(
      evaluatePhaseOutcome({
        ...base,
        claim: complete(),
        commandRuns: [
          {
            commandLine: "pnpm test",
            exitCode: 0,
            outputExcerpt: "widget ok\n",
          },
        ],
      }).accepted,
    ).toBe(true);
  });

  it("auto-matches a Check-prefixed declared command after stripping the prefix", () => {
    const verifyRow: TaskItem = {
      id: "verify",
      title: "Verify",
      status: "active",
      settleOn: "verify",
      verify: "Check: pnpm test",
    };
    expect(
      evaluatePhaseOutcome({
        item: verifyRow,
        mutations: [],
        readPaths: [],
        claim: complete(),
        commandRuns: [{ commandLine: "pnpm test", exitCode: 0 }],
      }).accepted,
    ).toBe(true);
  });

  it("names an environment refusal instead of asking for the same run again", () => {
    const verifyRow: TaskItem = {
      id: "verify",
      title: "Verify",
      status: "active",
      settleOn: "verify",
      verify: "pnpm test",
    };
    const base = { item: verifyRow, mutations: [], readPaths: [] } as const;
    expect(
      evaluatePhaseOutcome({
        ...base,
        claim: complete(),
        commandRuns: [
          {
            commandLine: "pnpm test",
            exitCode: 1,
            environmentDenied: "Error: listen EPERM",
          },
        ],
      }).reasonCode,
    ).toBe("outcome_rejected_environment_limited");
    // An unrelated command's refusal does not explain a missing verify run.
    expect(
      evaluatePhaseOutcome({
        ...base,
        claim: complete(),
        commandRuns: [
          { commandLine: "other", exitCode: 1, environmentDenied: "EPERM" },
        ],
      }).reasonCode,
    ).toBe("outcome_rejected_verify_missing");
    // A program that could not be spawned is an environment refusal, not a timeout.
    expect(
      evaluatePhaseOutcome({
        ...base,
        claim: complete(),
        commandRuns: [
          {
            commandLine: "pnpm test",
            exitCode: null,
            environmentDenied: "Error: spawn pnpm ENOENT",
          },
        ],
      }).reasonCode,
    ).toBe("outcome_rejected_environment_limited");
  });
});

describe("bindTaskEvidence outcomeAccepted", () => {
  it("settles a writes row from an engine-validated outcome", () => {
    expect(
      bindTaskEvidence({ item: phase5, outcomeAccepted: true }),
    ).toMatchObject({ settled: true, reasonCode: "task_evidence_outcome" });
  });

  it("never settles a blocked row, even with an accepted outcome", () => {
    expect(
      bindTaskEvidence({
        item: { ...phase5, status: "blocked" },
        outcomeAccepted: true,
      }).settled,
    ).toBe(false);
  });

  it("does not settle a write row from a done-when sentence alone", () => {
    expect(
      bindTaskEvidence({
        item: {
          ...phase5,
          doneWhen: "version.js reports 2 and tests pass",
        },
        changedPaths: ["packages/runner/src/cli.js"],
      }),
    ).toMatchObject({ settled: false, reasonCode: "task_evidence_writes_open" });
  });

  it("does not infer a verify row from its title", () => {
    expect(
      bindTaskEvidence({
        item: {
          id: "t",
          title: "Verify and update loader",
          status: "active",
          write: ["src/loader.js"],
        },
        changedPaths: ["src/loader.js"],
      }).settled,
    ).toBe(true);
  });
});

describe("command line matching", () => {
  it("matches token prefixes only", () => {
    expect(normalizeCommandLine("  a   b ")).toBe("a b");
    expect(normalizeCommandLine("Check: pnpm test")).toBe("pnpm test");
    expect(commandLineSatisfies("pnpm test --run", "pnpm test")).toBe(true);
    expect(commandLineSatisfies("pnpm tests", "pnpm test")).toBe(false);
    expect(commandLineSatisfies("pnpm", "pnpm test")).toBe(false);
    expect(commandLineSatisfies("pnpm test", "")).toBe(false);
    expect(commandLineSatisfies("npm run", "npm run")).toBe(true);
    expect(commandLineSatisfies("npm run profiles:list", "npm run")).toBe(false);
    expect(commandLineSatisfies("npm run profiles:test", "npm run")).toBe(false);
    expect(commandLineSatisfies("pnpm test", "pnpm")).toBe(false);
    expect(
      commandLineSatisfies("npm run profiles:list -- --json", "npm run profiles:list"),
    ).toBe(true);
  });
});
