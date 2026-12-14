import type { DiscoveryFileRef, DiscoveryListing } from "../contracts";
import { extractDeclaredCommands } from "./extractDeclaredCommands";
import { extractIdentityFields } from "./extractIdentityFields";
import { extractPackageScripts } from "./extractPackageScripts";
import { extractRecordFields } from "./extractRecordFields";
import { listObservedTests } from "./listObservedTests";
import { bindIdentityValues } from "./bindIdentityValues";
import { sampleRecordValues } from "./sampleRecordValues";
import { inventoryObservedCorpus } from "./inventoryObservedCorpus";
import { extractImportPaths } from "./extractImportPaths";
import { extractDeclaredSymbols } from "./extractDeclaredSymbols";
import { extractCommandBehavior } from "./extractCommandBehavior";

/**
 * Turn captured excerpts into short facts the draft can cite.
 */
export function collectObservedFacts(params: {
  filesRead: readonly DiscoveryFileRef[];
  listings?: readonly DiscoveryListing[];
  searchHits?: readonly { path: string }[];
}): string[] {
  const facts: string[] = [];
  const push = (fact: string) => {
    const text = fact.trim().slice(0, 300);
    if (text && !facts.includes(text) && facts.length < 40) facts.push(text);
  };

  for (const identity of bindIdentityValues(params.filesRead).slice(0, 8)) {
    push(`${identity.path} ${identity.field}=${identity.value}`);
  }
  for (const record of sampleRecordValues(params.filesRead).slice(0, 8)) {
    const pairs = Object.entries(record.fields)
      .slice(0, 8)
      .map(([key, value]) => `${key}=${value}`)
      .join(", ");
    push(`${record.path} sample: ${pairs}`);
  }
  for (const fact of inventoryObservedCorpus(params)) push(fact);

  for (const file of params.filesRead) {
    const excerpt = file.excerpt?.trim();
    if (!excerpt) continue;
    if (file.truncated) {
      push(`${file.path} was truncated before the end of the file.`);
    }
    for (const fact of extractCommandBehavior(file.path, excerpt)) push(fact);
    if (file.symbols && file.symbols.length > 0) {
      push(
        `${file.path} declares symbols: ${file.symbols
          .filter((name) => name.length >= 3)
          .slice(0, 8)
          .join(", ")}`,
      );
    }
  }

  for (const file of params.filesRead) {
    const excerpt = file.excerpt?.trim();
    if (!excerpt) continue;
    for (const script of extractPackageScripts(file.path, excerpt)) {
      push(
        `${script.manifestPath} declares script ${script.name}: ${script.command}`,
      );
    }
    const declared = extractDeclaredCommands(excerpt);
    if (declared.commands.length > 0) {
      push(`${file.path} declares commands: ${declared.commands.join(", ")}`);
    }
    if (declared.flags.length > 0) {
      push(`${file.path} declares flags: ${declared.flags.join(", ")}`);
    }
    const fields = extractRecordFields(excerpt);
    if (fields.length >= 3) {
      push(`${file.path} emits fields: ${fields.slice(0, 16).join(", ")}`);
      const identity = extractIdentityFields(fields);
      if (identity.length > 0) {
        push(`${file.path} identity fields: ${identity.join(", ")}`);
      }
    }
    const symbols = extractDeclaredSymbols(excerpt);
    if (symbols.length > 0) {
      push(`${file.path} declares symbols: ${symbols.slice(0, 8).join(", ")}`);
    }
    const imports = extractImportPaths(file.path, excerpt);
    if (imports.length > 0) {
      push(`${file.path} imports: ${imports.slice(0, 8).join(", ")}`);
    }
  }

  const tests = listObservedTests({
    filesRead: params.filesRead,
    listings: params.listings,
    searchHits: params.searchHits,
  });
  if (tests.length > 0) {
    push(`Observed tests: ${tests.join(", ")}`);
  }
  for (const listing of params.listings ?? []) {
    if (listing.entries.length === 0) continue;
    push(
      `Listed ${listing.path}: ${listing.entries.slice(0, 16).join(", ")}`,
    );
  }
  return facts;
}
