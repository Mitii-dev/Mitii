/**
 * Closing-answer claims that only a passing verification can back: "verified",
 * "tests pass", "complete and working". Negated forms ("not verified",
 * "Verified: Failed via …") never count.
 */

export const CLOSEOUT_CLAIM_CORRECTED = "closeout_claim_corrected";

/** Start of the engine line that corrects an unbacked claim. */
export const CLOSEOUT_CLAIM_CORRECTION_PREFIX = "Not verified: the answer above says";

export type CloseoutClaimClass = "verified" | "tests_pass" | "complete_and_working";

export const CLOSEOUT_CLAIM_PATTERNS: readonly {
  claimClass: CloseoutClaimClass;
  pattern: RegExp;
}[] = [
  { claimClass: "verified", pattern: /\b(?:fully\s+|successfully\s+)?verified\b/gi },
  {
    claimClass: "tests_pass",
    pattern:
      /\b(?:all\s+)?(?:\d+\s*\/\s*\d+\s+|the\s+)?tests?\s+(?:now\s+|all\s+)?pass(?:es|ed|ing)?\b/gi,
  },
  {
    claimClass: "tests_pass",
    pattern: /\b(?:all\s+)?(?:tests|checks)\s+(?:are\s+)?(?:now\s+)?(?:green|passing)\b/gi,
  },
  {
    claimClass: "complete_and_working",
    pattern: /\bcomplete(?:d)?\s+and\s+(?:verified|working|tested)\b/gi,
  },
  {
    claimClass: "complete_and_working",
    pattern: /\b(?:fully\s+(?:working|functional)|works\s+(?:correctly|as\s+expected|end[-\s]to[-\s]end))\b/gi,
  },
  {
    claimClass: "complete_and_working",
    pattern: /\b(?:everything|it\s+all)\s+(?:is\s+|now\s+)*working\b/gi,
  },
  { claimClass: "complete_and_working", pattern: /\bnothing\s+left\s+(?:undone|to\s+do)\b/gi },
];

const NEGATION_BEFORE =
  /\b(?:not|no|never|cannot|without|nor|unable|failed\s+to|could\s+not|did\s+not)\b|n't\b/i;

/** A label such as `Verified: Failed via …` reports a non-pass. */
const NEGATIVE_LABEL_VALUE =
  /^\s*:\s*(?:fail(?:ed|s)?|not\b|no\b|none\b|n\/a\b|unverified|skipped|pending|blocked|[—-])/i;

export type CloseoutClaim = { claimClass: CloseoutClaimClass; phrase: string };

/** Non-negated claims in an answer, in text order, one per phrase. */
export function findCloseoutClaims(text: string): CloseoutClaim[] {
  const found: { index: number; claim: CloseoutClaim }[] = [];
  for (const { claimClass, pattern } of CLOSEOUT_CLAIM_PATTERNS) {
    for (const match of text.matchAll(new RegExp(pattern.source, pattern.flags))) {
      const index = match.index ?? 0;
      const clauseStart = Math.max(
        ...[".", "!", "?", "\n", ";"].map((mark) => text.lastIndexOf(mark, index - 1) + 1),
      );
      const before = text.slice(clauseStart, index);
      const after = text.slice(index + match[0].length, index + match[0].length + 24);
      if (NEGATION_BEFORE.test(before) || NEGATIVE_LABEL_VALUE.test(after)) continue;
      found.push({ index, claim: { claimClass, phrase: match[0].trim() } });
    }
  }
  return found.sort((a, b) => a.index - b.index).map((entry) => entry.claim);
}
