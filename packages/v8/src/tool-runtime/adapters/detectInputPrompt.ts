/** Output kept for prompt detection and returned to the caller as context. */
export const PROMPT_TAIL_CHARS = 400;

const PROMPT_PATTERNS: readonly RegExp[] = [
  /\(y\/n\)\s*$/i,
  /\[y\/n\]\s*$/i,
  /\(yes\/no\)\s*$/i,
  /press (enter|return|any key)[^\n]*$/i,
  /(password|passphrase|username|token)[^\n]*:\s*$/i,
  /\?\s*(\([^\n)]*\)|\[[^\n\]]*\])?\s*:?\s*$/,
  /:\s+$/,
  /›\s*$/,
  /❯\s*\S*\s*$/,
];

/** Strip ANSI escapes and carriage-return redraws from terminal output. */
function normalizeTail(text: string): string {
  const withoutAnsi = text.replace(
    // eslint-disable-next-line no-control-regex
    /\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007]*\u0007/g,
    "",
  );
  const lastLine = withoutAnsi.split("\n").filter((line) => line.length > 0).pop() ?? "";
  const redraw = lastLine.lastIndexOf("\r");
  return redraw >= 0 ? lastLine.slice(redraw + 1) : lastLine;
}

/**
 * True when the last output line reads like a question waiting for an
 * answer (y/N, "Name: ", "Continue?", password prompts, selection menus).
 * A trailing newline means the program moved on, so it is not a prompt.
 */
export function detectInputPrompt(output: string): boolean {
  if (output.length === 0 || /\n[ \t]*$/.test(output)) return false;
  const line = normalizeTail(output.slice(-PROMPT_TAIL_CHARS));
  if (line.trim().length === 0) return false;
  return PROMPT_PATTERNS.some((pattern) => pattern.test(line));
}

/** Last part of the output, for the model to see what was being asked. */
export function promptTailOf(output: string): string {
  return output.slice(-PROMPT_TAIL_CHARS).trim();
}
