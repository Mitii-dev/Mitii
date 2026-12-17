/** Progress-bar analytics for the Memory settings page. */

export interface MemoryAnalyticsItem {
  text: string;
  createdAt: string | number | Date;
}

export interface MemoryAnalyticsBar {
  id: 'entries' | 'storage' | 'fresh';
  label: string;
  /** Short value on the right, e.g. `12 / 100`. */
  valueLabel: string;
  /** 0–100 fill percent. */
  percent: number;
  hint?: string;
}

/** Soft UI caps for capacity bars (not hard engine limits). */
export const MEMORY_ENTRY_SOFT_MAX = 100;
export const MEMORY_CHARS_SOFT_MAX = 32_000;
/** Memories newer than this count toward “fresh”. */
export const MEMORY_FRESH_MS = 30 * 24 * 60 * 60 * 1000;

function clampPercent(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 0;
  if (n >= 100) return 100;
  return Math.round(n);
}

function formatK(chars: number): string {
  const k = chars / 1000;
  if (k >= 10) return `${Math.round(k)}k`;
  const fixed = k.toFixed(1).replace(/\.0$/, '');
  return `${fixed}k`;
}

function createdMs(value: string | number | Date): number {
  const ms = value instanceof Date ? value.getTime() : Date.parse(String(value));
  return Number.isFinite(ms) ? ms : 0;
}

/** Build the three capacity bars shown above the memory list. */
export function buildMemoryAnalytics(
  memories: readonly MemoryAnalyticsItem[],
  now = Date.now(),
): MemoryAnalyticsBar[] {
  const count = memories.length;
  let chars = 0;
  let fresh = 0;
  const freshAfter = now - MEMORY_FRESH_MS;
  for (const item of memories) {
    chars += item.text.length;
    if (createdMs(item.createdAt) >= freshAfter) fresh += 1;
  }

  return [
    {
      id: 'entries',
      label: 'Entries',
      valueLabel: `${count} / ${MEMORY_ENTRY_SOFT_MAX}`,
      percent: clampPercent((count / MEMORY_ENTRY_SOFT_MAX) * 100),
      hint: 'Stored workspace memories',
    },
    {
      id: 'storage',
      label: 'Text size',
      valueLabel:
        chars >= 1000
          ? `${formatK(chars)} / ${MEMORY_CHARS_SOFT_MAX / 1000}k`
          : `${chars} / ${MEMORY_CHARS_SOFT_MAX}`,
      percent: clampPercent((chars / MEMORY_CHARS_SOFT_MAX) * 100),
      hint: 'Total characters across all memories',
    },
    {
      id: 'fresh',
      label: 'Fresh (30d)',
      valueLabel: count === 0 ? '0%' : `${Math.round((fresh / count) * 100)}%`,
      percent: count === 0 ? 0 : clampPercent((fresh / count) * 100),
      hint: 'Share of memories added in the last 30 days',
    },
  ];
}
