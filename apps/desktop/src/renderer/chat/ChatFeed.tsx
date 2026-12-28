/** Scrolling chat feed: hero, messages and streaming activity. */

import { composerModeColor } from '@mitii/ui-react';
import { type DesktopAgentMode } from '../../shared/protocol.js';
import { type CSSProperties } from 'react';
import { ActivityTimeline } from './ActivityTimeline.js';
import { CommandRunsFooter } from './CommandRunsFooter.js';
import { lastCommandRuns } from './commandRuns.js';
import { mcpAppsFromActivity, McpAppCard } from '../mcp/McpAppCard.js';
import { CopyButton } from './CopyButton.js';
import { MarkdownBody } from './MarkdownBody.js';
import { ModeChip } from './ModeChip.js';
import { ChatHero } from './ChatHero.js';
import type { AppModel } from '../app/useAppModel.js';
import type { ChatMessage } from './chatTypes.js';

function AssistantTurn({
  msg,
  onOpenFile,
}: {
  msg: ChatMessage;
  onOpenFile: (path: string) => void;
}) {
  const streaming = Boolean(msg.streaming);
  const items = (msg.activity ?? []).filter((item) => item.kind !== 'mcp_app');
  const splitLive = streaming && Boolean(msg.text.trim());
  return (
    <>
      <ActivityTimeline
        items={items}
        streaming={streaming}
        endAt={
          streaming
            ? undefined
            : (msg.activity ?? [])
                .filter((item) => item.kind !== 'thinking')
                .at(-1)?.at
        }
        section={splitLive ? 'head' : 'all'}
        fileChanges={msg.fileChanges}
        onOpenFile={onOpenFile}
      />
      {mcpAppsFromActivity(msg.activity).map((app, index) => (
        <McpAppCard
          key={`${app.title}-${app.paths.svg ?? app.paths.md ?? index}`}
          app={app}
          onOpenPath={onOpenFile}
        />
      ))}
      {msg.text ? (
        <MarkdownBody text={msg.text} streaming={streaming} onOpenFile={onOpenFile} />
      ) : null}
      {splitLive ? (
        <ActivityTimeline
          items={items}
          streaming
          section="tail"
          fileChanges={msg.fileChanges}
          onOpenFile={onOpenFile}
        />
      ) : null}
      {msg.streaming ? null : (
        <CommandRunsFooter runs={lastCommandRuns(msg.activity ?? [])} />
      )}
    </>
  );
}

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
                <AssistantTurn msg={msg} onOpenFile={openFile} />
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
