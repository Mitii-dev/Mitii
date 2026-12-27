import { describe, expect, it } from 'vitest';

import type { DesktopActivityItem } from '../src/shared/activity.js';
import {
  interleaveNarration,
  joinNarrationAnchors,
  nextNarrationAnchors,
  splitNarrationBranches,
  type NarrationAnchor,
  type TimelineEntry,
} from '../src/renderer/chat/narration.js';
import { LIVE_THINKING_ID } from '../src/renderer/chat/timelineThinking.js';

function row(id: string): DesktopActivityItem {
  return { id, at: 1, kind: 'tool', title: id, status: 'done' };
}

function shape(entries: TimelineEntry[]): string[] {
  return entries.map((entry) =>
    entry.kind === 'row' ? `row:${entry.item.id}` : `text:${entry.text}`,
  );
}

describe('splitNarrationBranches', () => {
  it('gives each line its own branch', () => {
    expect(splitNarrationBranches('First line.\nSecond line.\n\nThird.')).toEqual([
      'First line.',
      'Second line.',
      'Third.',
    ]);
  });

  it('keeps fences, tables, quotes and indented lines together', () => {
    const text = [
      'Intro',
      '```ts',
      'const a = 1;',
      '',
      'const b = 2;',
      '```',
      '| a | b |',
      '|---|---|',
      '| 1 | 2 |',
      '> quoted',
      '> more',
      '- item',
      '  nested detail',
    ].join('\n');
    expect(splitNarrationBranches(text)).toEqual([
      'Intro',
      '```ts\nconst a = 1;\n\nconst b = 2;\n```',
      '| a | b |\n|---|---|\n| 1 | 2 |',
      '> quoted\n> more',
      '- item\n  nested detail',
    ]);
  });

  it('keeps an unclosed streaming fence as one branch', () => {
    expect(splitNarrationBranches('Look:\n```js\nfoo()\nbar(')).toEqual([
      'Look:',
      '```js\nfoo()\nbar(',
    ]);
  });

  it('is empty for blank text', () => {
    expect(splitNarrationBranches(' \n\n ')).toEqual([]);
  });
});

describe('nextNarrationAnchors', () => {
  it('anchors the first text after the last activity row', () => {
    expect(nextNarrationAnchors('', undefined, 'Hi', [row('a')])).toEqual([
      { afterId: 'a', offset: 0 },
    ]);
    expect(nextNarrationAnchors('', undefined, 'Hi', [])).toEqual([
      { afterId: null, offset: 0 },
    ]);
  });

  it('keeps anchors while text grows with no new activity', () => {
    const anchors: NarrationAnchor[] = [{ afterId: 'a', offset: 0 }];
    expect(nextNarrationAnchors('Hi', anchors, 'Hi there', [row('a')])).toBe(anchors);
  });

  it('starts a new anchor when text resumes after new activity', () => {
    const anchors: NarrationAnchor[] = [{ afterId: 'a', offset: 0 }];
    expect(
      nextNarrationAnchors('Reading.  ', anchors, 'Reading.\n\nDone.', [row('a'), row('b')]),
    ).toEqual([
      { afterId: 'a', offset: 0 },
      { afterId: 'b', offset: 'Reading.'.length },
    ]);
  });

  it('keeps anchors inside a trimmed tail and clears them on a rewrite', () => {
    const anchors: NarrationAnchor[] = [
      { afterId: 'a', offset: 0 },
      { afterId: 'b', offset: 10 },
    ];
    expect(nextNarrationAnchors('0123456789 tail', anchors, '0123456', [row('b')])).toEqual([
      { afterId: 'a', offset: 0 },
    ]);
    expect(nextNarrationAnchors('old text', anchors, 'new text', [row('b')])).toBeUndefined();
  });
});

describe('joinNarrationAnchors', () => {
  it('shifts resumed anchors past the prior text', () => {
    expect(
      joinNarrationAnchors(
        { text: 'Before', anchors: [{ afterId: 'a', offset: 0 }], activity: [row('a')] },
        { text: 'After', anchors: [{ afterId: 'b', offset: 0 }] },
      ),
    ).toEqual([
      { afterId: 'a', offset: 0 },
      { afterId: 'b', offset: 'Before'.length + 2 },
    ]);
  });

  it('anchors unanchored prior text after the prior activity', () => {
    expect(
      joinNarrationAnchors(
        { text: 'Old', anchors: undefined, activity: [row('a'), row('z')] },
        { text: 'New', anchors: [{ afterId: 'b', offset: 0 }] },
      ),
    ).toEqual([
      { afterId: 'z', offset: 0 },
      { afterId: 'b', offset: 5 },
    ]);
  });
});

describe('interleaveNarration', () => {
  it('puts each stretch of text after the row it followed', () => {
    const text = 'Looking around.\n\nFound it.\nFixing now.';
    const anchors: NarrationAnchor[] = [
      { afterId: null, offset: 0 },
      { afterId: 'b', offset: 'Looking around.'.length },
    ];
    expect(shape(interleaveNarration([row('a'), row('b'), row('c')], text, anchors))).toEqual([
      'text:Looking around.',
      'row:a',
      'row:b',
      'text:Found it.',
      'text:Fixing now.',
      'row:c',
    ]);
  });

  it('keeps the live Brainstorming row below the text', () => {
    const rows = [row('a'), { ...row(LIVE_THINKING_ID), kind: 'thinking' as const }];
    expect(
      shape(interleaveNarration(rows, 'Working on it.', [{ afterId: 'a', offset: 0 }])),
    ).toEqual(['row:a', 'text:Working on it.', `row:${LIVE_THINKING_ID}`]);
  });

  it('puts text with missing or invalid anchors at the end, above the live row', () => {
    const rows = [row('a'), { ...row(LIVE_THINKING_ID), kind: 'thinking' as const }];
    expect(shape(interleaveNarration(rows, 'Answer', undefined))).toEqual([
      'row:a',
      'text:Answer',
      `row:${LIVE_THINKING_ID}`,
    ]);
    expect(
      shape(interleaveNarration([row('a')], 'Short', [{ afterId: 'a', offset: 0 }, { afterId: 'a', offset: 99 }])),
    ).toEqual(['row:a', 'text:Short']);
  });

  it('keeps text of trimmed-off rows in time order instead of piling it at the end', () => {
    // The timeline keeps only recent rows, so early anchors point at rows that are gone.
    const text = 'Old one.\n\nOld two.\n\nRecent.\n\nNewest.';
    const anchors: NarrationAnchor[] = [
      { afterId: 'dropped-1', offset: 0 },
      { afterId: 'dropped-2', offset: 'Old one.'.length },
      { afterId: 'b', offset: 'Old one.\n\nOld two.'.length },
      { afterId: 'c', offset: 'Old one.\n\nOld two.\n\nRecent.'.length },
    ];
    const rows = [
      row('a'),
      row('b'),
      row('c'),
      { ...row(LIVE_THINKING_ID), kind: 'thinking' as const },
    ];
    expect(shape(interleaveNarration(rows, text, anchors))).toEqual([
      'text:Old one.',
      'text:Old two.',
      'row:a',
      'row:b',
      'text:Recent.',
      'row:c',
      'text:Newest.',
      `row:${LIVE_THINKING_ID}`,
    ]);
  });

  it('keeps a stretch whose row is hidden after the previous stretch', () => {
    const text = 'First.\n\nSecond.';
    const anchors: NarrationAnchor[] = [
      { afterId: 'a', offset: 0 },
      { afterId: 'hidden', offset: 'First.'.length },
    ];
    expect(shape(interleaveNarration([row('a'), row('b')], text, anchors))).toEqual([
      'row:a',
      'text:First.',
      'text:Second.',
      'row:b',
    ]);
  });

  it('snaps a shifted split point back to the line start', () => {
    const text = 'Alpha\nBeta gamma';
    const anchors: NarrationAnchor[] = [
      { afterId: 'a', offset: 0 },
      { afterId: 'b', offset: 'Alpha\nBe'.length },
    ];
    expect(shape(interleaveNarration([row('a'), row('b')], text, anchors))).toEqual([
      'row:a',
      'text:Alpha',
      'row:b',
      'text:Beta gamma',
    ]);
  });

  it('renders text alone when there is no activity', () => {
    expect(shape(interleaveNarration([], 'Hello', undefined))).toEqual(['text:Hello']);
    expect(interleaveNarration([], '  ', undefined)).toEqual([]);
  });
});
