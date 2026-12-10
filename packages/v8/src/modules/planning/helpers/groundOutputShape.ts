import { bindIdentityValues } from "./bindIdentityValues";
import { sampleRecordValues } from "./sampleRecordValues";

const TEXT_FIELDS = [
  "title",
  "starter",
  "family",
  "difficulty",
  "language",
  "path",
  "summary",
  "ecosystem",
  "category",
  "framework",
  "topic",
  "slug",
] as const;

/**
 * Replace invented identity examples with values sampled from records.
 */
export function groundOutputShape(
  outputShape: string | undefined,
  filesRead: readonly { path: string; excerpt?: string }[],
): string | undefined {
  if (!outputShape?.trim()) return outputShape;
  const identities = bindIdentityValues(filesRead);
  const records = sampleRecordValues(filesRead);
  if (identities.length === 0 && records.length === 0) return outputShape;

  let grounded = outputShape;
  const ids = identities
    .filter((item) => item.field === "id")
    .map((item) => item.value);
  const runIds = identities
    .filter((item) => item.field === "runId")
    .map((item) => item.value);
  grounded = replaceUnknown(grounded, "id", ids);
  grounded = replaceUnknown(grounded, "runId", runIds.length > 0 ? runIds : ids);

  for (const field of TEXT_FIELDS) {
    const observed = records
      .map((record) => record.fields[field])
      .filter((value): value is string => Boolean(value));
    grounded = replaceUnknown(grounded, field, observed);
  }

  const tags = records
    .map((record) => record.fields.tags)
    .filter((value): value is string => Boolean(value));
  grounded = replaceTagArray(grounded, tags);
  return grounded.slice(0, 4_000);
}

function replaceUnknown(
  text: string,
  field: string,
  observed: readonly string[],
): string {
  if (observed.length === 0) return text;
  const known = new Set(observed);
  let index = 0;
  const nextValue = () => {
    const next = observed[Math.min(index, observed.length - 1)] ?? "";
    index += 1;
    return next;
  };
  const quoted = new RegExp(`("${field}"\\s*:\\s*")([^"]+)(")`, "g");
  let grounded = text.replace(
    quoted,
    (full, prefix: string, value: string, suffix: string) => {
      if (known.has(value)) return full;
      return `${prefix}${nextValue()}${suffix}`;
    },
  );
  const bare = new RegExp(`("${field}"\\s*:\\s*)([A-Za-z_][\\w.<>|-]*)`, "g");
  grounded = grounded.replace(bare, (full, prefix: string, value: string) => {
    if (known.has(value)) return full;
    if (!isPlaceholder(value) && !/^[A-Za-z_][\w.]*$/.test(value)) return full;
    return `${prefix}"${nextValue()}"`;
  });
  return grounded;
}

function replaceTagArray(text: string, observed: readonly string[]): string {
  if (observed.length === 0) return text;
  const first = observed[0] ?? "";
  const rendered = `[${first
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => `"${item}"`)
    .join(", ")}]`;
  return text.replace(/("tags"\s*:\s*)\[[^\]]*\]/g, (full, prefix: string) => {
    if (full.includes(first.split(",")[0]?.trim() ?? "\u0000")) return full;
    return `${prefix}${rendered}`;
  });
}

function isPlaceholder(value: string): boolean {
  return (
    value.includes("<") ||
    value.includes(">") ||
    value.includes(".") ||
    value.includes("|") ||
    /^[a-z][A-Za-z0-9]*$/.test(value)
  );
}
