import { isDurableUserStatement } from "../../rules/durableStatements";

export interface ExtractedUserFact {
  content: string;
  type: "preference" | "workflow" | "fact";
  claimKey: string;
  pinned: true;
  tags: string[];
}

/** Extract told-once user facts from an explicit remember or durable statement. */
export function extractUserFacts(message: string): ExtractedUserFact[] {
  if (!isDurableUserStatement(message)) {
    return [];
  }
  const content = message.trim().replace(/\s+/g, " ");
  const lower = content.toLowerCase();
  if (/\blogs?\b/.test(lower) || /\bcurrent run\b/.test(lower) || /\bplans?\b/.test(lower)) {
    const name = /\blogs?\b/.test(lower)
      ? "logs"
      : /\bplans?\b/.test(lower)
        ? "plans"
        : "current-run";
    return [
      {
        content,
        type: "workflow",
        claimKey: `loc:${name}`,
        pinned: true,
        tags: ["user_taught", "operating_map"],
      },
    ];
  }
  if (/\bnever\b/.test(lower) || /\balways\b/.test(lower)) {
    return [
      {
        content,
        type: "preference",
        claimKey: `rule:${slug(content)}`,
        pinned: true,
        tags: ["user_taught", "constraint"],
      },
    ];
  }
  return [
    {
      content,
      type: "preference",
      claimKey: `pref:${slug(content)}`,
      pinned: true,
      tags: ["user_taught"],
    },
  ];
}

function slug(content: string): string {
  return content
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
}
