/**
 * Splits an inline shell script into command segments so each program it runs
 * can be judged on its own. Understands quotes, escapes, command separators,
 * pipes, redirections, and `$(…)` / backtick substitutions — enough to avoid
 * hiding a program behind syntax, not a full shell grammar.
 */

export interface ScriptSegment {
  /** Program and arguments with quotes removed. */
  tokens: string[];
  /** Files the segment redirects output to or input from. */
  redirectTargets: string[];
  /** The segment reads the previous segment's output. */
  pipedFromPrevious: boolean;
}

const MAX_SCRIPT_CHARS = 20_000;
const MAX_SUBSTITUTION_DEPTH = 3;

function substitutionBodies(script: string): string[] {
  const bodies: string[] = [];
  const dollar = /\$\(([^()]*)\)/g;
  for (let m = dollar.exec(script); m; m = dollar.exec(script)) {
    if (m[1]?.trim()) bodies.push(m[1]);
  }
  const tick = /`([^`]*)`/g;
  for (let m = tick.exec(script); m; m = tick.exec(script)) {
    if (m[1]?.trim()) bodies.push(m[1]);
  }
  return bodies;
}

function scan(script: string): ScriptSegment[] {
  const segments: ScriptSegment[] = [];
  let tokens: string[] = [];
  let redirects: string[] = [];
  let token = "";
  let hasToken = false;
  let pipedFromPrevious = false;
  let pendingRedirect = false;
  let quote: "'" | '"' | undefined;

  const endToken = (): void => {
    if (!hasToken) return;
    if (pendingRedirect) redirects.push(token);
    else tokens.push(token);
    pendingRedirect = false;
    token = "";
    hasToken = false;
  };
  const endSegment = (nextPiped: boolean): void => {
    endToken();
    if (tokens.length > 0 || redirects.length > 0) {
      segments.push({ tokens, redirectTargets: redirects, pipedFromPrevious });
    }
    tokens = [];
    redirects = [];
    pipedFromPrevious = nextPiped;
    pendingRedirect = false;
  };

  for (let i = 0; i < script.length; i += 1) {
    const ch = script[i]!;
    if (quote) {
      if (ch === quote) quote = undefined;
      else if (ch === "\\" && quote === '"' && i + 1 < script.length) {
        i += 1;
        token += script[i];
      } else token += ch;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      hasToken = true;
      continue;
    }
    if (ch === "\\" && i + 1 < script.length) {
      i += 1;
      token += script[i];
      hasToken = true;
      continue;
    }
    if (ch === "&" && script[i + 1] === "&") {
      endSegment(false);
      i += 1;
      continue;
    }
    if (ch === "|" && script[i + 1] === "|") {
      endSegment(false);
      i += 1;
      continue;
    }
    if (ch === "|") {
      endSegment(true);
      continue;
    }
    if (ch === ";" || ch === "\n" || ch === "&") {
      endSegment(false);
      continue;
    }
    if (ch === ">" || ch === "<") {
      // `2>`, `&>`, `>>` — the digits/ampersand before are not a program arg.
      if (/^\d+$/.test(token) || token === "&") {
        token = "";
        hasToken = false;
      }
      endToken();
      if (script[i + 1] === ">" || script[i + 1] === "&") i += 1;
      pendingRedirect = true;
      continue;
    }
    if (/\s/.test(ch)) {
      endToken();
      continue;
    }
    token += ch;
    hasToken = true;
  }
  endSegment(false);
  return segments;
}

/** Every command segment of a script, including command substitutions. */
export function splitShellScript(
  script: string,
  depth = 0,
): ScriptSegment[] {
  const text = script.slice(0, MAX_SCRIPT_CHARS);
  const segments = scan(text);
  if (depth >= MAX_SUBSTITUTION_DEPTH) return segments;
  for (const body of substitutionBodies(text)) {
    segments.push(...splitShellScript(body, depth + 1));
  }
  return segments;
}
