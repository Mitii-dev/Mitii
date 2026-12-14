import { describe, expect, it } from 'vitest';

import {
  extractAssistantAnswer,
  extractAssistantDelta,
  extractRunError,
  isNarrationBoundary,
  joinAssistantDelta,
  sanitizeAssistantText,
} from '../src/shared/extract-run-text.js';

describe('extract-run-text', () => {
  it('reads model_delta content previews', () => {
    expect(
      extractAssistantDelta({
        type: 'model_delta',
        kind: 'content',
        preview: 'Hello',
      }),
    ).toBe('Hello');
    expect(
      extractAssistantDelta({
        type: 'model_delta',
        kind: 'reasoning',
        preview: 'think',
      }),
    ).toBe('');
    expect(
      extractAssistantDelta({
        type: 'model_delta',
        kind: 'tool_call',
        preview: 'read_file',
      }),
    ).toBe('');
  });

  it('strips working_set scaffolding from answers', () => {
    const raw =
      'Echo: <working_set trust="instruction">\nChecklist\n</working_set>\nReal answer';
    expect(sanitizeAssistantText(raw)).toBe('Real answer');
  });

  it('falls back to result.answer', () => {
    expect(extractAssistantAnswer({ answer: 'Final reply' })).toBe(
      'Final reply',
    );
    expect(extractRunError({ error: { message: 'boom' } })).toBe('boom');
  });
});

describe('narration paragraphs', () => {
  it('treats tool starts and model turns as boundaries', () => {
    expect(isNarrationBoundary({ type: 'tool_started' })).toBe(true);
    expect(isNarrationBoundary({ type: 'model_turn' })).toBe(true);
    expect(isNarrationBoundary({ type: 'model_delta', kind: 'content' })).toBe(false);
    expect(isNarrationBoundary(null)).toBe(false);
  });

  it('starts a new paragraph when narration resumes after a boundary', () => {
    expect(joinAssistantDelta('Recording the outcome.', 'The verification must run.', true)).toBe(
      'Recording the outcome.\n\nThe verification must run.',
    );
    expect(joinAssistantDelta('Done.\n\n', ' Next step.', true)).toBe('Done.\n\nNext step.');
  });

  it('keeps streaming chunks of one stretch joined', () => {
    expect(joinAssistantDelta('Hel', 'lo', false)).toBe('Hello');
  });

  it('does not add a break to an empty answer or inside an open code fence', () => {
    expect(joinAssistantDelta('', 'First', true)).toBe('First');
    expect(joinAssistantDelta('```ts\nconst a = 1;', '\nconst b = 2;', true)).toBe(
      '```ts\nconst a = 1;\nconst b = 2;',
    );
  });
});
