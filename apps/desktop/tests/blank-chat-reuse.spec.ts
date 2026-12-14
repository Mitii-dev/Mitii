import { describe, expect, it } from 'vitest';

import { isBlankChat } from '../src/renderer/chat/threadHistory.js';
import type { ChatMessage } from '../src/renderer/chat/chatTypes.js';

const message: ChatMessage = { id: 'm1', role: 'user', text: 'hi' } as ChatMessage;

describe('isBlankChat', () => {
  it('is true for an existing thread with no messages', () => {
    expect(isBlankChat({ threadId: 't1', messages: [] })).toBe(true);
  });

  it('is false once the thread has messages', () => {
    expect(isBlankChat({ threadId: 't1', messages: [message] })).toBe(false);
  });

  it('is false when there is no active thread yet', () => {
    expect(isBlankChat({ threadId: undefined, messages: [] })).toBe(false);
  });
});
