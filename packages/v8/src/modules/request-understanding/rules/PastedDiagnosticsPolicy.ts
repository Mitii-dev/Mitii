/**
 * Pasted-diagnostics rule: in Agent mode, an ask that is mostly compiler,
 * linter, or test-runner output and asks nothing means "fix these". Shapes
 * are tool-agnostic line forms, not any one compiler's wording.
 */

export const PASTED_DIAGNOSTICS_ACT_REASON = "direction_pasted_diagnostics_act";

/** Share of counted lines that must be diagnostic lines. */
export const PASTED_DIAGNOSTICS_MIN_SHARE = 0.6;

export type DiagnosticLineShape = {
  id: string;
  pattern: RegExp;
};

/** Line shapes that mark a line as tool diagnostic output. */
export const DIAGNOSTIC_LINE_SHAPES: readonly DiagnosticLineShape[] = [
  {
    // `src/a.ts(4,10): …`, `src/a.ts:4:10: …`, `a.py:12: …`
    id: "path_line",
    pattern: /^\s*(?:[\w.@~-]+[\\/])*[\w.@-]+\.[A-Za-z]\w*(?:\(\d+(?:,\d+)?\)|:\d+(?::\d+)?)(?=[\s:,-]|$)/,
  },
  {
    // `error TS2322`, `warning CS0168`, `error[E0425]`
    id: "error_code",
    pattern: /\b(?:error|warning)\s*(?:\[[A-Z]+\d{2,5}\]|[A-Z]{1,4}\d{2,5}\b)/,
  },
  {
    // JS `at fn (file:1:2)`, Python `File "x.py", line 3`, Rust `--> src/main.rs:2:5`
    id: "stack_frame",
    pattern:
      /^\s*(?:at\s+\S.*(?:\(.*:\d+(?::\d+)?\)|:\d+:\d+)\s*$|File\s+".+",\s+line\s+\d+|-->\s*\S+:\d+(?::\d+)?)/,
  },
  {
    // `Error: …`, `TypeError: …`, `FAILED tests/x.py::t`, `Traceback (…)`, `panicked at`, pytest `E   assert …`
    id: "error_header",
    pattern:
      /^\s*(?:(?:[A-Z]\w*)?(?:Error|Exception):|error(?:\[\w+\])?:|FAILED\b|FAIL\b|Traceback\s+\(most recent call last\)|thread\s+'.*'\s+panicked\s+at|E\s{2,}\S)/,
  },
];

/** Lines that are layout inside tool output: rules, gutters, blank code markers. */
const NEUTRAL_LINE = /^\s*(?:[=\-~_*^|]{3,}.*|\d*\s*\|.*|\.{3})\s*$/;

const QUESTION_WORD =
  /\b(?:why|what|how|which|where|when|who|whose|explain|explanation)\b/i;

/** Prose that asks for analysis or forbids edits keeps the user's reading. */
const NON_ACT_INSTRUCTION =
  /\b(?:diagnos\w*|investigat\w*|analy[sz]\w*|root\s+cause|review|summari[sz]e|read[-\s]?only|do\s+not\s+(?:fix|edit|change|modify|write|touch)|don'?t\s+(?:fix|edit|change|modify|write|touch)|no\s+code\s+changes?|just\s+(?:tell|list|show))\b/i;

export type PastedDiagnosticsInput = {
  text: string;
  mode: "ask" | "plan" | "agent";
  readOnlyAsk?: boolean;
};

export type PastedDiagnosticsVerdict = {
  act: boolean;
  diagnosticLines: number;
  countedLines: number;
};

export function isDiagnosticLine(line: string): boolean {
  return DIAGNOSTIC_LINE_SHAPES.some((shape) => shape.pattern.test(line));
}

/**
 * Decide whether an ask is a bare diagnostics paste that means "fix".
 * Indented lines right after a diagnostic line belong to it (wrapped
 * messages); layout lines are not counted.
 */
export function assessPastedDiagnostics(
  input: PastedDiagnosticsInput,
): PastedDiagnosticsVerdict {
  let diagnosticLines = 0;
  let countedLines = 0;
  const prose: string[] = [];
  let previousDiagnostic = false;
  for (const line of input.text.split(/\r?\n/)) {
    if (line.trim().length === 0) {
      previousDiagnostic = false;
      continue;
    }
    if (isDiagnosticLine(line) || (previousDiagnostic && /^\s+\S/.test(line))) {
      diagnosticLines += 1;
      countedLines += 1;
      previousDiagnostic = true;
      continue;
    }
    previousDiagnostic = false;
    if (NEUTRAL_LINE.test(line)) continue;
    countedLines += 1;
    prose.push(line);
  }
  const share = countedLines === 0 ? 0 : diagnosticLines / countedLines;
  const proseText = prose.join("\n");
  const act =
    input.mode === "agent" &&
    input.readOnlyAsk !== true &&
    diagnosticLines > 0 &&
    share >= PASTED_DIAGNOSTICS_MIN_SHARE &&
    !proseText.includes("?") &&
    !QUESTION_WORD.test(proseText) &&
    !NON_ACT_INSTRUCTION.test(proseText);
  return { act, diagnosticLines, countedLines };
}
