export type SampledRecord = {
  path: string;
  fields: Record<string, string>;
};

const FIELD =
  /(?:^|\n)\s*["']?([A-Za-z_][\w]*)["']?\s*:\s*["']?([^"',\n}\[]{1,120})["']?/g;
const ARRAY_FIELD =
  /(?:^|\n)\s*["']?([A-Za-z_][\w]*)["']?\s*:\s*\[([^\]]{0,200})\]/g;
const DATA_FILE = /\.(?:ya?ml|json|toml)$/i;

/**
 * Sample concrete field values from record-like excerpts.
 */
export function sampleRecordValues(
  filesRead: readonly { path: string; excerpt?: string }[],
): SampledRecord[] {
  const records: SampledRecord[] = [];
  const ordered = [
    ...filesRead.filter((file) => DATA_FILE.test(file.path)),
    ...filesRead.filter((file) => !DATA_FILE.test(file.path)),
  ];
  for (const file of ordered) {
    if (/(?:^|\/)package\.json$/i.test(file.path)) continue;
    const excerpt = file.excerpt?.trim();
    if (!excerpt) continue;
    const fields: Record<string, string> = {};
    for (const match of excerpt.matchAll(ARRAY_FIELD)) {
      const key = match[1] ?? "";
      const value = (match[2] ?? "").replace(/["']/g, "").trim();
      if (!key || !value || fields[key]) continue;
      fields[key] = value.slice(0, 120);
    }
    for (const match of excerpt.matchAll(FIELD)) {
      const key = match[1] ?? "";
      const value = (match[2] ?? "").trim().replace(/["']$/g, "");
      if (!key || !value || fields[key]) continue;
      if (/^(true|false|null)$/i.test(value)) continue;
      fields[key] = value.slice(0, 120);
      if (Object.keys(fields).length >= 16) break;
    }
    if (Object.keys(fields).length < 2) continue;
    records.push({ path: file.path, fields });
    if (records.length >= 12) break;
  }
  return records;
}
