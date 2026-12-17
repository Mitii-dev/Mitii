import { describe, expect, it } from 'vitest';

import {
  MEMORY_CHARS_SOFT_MAX,
  MEMORY_ENTRY_SOFT_MAX,
  buildMemoryAnalytics,
} from '../src/renderer/settings/memoryAnalytics.js';

describe('buildMemoryAnalytics', () => {
  const now = Date.parse('2026-04-15T12:00:00.000Z');

  it('reports empty capacity bars', () => {
    expect(buildMemoryAnalytics([], now)).toEqual([
      {
        id: 'entries',
        label: 'Entries',
        valueLabel: `0 / ${MEMORY_ENTRY_SOFT_MAX}`,
        percent: 0,
        hint: 'Stored workspace memories',
      },
      {
        id: 'storage',
        label: 'Text size',
        valueLabel: `0 / ${MEMORY_CHARS_SOFT_MAX}`,
        percent: 0,
        hint: 'Total characters across all memories',
      },
      {
        id: 'fresh',
        label: 'Fresh (30d)',
        valueLabel: '0%',
        percent: 0,
        hint: 'Share of memories added in the last 30 days',
      },
    ]);
  });

  it('fills entry, storage, and freshness bars', () => {
    const bars = buildMemoryAnalytics(
      [
        { text: 'a'.repeat(1000), createdAt: '2026-04-10T00:00:00.000Z' },
        { text: 'old', createdAt: '2025-01-01T00:00:00.000Z' },
      ],
      now,
    );
    expect(bars[0]).toMatchObject({
      id: 'entries',
      valueLabel: `2 / ${MEMORY_ENTRY_SOFT_MAX}`,
      percent: 2,
    });
    expect(bars[1]?.valueLabel).toBe('1k / 32k');
    expect(bars[1]?.percent).toBe(3);
    expect(bars[2]).toMatchObject({ valueLabel: '50%', percent: 50 });
  });
});
