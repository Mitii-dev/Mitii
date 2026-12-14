/**
 * Collect object field names that source excerpts already emit.
 */
export function extractRecordFields(excerpt: string): string[] {
  const fields: string[] = [];
  const seen = new Set<string>();
  const key = /(?:^|[\s,{])([A-Za-z_][\w]*)\s*:/gm;
  for (const match of excerpt.matchAll(key)) {
    add(match[1] ?? "");
    if (fields.length >= 32) return fields;
  }
  const shorthand = /\{([^{}]{1,400})\}/g;
  for (const match of excerpt.matchAll(shorthand)) {
    for (const part of (match[1] ?? "").split(",")) {
      const name = part.trim().split(/\s*[:=]/)[0]?.trim() ?? "";
      if (/^[A-Za-z_][\w]*$/.test(name)) add(name);
      if (fields.length >= 32) return fields;
    }
  }
  return fields;

  function add(name: string): void {
    if (!name || seen.has(name) || RESERVED.has(name)) return;
    seen.add(name);
    fields.push(name);
  }
}

const RESERVED = new Set([
  "if",
  "for",
  "while",
  "switch",
  "case",
  "return",
  "function",
  "const",
  "let",
  "var",
  "import",
  "export",
  "from",
  "type",
  "interface",
]);
