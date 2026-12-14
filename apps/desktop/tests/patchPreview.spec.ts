import { describe, expect, it } from 'vitest';

import { buildPatchPreview } from '../src/renderer/chat/patchPreview.js';
import { parseUnifiedDiff } from '../src/renderer/explorer/DiffView.js';

describe('buildPatchPreview', () => {
  it('renders each patch as removed and added lines grouped per file', () => {
    const files = buildPatchPreview({
      patches: [
        { path: 'src/a.js', oldText: 'const a = 1;\n', newText: 'const a = 2;\nconst b = 3;\n' },
        { path: 'src/a.js', oldText: 'x', newText: 'y' },
        { path: 'src/b.js', oldText: '', newText: 'export {};\n' },
      ],
    });
    expect(files.map((f) => f.path)).toEqual(['src/a.js', 'src/b.js']);
    expect(files[0]).toMatchObject({ additions: 3, deletions: 2 });
    expect(files[1]).toMatchObject({ additions: 1, deletions: 0 });
    const kinds = parseUnifiedDiff(files[0]!.diff).map((line) => line.kind);
    expect(kinds).toContain('add');
    expect(kinds).toContain('del');
    expect(kinds.filter((kind) => kind === 'hunk')).toHaveLength(2);
  });

  it('returns nothing for arguments that carry no patches', () => {
    expect(buildPatchPreview(undefined)).toEqual([]);
    expect(buildPatchPreview({ argv: ['ls'] })).toEqual([]);
    expect(buildPatchPreview({ patches: [{ path: 'a' }, 7] })).toEqual([]);
  });

  it('caps very long sides and says how much was omitted', () => {
    const big = Array.from({ length: 450 }, (_, i) => `line ${i}`).join('\n');
    const [file] = buildPatchPreview({
      patches: [{ path: 'big.txt', oldText: '', newText: big }],
    });
    expect(file!.diff).toContain('250 more added lines');
    expect(file!.additions).toBe(450);
  });
});
