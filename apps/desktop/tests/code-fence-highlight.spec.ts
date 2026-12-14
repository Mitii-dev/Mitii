import { describe, expect, it } from 'vitest';

import {
  FENCE_HIGHLIGHT_MAX_CHARS,
  highlightFence,
} from '../src/renderer/explorer/codeHighlight.js';

describe('highlightFence', () => {
  it('colors tokens for known languages and their aliases', () => {
    for (const lang of ['ts', 'typescript', 'tsx', 'js']) {
      const html = highlightFence('const total: number = 1;', lang);
      expect(html, lang).toContain('hljs-keyword');
    }
    expect(highlightFence('echo "hi" # note', 'sh')).toContain('hljs-string');
    expect(highlightFence('{"a": 1}', 'jsonc')).toContain('hljs-attr');
    expect(highlightFence('+added\n-removed', 'diff')).toContain('hljs-addition');
  });

  it('escapes markup in the source', () => {
    const html = highlightFence('const a = "<img onerror=x>";', 'ts') ?? '';
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });

  it('returns null for unknown, plain, or oversized blocks', () => {
    expect(highlightFence('hello', 'text')).toBeNull();
    expect(highlightFence('hello', '')).toBeNull();
    expect(highlightFence('hello', 'no-such-lang')).toBeNull();
    expect(highlightFence('a'.repeat(FENCE_HIGHLIGHT_MAX_CHARS + 1), 'ts')).toBeNull();
  });
});
