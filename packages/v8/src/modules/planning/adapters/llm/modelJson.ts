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
  const text = content.trim() || reasoning.trim();
  if (!text && !truncated) {
    throw new Error("model_returned_empty_text");
  }
  return { text, truncated };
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

  const arrays = extractJsonArrays(stripped);
  for (let index = arrays.length - 1; index >= 0; index -= 1) {
    try {
      const parsed = JSON.parse(arrays[index]!) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) {
        return { steps: parsed };
      }
    } catch {
      // try next
    }
  }

  return parseLastJsonObject(stripped);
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
