import { describe, expect, it } from 'vitest';

import {
  LIVE_THINKING_ID,
  liveTailStart,
  timelineRowsForPaint,
} from '../src/renderer/chat/timelineThinking.js';
import type { DesktopActivityItem, DesktopActivityKind } from '../src/shared/activity.js';

function rows(...kinds: DesktopActivityKind[]): DesktopActivityItem[] {
  return kinds.map((kind, i) => ({ id: `r${i}`, at: i, kind, title: kind, status: 'done' }));
}

describe('liveTailStart', () => {
  it('starts at the second-newest step and keeps bookkeeping in between', () => {
    const painted = timelineRowsForPaint(rows('tool', 'tool', 'tool', 'info'), true);
    const start = liveTailStart(painted);
    expect(start).toBe(2);
    expect(painted.slice(start).map((row) => row.id)).toEqual(['r2', 'r3', LIVE_THINKING_ID]);
  });

  it('counts warnings as steps', () => {
    expect(liveTailStart(rows('tool', 'warning', 'context', 'thinking'))).toBe(1);
  });

  it('starts at the only step when there is just one', () => {
    expect(liveTailStart(rows('info', 'decision', 'thinking'))).toBe(2);
  });

  it('falls back to the last rows when there are no steps', () => {
    expect(liveTailStart(rows('info', 'context', 'decision'))).toBe(1);
    expect(liveTailStart(rows('info'))).toBe(0);
    expect(liveTailStart([])).toBe(0);
  });
});
