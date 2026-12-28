import { describe, expect, it } from "vitest";

import type { TaskItem } from "../../contracts";
import { evaluatePhaseOutcome } from "../../helpers/EvaluatePhaseOutcome";
import {
  commandLineSatisfies,
  commandLinesEquivalent,
  shellWords,
} from "../../helpers/VerifyEvidence";

/** The tag-coverage check declared by the Dec 27 `10:35` Run Profiles plan. */
const SCRIPT =
  "const fs=require('fs');const g=f=>fs.readFileSync(f,'utf8');const list=['test/specs/Desktop/Smoke/login.spec.ts','test/specs/Desktop/Smoke/category.spec.ts','test/specs/Desktop/Smoke/create-dine-smoke.spec.ts','test/specs/Desktop/create-takeaway-smoke.spec.ts'.replace('test/specs/Desktop/','test/specs/Desktop/Smoke/')];if(!list.every(f=>g(f).includes('[smoke]')))process.exit(1);if(!g('test/specs/Desktop/LoadTest/parallel-order.spec.ts').includes('[load][parallel][nightly]'))process.exit(1)";
const DECLARED = `node -e "${SCRIPT}"`;
const RUN = ["node", "-e", SCRIPT].join(" ");

describe("shellWords", () => {
  it("keeps quoted text as one word and drops the quotes", () => {
    expect(shellWords(`node -e "a b; 'c'"`)).toEqual(["node", "-e", "a b; 'c'"]);
    expect(shellWords(`bash -lc 'npm test'`)).toEqual(["bash", "-lc", "npm test"]);
    expect(shellWords(`echo "say \\"hi\\"" a\\ b`)).toEqual(["echo", 'say "hi"', "a b"]);
  });

  it("is undefined when a quote is left open", () => {
    expect(shellWords(`node -e "unterminated`)).toBeUndefined();
  });
});

describe("commandLineSatisfies with shell quoting", () => {
  it("regression: a quoted declared script matches the same script run as argv", () => {
    expect(DECLARED.length).toBeGreaterThan(400);
    expect(commandLineSatisfies(RUN, DECLARED)).toBe(true);
  });

  it("matches single-quoted and bash -lc forms", () => {
    expect(
      commandLineSatisfies(["node", "-e", 'console.log("ok")'].join(" "), `node -e 'console.log("ok")'`),
    ).toBe(true);
    expect(commandLineSatisfies(`bash -lc "npm test"`, "bash -lc npm test")).toBe(true);
    expect(commandLineSatisfies(["bash", "-lc", "npm test"].join(" "), `bash -lc "npm test"`)).toBe(
      true,
    );
  });

  it("does not match a different script or extra words inside the quotes", () => {
    expect(commandLineSatisfies(["node", "-e", "process.exit(0)"].join(" "), DECLARED)).toBe(false);
    expect(
      commandLineSatisfies(["node", "-e", "a b"].join(" "), `node -e "a b c"`),
    ).toBe(false);
    expect(commandLineSatisfies(["node", "-e", "a"].join(" "), `node -e "a b"`)).toBe(false);
  });

  it("keeps the exact-listing rule for bare package manager listings", () => {
    expect(commandLineSatisfies(`npm run "profiles:list"`, "npm run")).toBe(false);
    expect(commandLineSatisfies("npm run", `"npm" run`)).toBe(true);
  });

  it("treats lines as equivalent only when neither adds arguments", () => {
    expect(commandLinesEquivalent(RUN, DECLARED)).toBe(true);
    expect(commandLinesEquivalent(`${RUN} --extra`, DECLARED)).toBe(false);
  });
});

describe("verify rows settle on a quoted declared command", () => {
  const verifyRow: TaskItem = {
    id: "verify-tags",
    title: "Verify tag coverage on tagged specs",
    status: "active",
    settleOn: "verify",
    verify: DECLARED,
  };

  it("regression: one passing argv run settles the row", () => {
    const verdict = evaluatePhaseOutcome({
      item: verifyRow,
      claim: { outcome: "complete", summary: "Tag coverage check exited 0." },
      mutations: [],
      readPaths: [],
      commandRuns: [{ commandLine: RUN, exitCode: 0 }],
    });
    expect(verdict).toMatchObject({ accepted: true, reasonCode: "outcome_accepted" });
  });

  it("accepts a quoted verifiedBy for the same argv run when the row declares none", () => {
    const verdict = evaluatePhaseOutcome({
      item: { ...verifyRow, verify: undefined },
      claim: { outcome: "complete", summary: "Ran it.", verifiedBy: DECLARED },
      mutations: [],
      readPaths: [],
      commandRuns: [{ commandLine: RUN, exitCode: 0 }],
    });
    expect(verdict.accepted).toBe(true);
  });

  it("a verifiedBy naming another command never settles a declared row", () => {
    const verdict = evaluatePhaseOutcome({
      item: { ...verifyRow, verify: "npm run check:tags" },
      claim: { outcome: "complete", summary: "Ran it.", verifiedBy: DECLARED },
      mutations: [],
      readPaths: [],
      commandRuns: [{ commandLine: RUN, exitCode: 0 }],
    });
    expect(verdict.reasonCode).toBe("outcome_rejected_verify_missing");
  });

  it("still rejects when the run failed", () => {
    const verdict = evaluatePhaseOutcome({
      item: verifyRow,
      claim: { outcome: "complete", summary: "Ran it." },
      mutations: [],
      readPaths: [],
      commandRuns: [{ commandLine: RUN, exitCode: 1 }],
    });
    expect(verdict.reasonCode).toBe("outcome_rejected_verify_missing");
  });
});
