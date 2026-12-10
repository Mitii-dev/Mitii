import { describe, expect, it } from 'vitest';

import { buildDesktopPlanPhaseMermaid } from '../src/shared/buildPlanPhaseMermaid.js';

describe('buildDesktopPlanPhaseMermaid', () => {
  it('builds a linear flowchart for ordered phases', () => {
    const block = buildDesktopPlanPhaseMermaid({
      phases: [
        { id: 'a', name: 'Discover', dependencies: [] },
        { id: 'b', name: 'Change', dependencies: [] },
      ],
    });
    expect(block).toContain('```mermaid');
    expect(block).toContain('P1 --> P2');
  });

  it('omits trivial Change→Verify and prefers authored flowMermaid', () => {
    expect(
      buildDesktopPlanPhaseMermaid({
        phases: [
          { id: 'a', name: 'Change', dependencies: [] },
          { id: 'b', name: 'Verify', dependencies: ['a'] },
        ],
      }),
    ).toBeUndefined();

    const block = buildDesktopPlanPhaseMermaid({
      flowMermaid: 'flowchart LR\n  A[discover] --> B[load]',
      phases: [
        { id: 'a', name: 'Change', dependencies: [] },
        { id: 'b', name: 'Verify', dependencies: ['a'] },
      ],
    });
    expect(block).toContain('A[discover]');
    expect(block).not.toContain('P1[Change]');
  });
});
