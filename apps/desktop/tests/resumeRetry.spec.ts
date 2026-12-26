import { describe, expect, it } from 'vitest';

import { resumeBodyAfterStreamDrop } from '../src/renderer/chat/resumeRetry';

describe('resumeBodyAfterStreamDrop', () => {
  it('keeps the original Build body when the stream never started', () => {
    const body = {
      runId: 'run_1',
      planDecision: { decision: 'approved' },
    };
    expect(resumeBodyAfterStreamDrop(body, false)).toEqual(body);
  });

  it('continues the same run after a mid-stream drop', () => {
    expect(
      resumeBodyAfterStreamDrop(
        {
          runId: 'run_1',
          sessionId: 'thread_1',
          approvalPreset: 'pilot',
          planDecision: {
            decision: 'approved',
            clearContextOnBuild: true,
          },
        },
        true,
      ),
    ).toEqual({
      runId: 'run_1',
      sessionId: 'thread_1',
      approvalPreset: 'pilot',
      continueDecision: { decision: 'continue' },
    });
  });
});
