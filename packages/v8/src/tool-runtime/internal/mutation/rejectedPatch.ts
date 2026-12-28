import { stripJsNoiseForBracketScan } from "./applyStructuredPatch";
import { MutationError } from "./types";
import type { StructuredPatch } from "./types";

/** Characters of oldText / newText kept when a rejected patch is described. */
export const REJECTED_PATCH_HEAD_CHARS = 160;

export interface RejectedPatchHead {
  /** 1-based position of the patch in the call. */
  index: number;
  of: number;
  path: string;
  /** 1-based line in the current file where oldText starts, when found. */
  line?: number;
  oldTextHead: string;
  newTextHead: string;
}

const BRACKETS = [
  ["{", "}"],
  ["(", ")"],
  ["[", "]"],
] as const;

/**
 * Name the patch a mutation failure came from: its position in the call, the
 * line it touched, the heads of its oldText/newText and, for a syntax
 * rejection, the bracket balance the hunk itself changes.
 */
export function attachRejectedPatch(
  error: unknown,
  params: {
    index: number;
    total: number;
    path: string;
    patch: Pick<StructuredPatch, "oldText" | "newText">;
    currentContent: string | undefined;
  },
): unknown {
  if (!(error instanceof MutationError)) return error;
  const line =
    params.currentContent === undefined
      ? undefined
      : lineOfOldText(params.currentContent, params.patch.oldText);
  const head: RejectedPatchHead = {
    index: params.index + 1,
    of: params.total,
    path: params.path,
    ...(line !== undefined ? { line } : {}),
    oldTextHead: params.patch.oldText.slice(0, REJECTED_PATCH_HEAD_CHARS),
    newTextHead: params.patch.newText.slice(0, REJECTED_PATCH_HEAD_CHARS),
  };
  const where = [
    params.total > 1 ? `patch ${head.index} of ${head.of}` : undefined,
    line !== undefined ? `line ${line}` : undefined,
  ].filter((part): part is string => part !== undefined);
  const hunk =
    error.reasonCode === "patch_syntax_invalid"
      ? hunkBracketChange(params.patch)
      : undefined;
  const [first = "", ...rest] = error.message.split("\n");
  const message = [
    `${first}${where.length > 0 ? ` [${where.join(", ")}]` : ""}${hunk ? ` ${hunk}` : ""}`,
    ...rest,
  ].join("\n");
  return new MutationError(error.reasonCode, message, {
    rejectedPatch: head,
    ...error.details,
  });
}

function lineOfOldText(content: string, oldText: string): number | undefined {
  if (oldText === "") return undefined;
  let at = content.indexOf(oldText);
  if (at < 0) {
    const firstLine = oldText.split("\n").find((part) => part.trim() !== "");
    if (!firstLine) return undefined;
    at = content.indexOf(firstLine.trim());
  }
  if (at < 0) return undefined;
  return content.slice(0, at).split("\n").length;
}

/** What the hunk does to bracket balance, or undefined when oldText and newText agree. */
export function hunkBracketChange(
  patch: Pick<StructuredPatch, "oldText" | "newText">,
): string | undefined {
  const before = stripJsNoiseForBracketScan(patch.oldText);
  const after = stripJsNoiseForBracketScan(patch.newText);
  const parts: string[] = [];
  for (const [open, close] of BRACKETS) {
    const delta = net(after, open, close) - net(before, open, close);
    if (delta > 0) parts.push(`${delta} unclosed "${open}" (or dropped "${close}")`);
    if (delta < 0) parts.push(`${-delta} extra "${close}" (or dropped "${open}")`);
  }
  return parts.length > 0
    ? `This hunk's newText, compared with its oldText, has ${parts.join(" and ")}.`
    : undefined;
}

function net(text: string, open: string, close: string): number {
  let count = 0;
  for (const char of text) {
    if (char === open) count += 1;
    else if (char === close) count -= 1;
  }
  return count;
}
