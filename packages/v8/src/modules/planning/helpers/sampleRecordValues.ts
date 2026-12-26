export type SampledRecord = {
  path: string;
  fields: Record<string, string>;
};

const FIELD =
  /(?:^|\n)\s*["']?([A-Za-z_][\w]*)["']?\s*:\s*["']?([^"',\n}\[]{1,120})["']?/g;
const ARRAY_FIELD =
  /(?:^|\n)\s*["']?([A-Za-z_][\w]*)["']?\s*:\s*\[([^\]]{0,200})\]/g;
const DATA_FILE = /\.(?:ya?ml|json|toml)$/i;
const LOCKFILE =
  /(?:^|\/)(?:package-lock\.json|pnpm-lock\.yaml|yarn\.lock|composer\.lock|Cargo\.lock)$/i;
const TYPE_VALUE =
  /^(?:string|number|boolean|unknown|any|never|void|object|null|undefined)(?:\[\])?[;,]?$/i;

/**
 * Sample concrete field values from record-like excerpts.
 * Data files only. Lockfiles and type annotations are not record values.
 */
export function sampleRecordValues(
  filesRead: readonly { path: string; excerpt?: string }[],
): SampledRecord[] {
  const records: SampledRecord[] = [];
  for (const file of filesRead.filter((item) => DATA_FILE.test(item.path))) {
    if (/(?:^|\/)package\.json$/i.test(file.path)) continue;
    if (LOCKFILE.test(file.path)) continue;
    const excerpt = file.excerpt?.trim();
    if (!excerpt) continue;
    const fields: Record<string, string> = {};
    for (const match of excerpt.matchAll(ARRAY_FIELD)) {
      const key = match[1] ?? "";
      const value = (match[2] ?? "").replace(/["']/g, "").trim();
      if (!key || !value || fields[key] || isTypeLikeValue(value)) continue;
      fields[key] = value.slice(0, 120);
    }
    for (const match of excerpt.matchAll(FIELD)) {
      const key = match[1] ?? "";
      const value = (match[2] ?? "").trim().replace(/["']$/g, "");
      if (!key || !value || fields[key]) continue;
      if (/^(true|false|null)$/i.test(value) || isTypeLikeValue(value)) continue;
      fields[key] = value.slice(0, 120);
      if (Object.keys(fields).length >= 16) break;
    }
    if (Object.keys(fields).length < 2) continue;
    records.push({ path: file.path, fields });
    if (records.length >= 12) break;
  }
  return records;
}

function isTypeLikeValue(value: string): boolean {
  return TYPE_VALUE.test(value.replace(/\s+/g, ""));
}
