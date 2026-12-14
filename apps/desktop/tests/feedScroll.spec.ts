import { describe, expect, it } from 'vitest';

import {
  FOLLOW_THRESHOLD_PX,
  isFollowingEnd,
} from '../src/renderer/chat/feedScroll.js';

const view = (scrollTop: number) => ({
  scrollTop,
  clientHeight: 500,
  scrollHeight: 2000,
});

describe('isFollowingEnd', () => {
  it('follows when the viewport shows the end', () => {
    expect(isFollowingEnd(view(1500))).toBe(true);
  });

  it('tolerates a small gap at the end', () => {
    expect(isFollowingEnd(view(1500 - FOLLOW_THRESHOLD_PX))).toBe(true);
  });

  it('releases once the reader scrolls up past the threshold', () => {
    expect(isFollowingEnd(view(1500 - FOLLOW_THRESHOLD_PX - 1))).toBe(false);
    expect(isFollowingEnd(view(0))).toBe(false);
  });

  it('follows content shorter than the viewport', () => {
    expect(
      isFollowingEnd({ scrollTop: 0, clientHeight: 500, scrollHeight: 300 }),
    ).toBe(true);
  });
});
