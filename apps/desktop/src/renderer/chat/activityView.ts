/** Presentation model for timeline rows: terminal lines, actions, meta notes. */

import type { DesktopActivityItem } from '../../shared/activity.js';
import { COMMAND_TOOLS, verbFor, type ActivityGlyph } from './activityVerbs.js';

export type RowOutcome = 'running' | 'ok' | 'failed';

export interface CommandRowView {
  kind: 'command';
  command: string;
  outcome: RowOutcome;
  reason?: string;
  outputLines: number;
}

export interface ActionRowView {
  kind: 'action';
  glyph: ActivityGlyph;
  verb: string;
  /** What was searched for / fetched, when the call names one. */
  subject?: string;
  /** Workspace paths the call touched. */
  targets: string[];
  /** Small trailing qualifiers such as `lines 100-120`. */
  extras: string[];
  outcome: RowOutcome;
  reason?: string;
}

export interface MetaRowView {
  kind: 'meta';
  label: string;
  chips: string[];
  progress?: { done: number; total: number };
  tone: 'neutral' | 'warn';
}

export type ActivityRowView = CommandRowView | ActionRowView | MetaRowView;

const OK_STATUSES = new Set(['done', 'succeeded', 'completed']);
const ARG = /([A-Za-z_][\w-]*)=("(?:[^"\\]|\\.)*"|\S+)/g;
const PATH_KEYS = new Set(['path', 'paths', 'from', 'to']);
const SUBJECT_KEYS = ['pattern', 'query', 'glob', 'url', 'name'] as const;

function unquote(value: string): string {
  const quoted = value.length >= 2 && value.startsWith('"') && value.endsWith('"');
  return (quoted ? value.slice(1, -1) : value).replace(/\\"/g, '"');
}

/** `key=value` pairs of a tool call preview (quoted values keep spaces). */
export function parseSummaryArgs(summary: string | undefined): Record<string, string> {
  const args: Record<string, string> = {};
  for (const match of (summary ?? '').matchAll(ARG)) {
    const [, key, value] = match;
    if (key && value !== undefined && !(key in args)) args[key] = unquote(value);
  }
  return args;
}

/** Command text of a process call: everything after `argv=`, else the preview. */
export function commandText(summary: string | undefined): string {
  const text = (summary ?? '').trim();
  const argv = /\bargv=([\s\S]*)$/.exec(text)?.[1]?.trim();
  return unquote(argv ?? text).trim();
}

export function toolNameOf(item: DesktopActivityItem): string {
  if (item.toolName) return item.toolName;
  if (/^(Failed )?Apply patch\b/.test(item.title)) return 'apply_patch';
  return /^(?:Failed |Running )?([a-z][\w]*)(?: · |$)/.exec(item.title)?.[1] ?? 'tool';
}

function outcomeOf(item: DesktopActivityItem): RowOutcome {
  if (item.status === 'running') return 'running';
  if (!item.status || OK_STATUSES.has(item.status)) return 'ok';
  return 'failed';
}

export function outputLineCount(item: DesktopActivityItem): number {
  const text = (item.output ?? []).map((segment) => segment.text).join('');
  return text.length === 0 ? 0 : text.replace(/\n$/, '').split('\n').length;
}

function formatTokens(value: number): string {
  if (value < 1000) return String(value);
  return `${(value / 1000).toFixed(value < 10_000 ? 1 : 0).replace(/\.0$/, '')}k`;
}

function describeMeta(item: DesktopActivityItem): MetaRowView {
  const tokens = /^Tokens · turn (\d+)( truncated)?$/.exec(item.title);
  if (tokens) {
    const nums = [...(item.detail ?? '').matchAll(/([↑↓])([\d,]+)/g)].map(
      (m) => `${m[1]}${formatTokens(Number((m[2] ?? '0').replace(/,/g, '')))}`,
    );
    return {
      kind: 'meta',
      label: `Turn ${tokens[1]}${tokens[2] ? ' truncated' : ''}`,
      chips: nums,
      tone: tokens[2] ? 'warn' : 'neutral',
    };
  }
  const tasks = /^(\d+)\/(\d+) complete$/.exec(item.detail ?? '');
  if (item.title === 'Tasks' && tasks) {
    return {
      kind: 'meta',
      label: 'Tasks',
      chips: [],
      progress: { done: Number(tasks[1]), total: Number(tasks[2]) },
      tone: 'neutral',
    };
  }
  return {
    kind: 'meta',
    label: item.title,
    chips: item.detail ? [item.detail] : [],
    tone: item.status === 'failed' ? 'warn' : 'neutral',
  };
}

function describeTool(item: DesktopActivityItem): CommandRowView | ActionRowView {
  const toolName = toolNameOf(item);
  const outcome = outcomeOf(item);
  const reason = outcome === 'failed' ? item.reasonCode : undefined;

  if (item.effect === 'process' || COMMAND_TOOLS.has(toolName)) {
    return {
      kind: 'command',
      command: commandText(item.summary) || item.title,
      outcome,
      ...(reason ? { reason } : {}),
      outputLines: outputLineCount(item),
    };
  }

  const args = parseSummaryArgs(item.summary);
  const subjectKey = SUBJECT_KEYS.find((key) => args[key]);
  const subject = subjectKey
    ? args[subjectKey]
    : Object.keys(args).length === 0 && !item.paths?.length
      ? item.summary
      : undefined;
  const extras = Object.entries(args)
    .filter(([key, value]) => !PATH_KEYS.has(key) && key !== subjectKey && value !== 'false')
    .map(([key, value]) => (value === 'true' ? key : `${key} ${value}`));
  const { verb, glyph } = verbFor(toolName);
  return {
    kind: 'action',
    glyph,
    verb,
    ...(subject ? { subject } : {}),
    targets: item.paths ?? [],
    extras,
    outcome,
    ...(reason ? { reason } : {}),
  };
}

/** Structured view for a row, or null when the row keeps its plain layout. */
export function describeActivityRow(item: DesktopActivityItem): ActivityRowView | null {
  if (item.kind === 'tool') return describeTool(item);
  if (item.kind === 'info' || item.kind === 'context' || item.kind === 'decision') {
    return describeMeta(item);
  }
  return null;
}

/** Split a workspace path into its directory and file name. */
export function splitPath(path: string): { dir: string; name: string } {
  const at = path.lastIndexOf('/');
  return at < 0 ? { dir: '', name: path } : { dir: path.slice(0, at), name: path.slice(at + 1) };
}
