import { describe, expect, it } from 'vitest';

import { taskListToFollowView } from '../src/renderer/chat/planFollowView.js';

describe('taskListToFollowView', () => {
  it('does not map execution checklist titles onto the plan surface', () => {
    const view = taskListToFollowView({
      schemaVersion: 1,
      source: 'agent',
      purpose: 'execution',
      title: 'Campaign checklist',
      items: [
        { id: 's1', title: 'HTTP desugar', status: 'done' },
        { id: 's2', title: 'React cases', status: 'pending' },
      ],
    });
    expect(view).toBeNull();
  });

  it('ignores discovery lists', () => {
    expect(
      taskListToFollowView({
        schemaVersion: 1,
        source: 'discovery',
        purpose: 'discovery',
        items: [{ id: 'a', title: 'Find entry', status: 'active' }],
      }),
    ).toBeNull();
  });
});
