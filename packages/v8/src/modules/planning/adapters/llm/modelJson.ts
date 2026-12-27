import { modelEventSchema } from "../../../model-gateway";
import type { LlmPort, ModelRequest } from "../../../model-gateway";

export async function collectCompletionText(params: {
  llm: LlmPort;
  request: ModelRequest;
}): Promise<string> {
  const result = await collectCompletionTextAllowPartial(params);
  if (result.truncated) {
    throw new Error("model_output_truncated");
  }
  if (!result.text) {
    throw new Error("model_returned_empty_text");
  }
  return result.text;
}

/**
 * Like collectCompletionText but returns truncated content instead of throwing
 * on finishReason=length (Plan mode draft retry / partial parse).
 */
export async function collectCompletionTextAllowPartial(params: {
  llm: LlmPort;
  request: ModelRequest;
  /** Plan drafts must parse JSON from assistant content, never reasoning text. */
  contentOnly?: boolean;
}): Promise<{ text: string; truncated: boolean }> {
  let content = "";
  let reasoning = "";
  let finishReason: string | undefined;

  for await (const rawEvent of params.llm.complete(params.request)) {
    const event = modelEventSchema.parse(rawEvent);

    if (event.type === "failed" || event.type === "cancelled") {
      throw new Error(event.error.message);
    }
    if (event.type === "content_delta") {
      content += event.content;
    }
    if (event.type === "reasoning_delta") {
      reasoning += event.reasoning;
    }
    if (event.type === "completed") {
      finishReason = event.finishReason;
    }
  }

  const truncated = finishReason === "length";
  const text = params.contentOnly
    ? content.trim()
    : content.trim() || reasoning.trim();
  if (!text && !truncated) {
    throw new Error("model_returned_empty_text");
  }
  return { text, truncated };
}

/**
 * Plan JSON from assistant content only. Reasoning text is never a plan, so
 * an empty or failed answer yields undefined instead of throwing.
 */
export async function collectPlanJson(
  llm: LlmPort,
  request: ModelRequest,
): Promise<{ text: string; truncated: boolean } | undefined> {
  try {
    return await collectCompletionTextAllowPartial({
      llm,
      request,
      contentOnly: true,
    });
  } catch {
    return undefined;
  }
}

export function parseLastJsonObject(text: string): unknown {
  const objects = extractJsonObjects(text);
  let lastError: unknown;

  for (let index = objects.length - 1; index >= 0; index -= 1) {
    try {
      return JSON.parse(objects[index]!);
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

/**
 * Draft-oriented parse: prefer a top-level JSON array of steps, else the last
 * object. Prevents multi-step `[...]` drafts from collapsing to the final
 * `{...}` element (which is often a lone Verify row).
 */
export function parseDraftJson(text: string): unknown {
  const stripped = stripMarkdownFences(text);
  try {
    const direct = JSON.parse(stripped) as unknown;
    if (Array.isArray(direct)) {
      return { steps: direct };
    }
    if (direct && typeof direct === "object") {
      return direct;
    }
  } catch {
    // fall through to bracket extractors
  }

  const recovered = recoverTruncatedDraft(stripped);
  if (recovered) {
    return recovered;
  }

  const arrays = extractJsonArrays(stripped);
  for (let index = arrays.length - 1; index >= 0; index -= 1) {
    try {
      const parsed = JSON.parse(arrays[index]!) as unknown;
      if (
        Array.isArray(parsed) &&
        parsed.length > 0 &&
        looksLikeStepArray(parsed)
      ) {
        return { steps: parsed };
      }
    } catch {
      // try next
    }
  }

  return parseLastJsonObject(stripped);
}

function recoverTruncatedDraft(
  text: string,
): Record<string, unknown> | undefined {
  const steps: Record<string, unknown>[] = [];
  for (const chunk of extractCompleteObjects(text)) {
    try {
      const parsed = JSON.parse(chunk) as unknown;
      if (looksLikeDraftStep(parsed)) {
        steps.push(parsed);
      }
    } catch {
      // skip incomplete objects
    }
  }
  if (steps.length === 0) {
    return undefined;
  }
  const draft: Record<string, unknown> = { steps };
  const objective = text.match(/"objective"\s*:\s*"((?:\\.|[^"\\])*)"/);
  if (objective?.[1]) {
    try {
      draft.objective = JSON.parse(`"${objective[1]}"`);
    } catch {
      // omit a broken title; steps still recover
    }
  }
  const verificationCommands = recoverClosedStringArray(
    text,
    "verificationCommands",
  );
  if (verificationCommands && verificationCommands.length > 0) {
    draft.verificationCommands = verificationCommands;
  }
  return draft;
}

function recoverClosedStringArray(
  text: string,
  key: string,
): string[] | undefined {
  const match = new RegExp(`"${key}"\\s*:\\s*\\[`).exec(text);
  if (!match) {
    return undefined;
  }
  const start = match.index + match[0].length - 1;
  const arrays = extractJsonBrackets(text.slice(start), "[", "]");
  if (arrays.length === 0) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(arrays[0]!) as unknown;
    if (
      Array.isArray(parsed) &&
      parsed.every((item) => typeof item === "string")
    ) {
      return parsed;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function looksLikeStepArray(value: unknown[]): boolean {
  return value.every((item) => looksLikeDraftStep(item));
}

function looksLikeDraftStep(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const step = value as Record<string, unknown>;
  return (
    typeof step.intent === "string" ||
    typeof step.actionSummary === "string" ||
    typeof step.phaseHint === "string" ||
    typeof step.kind === "string" ||
    typeof step.title === "string"
  );
}

function stripMarkdownFences(response: string): string {
  const trimmed = response.trim();
  const fenced = trimmed.match(/^```(?:json|JSON)?\s*\n?([\s\S]*?)\n?```$/);
  return fenced?.[1]?.trim() ?? trimmed;
}

function extractJsonObjects(response: string): string[] {
  const objects = extractJsonBrackets(response, "{", "}");
  if (objects.length === 0) {
    throw new Error("model_returned_no_json_object");
  }
  return objects;
}

function extractJsonArrays(response: string): string[] {
  return extractJsonBrackets(response, "[", "]");
}

/** Complete `{...}` objects, including those nested in an unclosed parent. */
function extractCompleteObjects(response: string): string[] {
  const text = stripMarkdownFences(response);
  const chunks: string[] = [];
  const starts: number[] = [];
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
    if (inString) {
      continue;
    }
    if (character === "{") {
      starts.push(index);
      continue;
    }
    if (character !== "}") {
      continue;
    }
    const start = starts.pop();
    if (start !== undefined) {
      chunks.push(text.slice(start, index + 1));
    }
  }

  return chunks;
}

function extractJsonBrackets(
  response: string,
  open: "{" | "[",
  close: "}" | "]",
): string[] {
  const text = stripMarkdownFences(response);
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
    if (inString) {
      continue;
    }
    if (character === open) {
      if (depth === 0) {
        start = index;
      }
      depth += 1;
      continue;
    }
    if (character !== close) {
      continue;
    }
    depth -= 1;
    if (depth === 0 && start >= 0) {
      chunks.push(text.slice(start, index + 1));
      start = -1;
    }
    if (depth < 0) {
      break;
    }
  }

  return chunks;
}
