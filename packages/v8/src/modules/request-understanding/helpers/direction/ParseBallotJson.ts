/**
 * Read the direction ballot object from a model reply. Tolerates fences,
 * `<think>` blocks (including a bare closing tag), and thinking prose with
 * stray quotes or braces around the JSON; prefers the last complete object
 * that names `primaryTaskIntent`.
 */
export function parseBallotJson(text: string): unknown {
  const cleaned = text
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/^[\s\S]*<\/think>/i, "")
    .trim();
  try {
    return JSON.parse(cleaned) as unknown;
  } catch {
    // fall through to fenced blocks and object scan
  }
  const fenced = [...cleaned.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)]
    .map((match) => match[1]?.trim() ?? "")
    .filter(Boolean);
  const parsed: unknown[] = [];
  for (const source of [...fenced, cleaned]) {
    for (const chunk of completeObjects(source)) {
      try {
        parsed.push(JSON.parse(chunk) as unknown);
      } catch {
        // skip a broken candidate
      }
    }
  }
  const ballots = parsed.filter(
    (value) =>
      value !== null &&
      typeof value === "object" &&
      "primaryTaskIntent" in (value as Record<string, unknown>),
  );
  const chosen = ballots.at(-1) ?? parsed.at(-1);
  if (chosen === undefined) throw new Error("no_json_object");
  return chosen;
}

/**
 * Top-level `{…}` candidates, each scanned with fresh string state from its
 * own brace, so a quote or brace in prose before the JSON cannot hide it.
 * A candidate that does not parse is skipped one brace at a time.
 */
function completeObjects(text: string): string[] {
  const chunks: string[] = [];
  let index = text.indexOf("{");
  while (index >= 0) {
    const end = balancedEnd(text, index);
    if (end !== undefined && parses(text.slice(index, end + 1))) {
      chunks.push(text.slice(index, end + 1));
      index = text.indexOf("{", end + 1);
    } else {
      index = text.indexOf("{", index + 1);
    }
  }
  return chunks;
}

function parses(chunk: string): boolean {
  try {
    JSON.parse(chunk);
    return true;
  } catch {
    return false;
  }
}

function balancedEnd(text: string, start: number): number | undefined {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const character = text[index];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (character === "\\" && inString) {
      escaped = true;
      continue;
    }
    if (character === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (character === "{") depth += 1;
    else if (character === "}") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return undefined;
}
