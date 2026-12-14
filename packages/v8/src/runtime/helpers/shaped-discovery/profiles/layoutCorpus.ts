import { createShapedDiscoveryProfile } from "../factory";

/**
 * Layout / corpus / case-folder migration asks — seed the observed tree
 * (cases/, starters/, catalog/, docs) before inventing package moves.
 */
export const layoutCorpusDiscoveryProfile = createShapedDiscoveryProfile({
  id: "layout_corpus",
  priority: 18,
  strongPatterns: [
    /\b(?:folder\s+structure|directory\s+layout|layout\s+migration|canonical\s+layout|case\s*\/\s*folder|case\s+folder)\b/i,
    /\b(?:starters?|suites?|catalog|task\.ya?ml|authoring)\b/i,
    /\b(?:migrate|rewrite).{0,60}\b(?:folder|layout|cases?|structure)\b/i,
    /\bcases\//i,
    /\bcase:(?:new|validate|dry-run)\b/i,
  ],
  weakPatterns: [
    /\b(?:ecosystem|category|family|slug|scaffold|fixtures?|cases?)\b/i,
    /\b(?:packages\/runner|packages\/schema|packages\/checks)\b/i,
  ],
  pathScoreRules: [
    { pattern: /(?:^|\/)cases\//i, score: 100 },
    { pattern: /(?:^|\/)starters\//i, score: 95 },
    { pattern: /(?:^|\/)catalog\//i, score: 90 },
    { pattern: /(?:^|\/)docs\/AUTHORING\.md$/i, score: 90 },
    { pattern: /(?:^|\/)docs\/CHECKS\.md$/i, score: 85 },
    { pattern: /(?:^|\/)packages\/runner\//i, score: 80 },
    { pattern: /(?:^|\/)packages\/schema\//i, score: 70 },
    { pattern: /(?:^|\/)packages\/checks\//i, score: 70 },
    { pattern: /(?:^|\/)scripts\//i, score: 60 },
    { pattern: /(?:^|\/)pnpm-workspace\.ya?ml$/i, score: 55 },
  ],
  pathDemotionRules: [
    { pattern: /(?:^|\/)node_modules\//i, score: -100 },
    { pattern: /(?:^|\/)\.mitii\//i, score: -80 },
  ],
  includeDefaultDocsDemotion: false,
  globPatterns: [
    "cases/**/task.yaml",
    "starters/**/package.json",
    "catalog/catalog.json",
    "docs/AUTHORING.md",
    "docs/CHECKS.md",
    "packages/runner/src/paths.js",
    "packages/runner/src/loader.js",
    "packages/runner/src/catalog.js",
    "pnpm-workspace.yaml",
  ],
  maxGlobPatterns: 5,
  searchQueries: [
    "discoverTasks",
    "case:validate",
    "normalizeStarterId",
    "atomic/frontend",
  ],
  maxSearchQueries: 2,
  minSeedScore: 40,
  maxSeeds: 12,
  preferredPathsLabel:
    "Preferred layout/corpus paths (observed cases/starters/catalog first):",
  discoverySystemHint:
    "For layout/case-folder asks, inventory the observed on-disk tree (cases/, starters/, catalog/, packages/{schema,checks,runner}) before proposing moves. Do not invent a new packages/* package or cases/<id>/ shape dig did not show.",
});
