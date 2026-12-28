import { z } from "zod";

/** Note recorded when an array or object argument arrived as a JSON string. */
export const TOOL_ARGS_JSON_STRING_COERCED = "tool_args_json_string_coerced" as const;

/**
 * Models sometimes emit JSON where a schema-declared string is already an
 * object/array, an array or object is a JSON string (sometimes escaped one
 * level too many), or a boolean is the string "true"/"false". Coerce those
 * values before schema validation; validation still decides. When `notes` is
 * given, a JSON-string coercion appends `TOOL_ARGS_JSON_STRING_COERCED` once.
 */
export function coerceArgumentsToSchema(
  value: unknown,
  schema: z.ZodTypeAny,
  notes?: string[],
): unknown {
  const unwrapped = unwrapSchema(schema);

  if (unwrapped instanceof z.ZodString) {
    if (typeof value === "object" && value !== null) {
      try {
        return JSON.stringify(value);
      } catch {
        return value;
      }
    }
    return value;
  }

  if (unwrapped instanceof z.ZodBoolean) {
    if (typeof value === "string") {
      const lowered = value.trim().toLowerCase();
      if (lowered === "true") {
        return true;
      }
      if (lowered === "false") {
        return false;
      }
    }
    return value;
  }

  if (unwrapped instanceof z.ZodNumber) {
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed.length === 0) {
        return value;
      }
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
    return value;
  }

  if (unwrapped instanceof z.ZodArray) {
    const arrayValue = containerFromString(value, "array", notes);
    if (!Array.isArray(arrayValue)) {
      return value;
    }
    return arrayValue.map((item) =>
      coerceArgumentsToSchema(item, unwrapped.element, notes),
    );
  }

  if (unwrapped instanceof z.ZodObject) {
    const objectValue = containerFromString(value, "object", notes);
    if (!isPlainObject(objectValue)) {
      return value;
    }
    const shape = unwrapped.shape;
    const next: Record<string, unknown> = { ...objectValue };
    for (const [key, childSchema] of Object.entries(shape)) {
      if (!(key in next)) {
        continue;
      }
      next[key] = coerceArgumentsToSchema(next[key], childSchema as z.ZodTypeAny, notes);
    }
    return next;
  }

  if (unwrapped instanceof z.ZodDiscriminatedUnion) {
    const objectValue = containerFromString(value, "object", notes);
    if (!isPlainObject(objectValue)) {
      return value;
    }
    const option = unwrapped.optionsMap.get(objectValue[unwrapped.discriminator] as never);
    return option ? coerceArgumentsToSchema(objectValue, option, notes) : objectValue;
  }

  if (unwrapped instanceof z.ZodRecord) {
    if (!isPlainObject(value)) {
      return value;
    }
    const next: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      next[key] = coerceArgumentsToSchema(item, unwrapped.valueSchema, notes);
    }
    return next;
  }

  if (unwrapped instanceof z.ZodTuple) {
    if (!Array.isArray(value)) {
      return value;
    }
    return value.map((item, index) =>
      coerceArgumentsToSchema(item, unwrapped.items[index] ?? z.any(), notes),
    );
  }

  return value;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isKind(value: unknown, kind: "array" | "object"): boolean {
  return kind === "array" ? Array.isArray(value) : isPlainObject(value);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/**
 * The array/object a string encodes: plain JSON, JSON encoded twice
 * (`"[…]"`), or JSON with its quotes escaped once more (`[{\"a\":1}]`).
 * Anything else comes back unchanged.
 */
function containerFromString(
  value: unknown,
  kind: "array" | "object",
  notes: string[] | undefined,
): unknown {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (!trimmed) return value;
  let parsed = parseJson(trimmed);
  if (typeof parsed === "string") parsed = parseJson(parsed.trim());
  if (parsed === undefined && trimmed.includes('\\"')) {
    const literal = trimmed.replace(/\r/g, "\\r").replace(/\n/g, "\\n").replace(/\t/g, "\\t");
    const unescaped = parseJson(`"${literal}"`);
    if (typeof unescaped === "string") parsed = parseJson(unescaped);
  }
  if (!isKind(parsed, kind)) return value;
  if (notes && !notes.includes(TOOL_ARGS_JSON_STRING_COERCED)) {
    notes.push(TOOL_ARGS_JSON_STRING_COERCED);
  }
  return parsed;
}

function unwrapSchema(schema: z.ZodTypeAny): z.ZodTypeAny {
  let current = schema;
  while (true) {
    if (
      current instanceof z.ZodOptional ||
      current instanceof z.ZodNullable ||
      current instanceof z.ZodDefault ||
      current instanceof z.ZodCatch
    ) {
      current = current._def.innerType;
      continue;
    }
    if (current instanceof z.ZodEffects) {
      current = current._def.schema;
      continue;
    }
    if (current instanceof z.ZodBranded || current instanceof z.ZodReadonly) {
      const inner =
        (current._def as { type?: z.ZodTypeAny; innerType?: z.ZodTypeAny }).type ??
        (current._def as { innerType?: z.ZodTypeAny }).innerType;
      if (!inner) {
        return current;
      }
      current = inner;
      continue;
    }
    return current;
  }
}
