/**
 * Keep the chat feed on the latest message — but only while the reader is
 * following it. Scrolling up releases the feed so streaming output never
 * drags the view back down; reaching the end (or sending a message) resumes.
 */

import { useCallback, useEffect, useRef, type UIEvent } from 'react';
import { isFollowingEnd } from '../feedScroll.js';
import type { useChatThreadState } from './useChatThreadState.js';

export function useFeedScroll(deps: Pick<
    ReturnType<typeof useChatThreadState>,
    'feedEndRef' | 'messages' | 'suspension'
  >) {
  const {
    feedEndRef,
    messages,
    suspension,
  } = deps;
  const followingRef = useRef(true);

  const scrollToBottom = useCallback((smooth = false) => {
    followingRef.current = true;
    const end = feedEndRef.current;
    if (!end) return;
    end.scrollIntoView({
      behavior: smooth ? 'smooth' : 'auto',
      block: 'end',
    });
  }, []);

  /** Wire to the feed element's onScroll: scrolling up releases the feed. */
  const onFeedScroll = useCallback((event: UIEvent<HTMLDivElement>) => {
    followingRef.current = isFollowingEnd(event.currentTarget);
  }, []);

  useEffect(() => {
    if (!followingRef.current) return;
    const end = feedEndRef.current;
    if (!end) return;
    end.scrollIntoView({ behavior: 'auto', block: 'end' });
  }, [messages, suspension]);

  return {
    scrollToBottom,
    onFeedScroll,
  };
}
