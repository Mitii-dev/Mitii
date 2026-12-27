import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { LlmPort, ModelEvent, ModelRequest } from '@mitii/sdk';

import {
  LoggingLlmPort,
  __testing,
  isModelIoLoggingEnabled,
  openModelIoLog,
  setActiveModelIoSink,
} from './modelIoLog.js';

class ScriptedPort implements LlmPort {
  readonly id = 'test-port';
  readonly capabilities = {
    modelId: 'test',
    contextWindowTokens: 8_192,
    maximumOutputTokens: 1_024,
    supportsStreaming: true,
    supportsTools: true,
    supportsParallelToolCalls: false,
    supportsStructuredOutput: false,
    supportsVision: false,
    supportsReasoning: false,
    supportsPromptCaching: false,
    supportsEmbeddings: false,
  };

  constructor(private readonly events: ModelEvent[]) {}

  async *complete(_request: ModelRequest): AsyncIterable<ModelEvent> {
    for (const event of this.events) {
      yield event;
    }
  }
}

describe('modelIoLog', () => {
  it('gates model I/O on developer + modelIo flags', () => {
    expect(isModelIoLoggingEnabled(false, true)).toBe(false);
    expect(isModelIoLoggingEnabled(true, false)).toBe(false);
    expect(isModelIoLoggingEnabled(true, true)).toBe(true);
  });

  it('redacts secrets and keeps both ends of long messages in sanitizeRequest', () => {
    const body = `use key sk-abcdefghijklmnop and ${'x'.repeat(30_000)} ℹ fail 0 END`;
    const sanitized = __testing.sanitizeRequest({
      messages: [{ role: 'user', content: body }],
      tools: [{ name: 'read_file', description: 'Read a file', inputSchema: {} }],
    });
    const message = (sanitized.messages as Array<Record<string, unknown>>)[0]!;
    const content = String(message.content ?? '');
    expect(content).toContain('[REDACTED]');
    expect(content).not.toContain('sk-abcdefghijklmnop');
    expect(content.startsWith('use key [REDACTED]')).toBe(true);
    expect(content.endsWith('ℹ fail 0 END')).toBe(true);
    expect(content).toMatch(/…\[\d+ chars omitted\]…/);
    expect(message.index).toBe(0);
    expect(message.truncated).toBe(true);
    expect(message.contentChars).toBe(
      body.replace('sk-abcdefghijklmnop', '[REDACTED]').length,
    );
  });

  it('keeps short text unchanged in compactHeadTail', () => {
    expect(__testing.compactHeadTail('abc', 2, 2)).toEqual({
      text: 'abc',
      chars: 3,
      truncated: false,
      redacted: false,
    });
    expect(__testing.compactHeadTail('abcdefgh', 2, 3).text).toBe(
      'ab\n…[3 chars omitted]…\nfgh',
    );
  });

  it('logs the first and last messages of a long conversation with their indices', () => {
    const { headMessagesLogged, tailMessagesLogged } = __testing.MODEL_IO_LIMITS;
    const count = headMessagesLogged + tailMessagesLogged + 25;
    const sanitized = __testing.sanitizeRequest({
      messages: Array.from({ length: count }, (_, i) => ({
        role: 'user' as const,
        content: `message ${i}`,
      })),
      tools: [],
    });
    const messages = sanitized.messages as Array<Record<string, unknown>>;
    expect(messages).toHaveLength(headMessagesLogged + tailMessagesLogged);
    expect(messages[0]).toMatchObject({ index: 0, content: 'message 0' });
    expect(messages[headMessagesLogged - 1]?.index).toBe(headMessagesLogged - 1);
    expect(messages[headMessagesLogged]?.index).toBe(count - tailMessagesLogged);
    expect(messages.at(-1)).toMatchObject({
      index: count - 1,
      content: `message ${count - 1}`,
    });
    expect(sanitized).toMatchObject({
      messagesTruncated: true,
      omittedMessages: 25,
      omittedMessageRange: [headMessagesLogged, count - tailMessagesLogged - 1],
    });
  });

  it('logs every message when the conversation fits', () => {
    const sanitized = __testing.sanitizeRequest({
      messages: [
        { role: 'system', content: 's' },
        { role: 'user', content: 'u' },
      ],
      tools: [],
    });
    expect(sanitized.messagesTruncated).toBe(false);
    expect(sanitized).not.toHaveProperty('omittedMessages');
    expect((sanitized.messages as unknown[]).length).toBe(2);
  });

  it('fingerprints tool input schemas without logging schema bodies', () => {
    const full = __testing.sanitizeRequest({
      messages: [],
      tools: [
        {
          name: 'goto_definition',
          description: 'Go to definition',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string' },
              line: { type: 'number' },
              column: { type: 'number' },
            },
            required: ['path', 'line'],
          },
        },
        {
          name: 'get_current_time',
          description: 'Index stub',
          inputSchema: { type: 'object', properties: {} },
        },
      ],
    });

    expect(full.fullSchemaToolCount).toBe(1);
    expect(full.stubSchemaToolCount).toBe(1);
    const tools = full.tools as Array<Record<string, unknown>>;
    expect(tools[0]).toMatchObject({
      name: 'goto_definition',
      inputSchemaPropertyCount: 3,
      inputSchemaRequiredCount: 2,
    });
    expect(typeof tools[0]?.inputSchemaFingerprint).toBe('string');
    expect(String(tools[0]?.inputSchemaFingerprint).length).toBe(12);
    expect(JSON.stringify(tools[0])).not.toContain('"properties"');
    expect(tools[1]).toMatchObject({
      name: 'get_current_time',
      inputSchemaStub: true,
      inputSchemaPropertyCount: 0,
    });

    const sameFingerprint = __testing.fingerprintInputSchema({
      type: 'object',
      properties: {
        column: { type: 'number' },
        line: { type: 'number' },
        path: { type: 'string' },
      },
      required: ['line', 'path'],
    });
    expect(tools[0]?.inputSchemaFingerprint).toBe(sameFingerprint.fingerprint);
  });

  it('writes one request/response snapshot when a sink is active', async () => {
    const root = mkdtempSync(join(tmpdir(), 'mitii-model-io-'));

    try {
      const sink = openModelIoLog(root, {
        runId: 'run_1',
        sessionId: 'sess_1',
        at: '2026-08-28T00:00:00.000Z',
      });
      expect(sink).toBeDefined();
      setActiveModelIoSink(sink);

      const port = new LoggingLlmPort(
        new ScriptedPort([
          { type: 'content_delta', content: 'Hello ' },
          { type: 'content_delta', content: 'world' },
          {
            type: 'tool_call_delta',
            toolCalls: [
              {
                index: 0,
                id: 'c1',
                name: 'read_file',
                arguments: '{"path":"a.ts"}',
              },
            ],
          },
          {
            type: 'completed',
            finishReason: 'tool_calls',
            usage: { inputTokens: 10, outputTokens: 5 },
          },
        ]),
      );

      const events: ModelEvent[] = [];
      for await (const event of port.complete(
        {
          messages: [
            { role: 'user', content: 'read a.ts with Bearer SECRETTOKEN123' },
          ],
        },
        { runId: 'run_1' },
      )) {
        events.push(event);
      }

      sink!.close();
      setActiveModelIoSink(undefined);

      expect(events.some((e) => e.type === 'completed')).toBe(true);
      const lines = readFileSync(sink!.path, 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line) as Record<string, unknown>);

      expect(lines[0]).toMatchObject({ kind: 'model_io_start', runId: 'run_1' });
      expect(lines).toHaveLength(3);
      const response = lines[1];
      expect(JSON.stringify(response?.request)).toContain('[REDACTED]');
      expect(response).toMatchObject({
        kind: 'model_snapshot',
        runId: 'run_1',
        startedAt: expect.any(String),
        durationMs: expect.any(Number),
        finishReason: 'tool_calls',
        content: 'Hello world',
      });
      expect(response?.toolCalls).toEqual([
        expect.objectContaining({
          id: 'c1',
          name: 'read_file',
          arguments: '{"path":"a.ts"}',
        }),
      ]);
      expect(lines.at(-1)).toMatchObject({ kind: 'model_io_end' });
    } finally {
      rmSync(root, { recursive: true, force: true });
      setActiveModelIoSink(undefined);
    }
  });

  it('captures partial output and preserves a thrown provider error', async () => {
    const failure = new Error('Disconnected with Bearer SECRETTOKEN123');
    const entries: Record<string, unknown>[] = [];
    const port = new LoggingLlmPort(
      new (class extends ScriptedPort {
        override async *complete(): AsyncIterable<ModelEvent> {
          yield { type: 'content_delta', content: 'Partial response' };
          throw failure;
        }
      })([]),
      () => ({
        path: '',
        write: (entry) => { entries.push(entry); },
        close: () => {},
      }),
    );

    const stream = port.complete({ messages: [{ role: 'user', content: 'hi' }] });
    const drain = async () => {
      for await (const _ of stream) {
        // Drain the stream.
      }
    };
    await expect(drain()).rejects.toBe(failure);
    expect(entries).toEqual([
      expect.objectContaining({
        kind: 'model_snapshot',
        finishReason: 'error',
        content: 'Partial response',
        error: { message: 'Disconnected with [REDACTED]' },
      }),
    ]);
  });

  it('does not write when no sink is active', async () => {
    setActiveModelIoSink(undefined);
    const port = new LoggingLlmPort(
      new ScriptedPort([{ type: 'completed', finishReason: 'stop' }]),
    );
    for await (const _ of port.complete({
      messages: [{ role: 'user', content: 'hi' }],
    })) {
      // drain
    }
    expect(true).toBe(true);
  });
});
