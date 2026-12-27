/**
 * Places assistant narration inside the activity timeline: each stretch of
 * answer text sits after the activity row it followed, one branch per line.
 */

import type { DesktopActivityItem } from '../../shared/activity.js';
import { LIVE_THINKING_ID } from './timelineThinking.js';

/** Answer text from `offset` on was written after activity row `afterId`. */
export interface NarrationAnchor {
  /** Last activity row id when the text began; null = before any activity. */
  afterId: string | null;
  offset: number;
}

export type TimelineEntry =
  | { kind: 'row'; item: DesktopActivityItem; index: number }
  | { kind: 'text'; id: string; text: string };

/**
 * Anchors after one paint. A new anchor starts whenever text grows after new
 * activity; a rewrite that drops streamed text clears them (text then sits at
 * the end of the timeline).
 */
export function nextNarrationAnchors(
  prevText: string,
  prevAnchors: NarrationAnchor[] | undefined,
  nextText: string,
  activity: readonly DesktopActivityItem[],
): NarrationAnchor[] | undefined {
  if (nextText === prevText) return prevAnchors;
  const lastId = activity[activity.length - 1]?.id ?? null;
  if (!prevText.trim()) {
    return nextText.trim() ? [{ afterId: lastId, offset: 0 }] : prevAnchors;
  }
  const kept = prevText.trimEnd();
  if (!nextText.startsWith(kept)) {
    // Trimmed tail (e.g. a stripped call-to-action): keep the anchors inside it.
    return kept.startsWith(nextText.trimEnd())
      ? prevAnchors?.filter((anchor) => anchor.offset < nextText.length)
      : undefined;
  }
  if (!prevAnchors?.length) return prevAnchors;
  const last = prevAnchors[prevAnchors.length - 1]!;
  if (last.afterId === lastId) return prevAnchors;
  return [...prevAnchors, { afterId: lastId, offset: kept.length }];
}

/**
 * Anchors for `${priorText}\n\n${addedText}` (a resumed turn). Prior text
 * without anchors sits after the prior activity.
 */
export function joinNarrationAnchors(
  prior: {
    text: string;
    anchors: NarrationAnchor[] | undefined;
    activity: readonly DesktopActivityItem[];
  },
  added: { text: string; anchors: NarrationAnchor[] | undefined },
): NarrationAnchor[] | undefined {
  if (!added.text.trim()) return prior.anchors;
  if (!prior.text) return added.anchors;
  if (!added.anchors?.length) return undefined;
  const priorAnchors = prior.anchors?.length
    ? prior.anchors
    : [{ afterId: prior.activity[prior.activity.length - 1]?.id ?? null, offset: 0 }];
  const shift = prior.text.length + 2;
  return [
    ...priorAnchors,
    ...added.anchors.map((anchor) => ({ ...anchor, offset: anchor.offset + shift })),
  ];
}

function isFence(line: string): boolean {
  return /^\s*(```|~~~)/.test(line);
}

function isTableLine(line: string): boolean {
  return /^\s*\|/.test(line);
}

/**
 * One branch per line. Code fences, tables, block quotes and indented
 * continuation lines stay with the line they belong to.
 */
export function splitNarrationBranches(text: string): string[] {
  const blocks: string[] = [];
  let current: string[] = [];
  let inFence = false;

  const close = () => {
    const block = current.join('\n').trim();
    if (block) blocks.push(block);
    current = [];
  };

  for (const line of text.split('\n')) {
    if (inFence) {
      current.push(line);
      if (isFence(line)) {
        inFence = false;
        close();
      }
      continue;
    }
    if (isFence(line)) {
      close();
      current.push(line);
      inFence = true;
      continue;
    }
    if (!line.trim()) {
      close();
      continue;
    }
    const prev = current[current.length - 1];
    const continues =
      prev !== undefined &&
      ((isTableLine(line) && isTableLine(prev)) ||
        (/^\s*>/.test(line) && /^\s*>/.test(prev)) ||
        /^\s{2,}\S/.test(line));
    if (!continues) close();
    current.push(line);
  }
  close();
  return blocks;
}

interface NarrationSegment {
  /** Row the text follows; undefined = end of the timeline. */
  afterId: string | null | undefined;
  text: string;
}

function validAnchors(
  anchors: NarrationAnchor[] | undefined,
  textLength: number,
): anchors is NarrationAnchor[] {
  if (!anchors?.length || anchors[0]!.offset !== 0) return false;
  return anchors.every(
    (anchor, i) =>
      anchor.offset <= textLength &&
      (i === 0 || anchor.offset >= anchors[i - 1]!.offset),
  );
}

/** Split points snap back to a line start so a shifted offset never cuts a word. */
function lineStart(text: string, offset: number): number {
  if (offset === 0 || offset >= text.length) return offset;
  if (text[offset - 1] === '\n' || text[offset] === '\n') return offset;
  return text.lastIndexOf('\n', offset - 1) + 1;
}

function narrationSegments(
  text: string,
  anchors: NarrationAnchor[] | undefined,
): NarrationSegment[] {
  if (!text.trim()) return [];
  if (!validAnchors(anchors, text.length)) return [{ afterId: undefined, text }];
  const starts = anchors.map((anchor) => lineStart(text, anchor.offset));
  return anchors.map((anchor, i) => ({
    afterId: anchor.afterId,
    text: text.slice(starts[i], starts[i + 1] ?? text.length),
  }));
}

/**
 * Timeline rows with narration branches woven in by time. Text whose row is
 * no longer shown (the timeline keeps only recent rows) stays in time order:
 * after the previous stretch, or above the first row. Text without anchors
 * lands at the end, above the live Brainstorming row.
 */
export function interleaveNarration(
  rows: readonly DesktopActivityItem[],
  text: string,
  anchors: NarrationAnchor[] | undefined,
): TimelineEntry[] {
  const byRow = new Map<string | null, TimelineEntry[]>();
  const trailing: TimelineEntry[] = [];
  const rowIds = new Set(rows.map((row) => row.id));
  let previousKey: string | null = null;

  narrationSegments(text, anchors).forEach((segment, segIndex) => {
    const entries = splitNarrationBranches(segment.text).map(
      (branch, i): TimelineEntry => ({
        kind: 'text',
        id: `narration-${segIndex}-${i}`,
        text: branch,
      }),
    );
    if (segment.afterId === undefined) {
      trailing.push(...entries);
      return;
    }
    const key =
      segment.afterId !== null && rowIds.has(segment.afterId)
        ? segment.afterId
        : previousKey;
    byRow.set(key, [...(byRow.get(key) ?? []), ...entries]);
    previousKey = key;
  });

  const out: TimelineEntry[] = [...(byRow.get(null) ?? [])];
  rows.forEach((item, index) => {
    if (item.id === LIVE_THINKING_ID) out.push(...trailing.splice(0));
    out.push({ kind: 'row', item, index });
    out.push(...(byRow.get(item.id) ?? []));
  });
  out.push(...trailing);
  return out;
}
