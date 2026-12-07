/**
 * Render a validated LLM run summary for the host answer body.
 */

import type { RunSummaryOutput } from "../../../modules/run-summary";

function formatVerified(
  verified: Extract<RunSummaryOutput, { kind: "summary" }>["verified"],
): string {
  const counts: string[] = [];
  if (typeof verified.passed === "number") counts.push(`${verified.passed} passed`);
  if (typeof verified.failed === "number") counts.push(`${verified.failed} failed`);
  if (typeof verified.skipped === "number") {
    counts.push(`${verified.skipped} skipped`);
  }
  if (typeof verified.total === "number" && counts.length === 0) {
    counts.push(`${verified.total} tests`);
  }
  const countText = counts.length > 0 ? ` · ${counts.join(", ")}` : "";
  const command = verified.command?.trim()
    ? ` via \`${verified.command.trim()}\``
    : "";
  const note = verified.note?.trim() ? ` — ${verified.note.trim()}` : "";
  return `**${verified.status}**${countText}${command}${note}`;
}

export function formatRunSummaryMarkdown(
  summary: Extract<RunSummaryOutput, { kind: "summary" }>,
): string {
  const lines: string[] = ["## Summary", summary.headline.trim()];

  if (summary.whatChanged.length > 0) {
    lines.push("", "### What changed");
    for (const item of summary.whatChanged.slice(0, 8)) {
      lines.push(`- ${item.trim()}`);
    }
  }

  lines.push("", "### Verified", formatVerified(summary.verified));

  if (summary.blockers.length > 0) {
    lines.push("", "### Blockers");
    for (const item of summary.blockers.slice(0, 6)) {
      lines.push(`- ${item.trim()}`);
    }
  }

  if (summary.leftOpen.length > 0) {
    lines.push("", "### What's left");
    for (const item of summary.leftOpen.slice(0, 6)) {
      lines.push(`- ${item.trim()}`);
    }
  }

  if (summary.nextOffer?.trim()) {
    lines.push("", summary.nextOffer.trim());
  }

  return lines.join("\n").trim();
}

/** Prefer structured summary over leftover heuristics when both exist. */
export function mergeAnswerWithSummary(
  draft: string | undefined,
  summaryMarkdown: string | undefined,
): string | undefined {
  const summary = summaryMarkdown?.trim();
  if (!summary) return draft?.trim() || undefined;
  const body = draft?.trim();
  if (!body) return summary;
  // Drop brittle leftover appendages if the draft already ends with handoff noise.
  const cleaned = body
    .replace(
      /\n+Implementation of \*\*[^*]+\*\* is done\.[\s\S]*$/i,
      "",
    )
    .replace(
      /\n+Edits for \*\*[^*]+\*\* landed this turn[\s\S]*$/i,
      "",
    )
    .replace(/\n+Verification needs a fix when you are ready[\s\S]*$/i, "")
    .replace(/\n+Verification still needs attention[\s\S]*$/i, "")
    .trim();
  if (/^##\s+Summary\b/m.test(cleaned)) {
    return cleaned;
  }
  return `${cleaned}\n\n${summary}`;
}
