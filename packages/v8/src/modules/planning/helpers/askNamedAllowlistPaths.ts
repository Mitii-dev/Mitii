import type { PlanningParsedInput } from "../contracts";
import { askNamesPath } from "./DiscoveryEvidenceReasons";

const FILE_LIKE_PATH =
  /(?:^|[\s`'"(\[])((?:[\w@.+-]+\/)*[\w@+-][\w@.+-]*\.[A-Za-z][A-Za-z0-9]{0,15})(?=\.?(?:$|[\s`'")\],;:!?]))/g;

/** Paths the ask named, including README → README.md. */
export function askNamedAllowlistPaths(input: PlanningParsedInput): string[] {
  const found: string[] = [];
  const query = input.query;
  for (const match of query.matchAll(FILE_LIKE_PATH)) {
    const raw = match[1]?.trim();
    if (raw) found.push(raw.replace(/^\.\//, ""));
  }
  if (/\breadme\b/i.test(query)) found.push("README.md");
  for (const target of input.evidence.targets) {
    if (target.explicit && askNamesPath(query, target.value)) {
      found.push(target.value);
    }
  }
  for (const target of input.discoveryBrief?.targets ?? []) {
    if (askNamesPath(query, target.value)) found.push(target.value);
  }
  return [...new Set(found.map((path) => path.trim()).filter(Boolean))];
}
