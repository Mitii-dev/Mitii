/**
 * Read the direction ballot object from a model reply. Tolerates fences,
 * `<think>` blocks, and prose around the JSON; prefers the last balanced
 * object that names `primaryTaskIntent`.
 */
export function parseBallotJson(text: string): unknown {
  const cleaned = text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]?.trim();
  const source = fenced ?? cleaned;
  try {
    return JSON.parse(source) as unknown;
  } catch {
    // fall through to balanced-object scan
  }
  const objects = balancedObjects(source);
  const parsed: unknown[] = [];
  for (const chunk of objects) {
    try {
      parsed.push(JSON.parse(chunk) as unknown);
    } catch {
      // skip a broken candidate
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

function balancedObjects(text: string): string[] {
  const chunks: string[] = [];
  let start = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = 0; index < text.length; index += 1) {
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
    if (character === "{") {
      if (depth === 0) start = index;
      depth += 1;
    } else if (character === "}" && depth > 0) {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        chunks.push(text.slice(start, index + 1));
        start = -1;
      }
    }
  }
  return chunks;
}
