import type { DiscoveryFileRef, DiscoveryListing } from "../contracts";
import { extractDeclaredCommands } from "./extractDeclaredCommands";
import { extractIdentityFields } from "./extractIdentityFields";
import { extractPackageScripts } from "./extractPackageScripts";
import { extractRecordFields } from "./extractRecordFields";
import { listObservedTests } from "./listObservedTests";

/**
 * Turn captured excerpts into short facts the draft can cite.
 */
export function collectObservedFacts(params: {
  filesRead: readonly DiscoveryFileRef[];
  listings?: readonly DiscoveryListing[];
}): string[] {
  const facts: string[] = [];
  const push = (fact: string) => {
    const text = fact.trim().slice(0, 300);
    if (text && !facts.includes(text) && facts.length < 24) facts.push(text);
  };

  for (const file of params.filesRead) {
    const excerpt = file.excerpt?.trim();
    if (!excerpt) continue;
    if (file.truncated) {
      push(`${file.path} was truncated before the end of the file.`);
    }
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
  }

  const tests = listObservedTests({
    filesRead: params.filesRead,
    listings: params.listings,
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
