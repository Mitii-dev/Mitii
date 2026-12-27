/** Scrolling chat feed: hero, messages and streaming activity. */

import { composerModeColor } from '@mitii/ui-react';
import { type DesktopAgentMode } from '../../shared/protocol.js';
import { type CSSProperties } from 'react';
import { ActivityTimeline } from './ActivityTimeline.js';
import { CommandRunsFooter } from './CommandRunsFooter.js';
import { lastCommandRuns } from './commandRuns.js';
import { mcpAppsFromActivity, McpAppCard } from '../mcp/McpAppCard.js';
import { CopyButton } from './CopyButton.js';
import { ModeChip } from './ModeChip.js';
import { ChatHero } from './ChatHero.js';
import type { AppModel } from '../app/useAppModel.js';

export function ChatFeed({ m }: { m: AppModel }) {
  const {
    feedRef,
    messages,
    setLayout,
    setWorkspaceSide,
    setOpenPathRequest,
    feedEndRef,
    onFeedScroll,
    mode,
    onModeChange,
  } = m;
  const openFile = (path: string) => {
    setLayout('code');
    setWorkspaceSide('explorer');
    setOpenPathRequest({ path, view: 'file' });
  };

  return (
    <div
      className={`feed${messages.length === 0 ? ' feed--empty' : ''}`}
      ref={feedRef}
      onScroll={onFeedScroll}
    >
      {messages.length === 0 ? (
        <ChatHero mode={mode} onModeChange={onModeChange} />
      ) : (
        messages.map((msg) => (
            <div
              key={msg.id}
              className={`turn turn--${msg.role} turn--mode-${msg.mode ?? 'ask'}`}
              style={
                msg.role === 'assistant'
                  ? ({
                      '--turn-accent': composerModeColor(
                        (msg.mode as DesktopAgentMode) || 'ask',
                      ),
                    } as CSSProperties)
                  : undefined
              }
            >
              <div className="turn__role">
                {msg.role === 'user' ? 'You' : 'Mitii'}
                {msg.role === 'assistant' ? (
                  <ModeChip mode={msg.mode ?? 'ask'} />
                ) : null}
              </div>
              {msg.role === 'assistant' ? (
                <>
                  <ActivityTimeline
                    items={(msg.activity ?? []).filter(
                      (item) => item.kind !== 'mcp_app',
                    )}
                    streaming={Boolean(msg.streaming)}
                    endAt={
                      msg.streaming
                        ? undefined
                        : (msg.activity ?? [])
                            .filter((item) => item.kind !== 'thinking')
                            .at(-1)?.at
                    }
                    text={msg.text}
                    textAnchors={msg.textAnchors}
                    fileChanges={msg.fileChanges}
                    onOpenFile={openFile}
                  />
                  {mcpAppsFromActivity(msg.activity).map((app, index) => (
                    <McpAppCard
                      key={`${app.title}-${app.paths.svg ?? app.paths.md ?? index}`}
                      app={app}
                      onOpenPath={openFile}
                    />
                  ))}
                  {!msg.streaming && msg.text.trim() ? (
                    <div className="turn__toolbar">
                      <CopyButton text={msg.text} label="Copy" />
                    </div>
                  ) : null}
                  {msg.streaming ? null : (
                    <CommandRunsFooter runs={lastCommandRuns(msg.activity ?? [])} />
                  )}
                </>
              ) : (
                <div className="turn__user-wrap">
                  <div className="turn__user">{msg.text}</div>
                  <CopyButton
                    text={msg.text}
                    label="Message"
                    className="turn__user-copy"
                  />
                </div>
              )}
            </div>
          ))
      )}
      <div ref={feedEndRef} className="feed-end" aria-hidden />
    </div>
  );
}
