import { describe, expect, it } from "vitest";

import { assessDirection } from "../../helpers/direction/AssessDirection";
import {
  assessPastedDiagnostics,
  PASTED_DIAGNOSTICS_ACT_REASON,
} from "../../rules/PastedDiagnosticsPolicy";

const TSC = [
  "src/cli/main.ts(4,10): error TS2552: Cannot find name 'formatMoneey'. Did you mean 'formatMoney'?",
  "src/config/env.ts(2,10): error TS18048: 'env.PORT' is possibly 'undefined'.",
  "src/http/router.ts(2,10): error TS2349: This expression is not callable.",
  "  Type 'String' has no call signatures.",
  "src/http/handlers.ts(4,3): error TS2739: Type '{ ok: true; }' is missing the following properties from type 'Health': service, version",
  "src/jobs/report.ts(2,16): error TS2339: Property 'joinLines' does not exist on type 'string[]'. Add a method?",
].join("\n");

const PYTEST = [
  "============================= FAILURES =============================",
  "___________________________ test_total ____________________________",
  "    def test_total():",
  ">       assert total([1, 2]) == 4",
  "E       assert 3 == 4",
  "tests/test_cart.py:12: AssertionError",
  "FAILED tests/test_cart.py::test_total - assert 3 == 4",
  "FAILED tests/test_cart.py::test_empty - TypeError: 'NoneType' object is not iterable",
].join("\n");

const CARGO = [
  "error[E0425]: cannot find value `count` in this scope",
  " --> src/main.rs:4:20",
  "  |",
  "4 |     println!(\"{}\", count);",
  "  |                    ^^^^^ not found in this scope",
  "error[E0308]: mismatched types",
  " --> src/lib.rs:9:5",
].join("\n");

const direction = (userCommand: string, mode: "ask" | "plan" | "agent" = "agent") =>
  assessDirection({
    schemaVersion: 1,
    userCommand,
    mode,
    intentCues: { pastedErrorOrStack: true },
  });

describe("pasted diagnostics policy", () => {
  it.each([
    ["tsc", TSC],
    ["pytest", PYTEST],
    ["cargo", CARGO],
  ])("a bare %s paste in Agent mode is a fix request", (_name, paste) => {
    expect(assessPastedDiagnostics({ text: paste, mode: "agent" }).act).toBe(true);
    const ballot = direction(paste);
    expect(ballot.primaryTaskIntent).toBe("bugfix");
    expect(ballot.interactionIntent).toBe("act");
    expect(ballot.reasonCodes).toContain(PASTED_DIAGNOSTICS_ACT_REASON);
  });

  it("question marks inside compiler messages are not user questions", () => {
    expect(assessPastedDiagnostics({ text: TSC, mode: "agent" })).toMatchObject({
      act: true,
      diagnosticLines: 6,
      countedLines: 6,
    });
  });

  it("a short fix instruction above the paste still acts", () => {
    expect(assessPastedDiagnostics({ text: `fix these\n${TSC}`, mode: "agent" }).act).toBe(true);
  });

  it("the same paste with a why question diagnoses", () => {
    const ask = `why is this failing?\n${TSC}`;
    expect(assessPastedDiagnostics({ text: ask, mode: "agent" }).act).toBe(false);
    const ballot = direction(ask);
    expect(ballot.primaryTaskIntent).not.toBe("bugfix");
    expect(ballot.reasonCodes).not.toContain(PASTED_DIAGNOSTICS_ACT_REASON);
  });

  it("the same paste in Ask or Plan mode does not act", () => {
    expect(assessPastedDiagnostics({ text: TSC, mode: "ask" }).act).toBe(false);
    expect(assessPastedDiagnostics({ text: TSC, mode: "plan" }).act).toBe(false);
    expect(direction(TSC, "ask").reasonCodes).not.toContain(PASTED_DIAGNOSTICS_ACT_REASON);
  });

  it("read-only instructions keep the paste read-only", () => {
    expect(
      assessPastedDiagnostics({ text: `do not edit anything\n${TSC}`, mode: "agent" }).act,
    ).toBe(false);
    expect(assessPastedDiagnostics({ text: TSC, mode: "agent", readOnlyAsk: true }).act).toBe(
      false,
    );
    expect(
      assessPastedDiagnostics({ text: `diagnose these\n${CARGO}`, mode: "agent" }).act,
    ).toBe(false);
  });

  it("prose that quotes a single error keeps the existing reading", () => {
    const prose = [
      "When I start the dev server after pulling main the page goes blank,",
      "and the console shows this once:",
      "TypeError: Cannot read properties of undefined (reading 'map')",
    ].join("\n");
    expect(assessPastedDiagnostics({ text: prose, mode: "agent" }).act).toBe(false);
    const ballot = direction(prose);
    expect(ballot.primaryTaskIntent).toBe("diagnose");
    expect(ballot.reasonCodes).not.toContain(PASTED_DIAGNOSTICS_ACT_REASON);
  });

  it("plain prose and empty asks never match", () => {
    expect(assessPastedDiagnostics({ text: "Error handling is messy here", mode: "agent" }).act).toBe(
      false,
    );
    expect(assessPastedDiagnostics({ text: "   \n ", mode: "agent" })).toEqual({
      act: false,
      diagnosticLines: 0,
      countedLines: 0,
    });
  });
});
