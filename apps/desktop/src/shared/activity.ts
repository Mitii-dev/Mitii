/**
 * Map Mitii RunEvents → compact activity items for the Desktop timeline.
 * Mirrors VS Code activitySegments for thinking merge + tool replace rules.
 */

import { parseAppliedEdits } from './appliedEdits.js';
import { parsePathsFromToolSummary, type DesktopFileChangeEntry } from './fileChanges.js';

export type DesktopActivityKind =
  | 'info'
  | 'tool'
  | 'context'
  | 'thinking'
  | 'decision'
  | 'warning'
  | 'suspended'
  | 'mcp_app'
  /** Transient live-output delta; merged into a tool row, never stored. */
  | 'tool_output';

export interface DesktopMcpAppPayload {
  serverId: string;
  tool: string;
  title: string;
  checkpointId?: string;
  svgDataUrl?: string;
  html?: string;
  paths: {
    md?: string;
    docsMd?: string;
    excalidraw?: string;
    svg?: string;
  };
}

/** A run of terminal text from one stream of a command. */
export interface DesktopToolOutputSegment {
  stream: 'stdout' | 'stderr';
  text: string;
}

export interface DesktopActivityItem {
  id: string;
  /** Engine call id; links live output and completion to the same row. */
  callId?: string;
  /** Live and final terminal output of a command, oldest first. */
  output?: DesktopToolOutputSegment[];
  /** Effect class the engine reported for the call ("process" = a command). */
  effect?: string;
  /** Engine tool name (e.g. `read_file`) for rows of kind `tool`. */
  toolName?: string;
  /** Tool call preview (argv for commands), without the tool name. */
  summary?: string;
  /** Stable engine reason for the outcome (e.g. `timeout`). */
  reasonCode?: string;
  at: number;
  kind: DesktopActivityKind;
  title: string;
  detail?: string;
  status?: string;
  /** When a thinking segment finished (for “Thought for Xs”). */
  endedAt?: number;
  /** Paths mutated by write tools (apply_patch, etc.). */
  paths?: string[];
  /** Code this call changed, one diff per file. */
  edits?: DesktopFileChangeEntry[];
  /** Excalidraw / MCP App diagram card. */
  mcpApp?: DesktopMcpAppPayload;
}

const STAGE_LABELS: Record<string, string> = {
  received: 'Received',
  understanding: 'Understanding',
  understood: 'Understanding',
  decision: 'Deciding',
  decided: 'Deciding',
  context_ready: 'Gathering context',
  skills_ready: 'Skills',
  memory_ready: 'Memory',
  plan_ready: 'Planning',
  discovery: 'Discovering',
  prompt_ready: 'Preparing prompt',
  model_loop: 'Thinking...',
  model_running: 'Thinking...',
  tool_running: 'Running tools...',
  verification: 'Verifying...',
  verifying: 'Verifying...',
  completed: 'Completed',
};

const THINKING_PREVIEW_MAX = 12_000;
/** Most terminal text kept per tool row (older text is dropped first). */
export const TOOL_OUTPUT_MAX_CHARS = 16_000;

let activitySeq = 0;

function nextId(): string {
  activitySeq += 1;
  return `act_${Date.now().toString(36)}_${activitySeq}`;
}

function eventAtMs(event: Record<string, unknown>): number {
  if (typeof event.at === 'string') {
    const ms = Date.parse(event.at);
    if (Number.isFinite(ms)) return ms;
  }
  return Date.now();
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function callIdField(e: Record<string, unknown>): { callId?: string } {
  const callId = asString(e.callId);
  return callId ? { callId } : {};
}

function effectField(e: Record<string, unknown>): { effect?: string } {
  const effect = asString(e.effect);
  return effect ? { effect } : {};
}

/** Join consecutive same-stream text and drop the oldest text past the cap. */
export function appendToolOutput(
  current: DesktopToolOutputSegment[] | undefined,
  incoming: DesktopToolOutputSegment[],
): DesktopToolOutputSegment[] {
  const merged: DesktopToolOutputSegment[] = [...(current ?? [])];
  for (const segment of incoming) {
    const last = merged[merged.length - 1];
    if (last && last.stream === segment.stream) {
      merged[merged.length - 1] = { ...last, text: last.text + segment.text };
    } else {
      merged.push({ ...segment });
    }
  }
  let excess =
    merged.reduce((sum, segment) => sum + segment.text.length, 0) -
    TOOL_OUTPUT_MAX_CHARS;
  while (excess > 0 && merged.length > 0) {
    const first = merged[0]!;
    if (first.text.length <= excess) {
      excess -= first.text.length;
      merged.shift();
    } else {
      merged[0] = { ...first, text: first.text.slice(excess) };
      excess = 0;
    }
  }
  return merged;
}

/** The row a live-output delta belongs to: its call, else the open tool row. */
function findOutputTarget(
  list: DesktopActivityItem[],
  callId: string | undefined,
): number {
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const row = list[i]!;
    if (row.kind !== 'tool') continue;
    if (callId ? row.callId === callId : row.status === 'running') return i;
  }
  return -1;
}

function attachToolOutput(
  list: DesktopActivityItem[],
  incoming: DesktopActivityItem,
): DesktopActivityItem[] {
  const index = findOutputTarget(list, incoming.callId);
  if (index >= 0) {
    const row = list[index]!;
    const next = [...list];
    next[index] = {
      ...row,
      output: appendToolOutput(row.output, incoming.output ?? []),
    };
    return next;
  }
  // Output for a call this message never saw start (e.g. an approved command
  // that runs on resume): give it a row of its own.
  const orphan: DesktopActivityItem = {
    id: incoming.id,
    at: incoming.at,
    kind: 'tool',
    ...(incoming.callId ? { callId: incoming.callId } : {}),
    title: 'Running command',
    effect: 'process',
    status: 'running',
    output: appendToolOutput(undefined, incoming.output ?? []),
  };
  return [...list, orphan].slice(-80);
}

function toolMergeKey(title: string): string {
  return title.replace(/^Running\s+/, '');
}

/** Convert a streamed RunEvent into a timeline row (or null to skip). */
export function runEventToActivity(event: unknown): DesktopActivityItem | null {
  if (!event || typeof event !== 'object') return null;
  const e = event as Record<string, unknown>;
  const type = asString(e.type);
  if (!type) return null;
  const id = nextId();
  const at = eventAtMs(e);

  switch (type) {
    case 'stage_started': {
      const stage = asString(e.stage) ?? 'stage';
      return {
        id,
        at,
        kind: 'info',
        title: STAGE_LABELS[stage] ?? stage,
        status: 'running',
      };
    }
    case 'stage_completed': {
      const stage = asString(e.stage) ?? 'stage';
      return {
        id,
        at,
        kind: 'info',
        title: STAGE_LABELS[stage] ?? stage,
        status: 'done',
      };
    }
    case 'state_pinned':
      return {
        id,
        at,
        kind: 'context',
        title: 'Repository state pinned',
      };
    case 'model_delta':
      if (e.kind === 'reasoning') {
        return {
          id,
          at,
          kind: 'thinking',
          title: 'Thinking',
          detail: typeof e.preview === 'string' ? e.preview : undefined,
          status: 'running',
        };
      }
      // content → answer body; tool_call → wait for tool_started
      return null;
    case 'model_turn': {
      const turn = typeof e.turnIndex === 'number' ? e.turnIndex + 1 : '?';
      const inTok = typeof e.inputTokens === 'number' ? e.inputTokens : 0;
      const outTok = typeof e.outputTokens === 'number' ? e.outputTokens : 0;
      return {
        id,
        at,
        kind: e.truncated ? 'warning' : 'info',
        title: e.truncated
          ? `Tokens · turn ${turn} truncated`
          : `Tokens · turn ${turn}`,
        detail: `↑${inTok.toLocaleString()} · ↓${outTok.toLocaleString()}`,
        status: e.truncated ? 'failed' : 'done',
      };
    }
    case 'tool_started': {
      const toolName = asString(e.toolName) ?? 'tool';
      const summary = asString(e.summary);
      const paths = parsePathsFromToolSummary(summary);
      return {
        id,
        at,
        kind: 'tool',
        ...callIdField(e),
        ...effectField(e),
        toolName,
        ...(summary ? { summary } : {}),
        title: summary ? `${toolName} · ${summary}` : `Running ${toolName}`,
        detail: summary,
        status: 'running',
        ...(paths.length ? { paths } : {}),
      };
    }
    case 'tool_completed': {
      const toolName = asString(e.toolName) ?? 'tool';
      const summary = asString(e.summary);
      const status = asString(e.status) ?? 'done';
      const reason = asString(e.reasonCode);
      const preview = asString(e.outputPreview);
      const edits = parseAppliedEdits(e.appliedEdits);
      const summaryPaths = parsePathsFromToolSummary(summary);
      const paths = summaryPaths.length ? summaryPaths : edits.map((edit) => edit.path);
      const label =
        toolName === 'apply_patch'
          ? paths.length === 1
            ? `Apply patch · ${paths[0]}`
            : paths.length > 1
              ? `Apply patch · ${paths.length} files`
              : 'Apply patch'
          : summary
            ? `${toolName} · ${summary}`
            : toolName;
      const failed = status === 'failed' || status === 'cancelled';
      return {
        id,
        at,
        kind: 'tool',
        ...callIdField(e),
        ...effectField(e),
        toolName,
        ...(summary ? { summary } : {}),
        ...(reason ? { reasonCode: reason } : {}),
        title: failed ? `Failed ${label}` : label,
        detail:
          [summary, reason, preview && preview !== reason ? preview : undefined]
            .filter(Boolean)
            .join(' · ') || status,
        status,
        ...(paths.length ? { paths } : {}),
        ...(edits.length ? { edits } : {}),
      };
    }
    case 'tool_output': {
      const text = typeof e.text === 'string' ? e.text : '';
      if (!text) return null;
      return {
        id,
        at,
        kind: 'tool_output',
        ...callIdField(e),
        title: '',
        output: [
          { stream: e.stream === 'stderr' ? 'stderr' : 'stdout', text },
        ],
      };
    }
    case 'context_ready': {
      const blocks = typeof e.blockCount === 'number' ? e.blockCount : 0;
      const selected =
        typeof e.selectedItems === 'number' ? e.selectedItems : 0;
      return {
        id,
        at,
        kind: 'context',
        title: 'Context ready',
        detail: `${selected} selected · ${blocks} blocks`,
        status: 'done',
      };
    }
    case 'decision_made':
      return {
        id,
        at,
        kind: 'decision',
        title: `Route · ${asString(e.route) ?? 'unknown'}`,
        detail: asString(e.approvalMode)
          ? `approval=${e.approvalMode}`
          : undefined,
        status: 'done',
      };
    case 'skills_ready':
      return {
        id,
        at,
        kind: 'info',
        title: 'Skills ready',
        detail:
          typeof e.selectedCount === 'number'
            ? `${e.selectedCount} selected`
            : undefined,
        status: 'done',
      };
    case 'prompt_ready':
      return {
        id,
        at,
        kind: 'info',
        title: 'Prompt ready',
        status: 'done',
      };
    case 'task_list_updated': {
      const done = typeof e.completedCount === 'number' ? e.completedCount : 0;
      const total = typeof e.totalCount === 'number' ? e.totalCount : 0;
      return {
        id,
        at,
        kind: 'info',
        title: 'Tasks',
        detail: `${done}/${total} complete`,
      };
    }
    case 'suspended':
      return {
        id,
        at,
        kind: 'suspended',
        title: `Paused · ${asString(e.kind) ?? 'suspended'}`,
        detail: asString(e.rationale),
        status: 'failed',
      };
    case 'warning':
      return {
        id,
        at,
        kind: 'warning',
        title: 'Warning',
        detail: asString(e.message),
        status: 'failed',
      };
    case 'mcp_app': {
      const mcpApp = e.mcpApp;
      if (!mcpApp || typeof mcpApp !== 'object') return null;
      const app = mcpApp as Record<string, unknown>;
      const title = asString(app.title) ?? 'Diagram';
      const pathsRaw =
        app.paths && typeof app.paths === 'object'
          ? (app.paths as Record<string, unknown>)
          : {};
      return {
        id,
        at,
        kind: 'mcp_app',
        title,
        detail: asString(e.detail),
        status: 'succeeded',
        mcpApp: {
          serverId: asString(app.serverId) ?? 'excalidraw',
          tool: asString(app.tool) ?? 'create_view',
          title,
          ...(asString(app.checkpointId)
            ? { checkpointId: asString(app.checkpointId) }
            : {}),
          ...(asString(app.svgDataUrl)
            ? { svgDataUrl: asString(app.svgDataUrl) }
            : {}),
          ...(asString(app.html) ? { html: asString(app.html) } : {}),
          paths: {
            ...(asString(pathsRaw.md) ? { md: asString(pathsRaw.md) } : {}),
            ...(asString(pathsRaw.docsMd)
              ? { docsMd: asString(pathsRaw.docsMd) }
              : {}),
            ...(asString(pathsRaw.excalidraw)
              ? { excalidraw: asString(pathsRaw.excalidraw) }
              : {}),
            ...(asString(pathsRaw.svg) ? { svg: asString(pathsRaw.svg) } : {}),
          },
        },
      };
    }
    case 'terminal':
      return {
        id,
        at,
        kind: asString(e.status) === 'completed' ? 'info' : 'warning',
        title: `Finished · ${asString(e.status) ?? 'done'}`,
        status: asString(e.status) === 'completed' ? 'done' : 'failed',
      };
    default:
      return null;
  }
}

/** Merge consecutive thinking deltas; complete running tools in place. */
export function appendActivity(
  list: DesktopActivityItem[],
  incoming: DesktopActivityItem,
): DesktopActivityItem[] {
  const last = list[list.length - 1];

  if (incoming.kind === 'tool_output') return attachToolOutput(list, incoming);

  if (incoming.kind === 'thinking' && last?.kind === 'thinking') {
    const detail = `${last.detail ?? ''}${incoming.detail ?? ''}`.slice(
      -THINKING_PREVIEW_MAX,
    );
    const next = [...list];
    next[next.length - 1] = {
      ...last,
      detail,
      status: incoming.status ?? last.status,
      at: last.at,
    };
    return next;
  }

  if (incoming.kind === 'thinking') {
    return [...list, incoming].slice(-80);
  }

  let working = list;
  // Close any open brainstorming segment before tools / other activity.
  if (last?.kind === 'thinking' && last.status === 'running') {
    working = [...list];
    working[working.length - 1] = {
      ...last,
      status: 'done',
      endedAt: incoming.at,
    };
  }

  // Complete prior running tool when a completed tool with same name arrives
  if (
    incoming.kind === 'tool' &&
    incoming.status &&
    incoming.status !== 'running'
  ) {
    for (let i = working.length - 1; i >= 0; i -= 1) {
      const row = working[i]!;
      if (row.kind !== 'tool' || row.status !== 'running') continue;
      const sameCall =
        incoming.callId !== undefined && row.callId === incoming.callId;
      if (
        !sameCall &&
        toolMergeKey(row.title) !== toolMergeKey(incoming.title)
      ) {
        continue;
      }
      const next = [...working];
      next[i] = {
        ...row,
        title: incoming.title,
        detail: incoming.detail ?? row.detail,
        status: incoming.status,
        paths: incoming.paths ?? row.paths,
        effect: incoming.effect ?? row.effect,
        toolName: incoming.toolName ?? row.toolName,
        summary: incoming.summary ?? row.summary,
        ...(incoming.reasonCode ? { reasonCode: incoming.reasonCode } : {}),
        ...(incoming.edits ? { edits: incoming.edits } : {}),
        at: row.at,
      };
      return next;
    }
  }

  const lastWorking = working[working.length - 1];
  if (
    lastWorking &&
    lastWorking.kind === incoming.kind &&
    lastWorking.title === incoming.title &&
    incoming.kind === 'tool' &&
    lastWorking.status === 'running'
  ) {
    const next = [...working];
    next[next.length - 1] = {
      ...lastWorking,
      detail: incoming.detail ?? lastWorking.detail,
      status: incoming.status ?? lastWorking.status,
      at: incoming.at,
    };
    return next;
  }

  // Collapse duplicate Verifying… / stage rows (started then completed).
  if (
    lastWorking &&
    lastWorking.kind === 'info' &&
    incoming.kind === 'info' &&
    lastWorking.title === incoming.title
  ) {
    const next = [...working];
    next[next.length - 1] = {
      ...lastWorking,
      detail: incoming.detail ?? lastWorking.detail,
      status: incoming.status ?? lastWorking.status,
      at: lastWorking.at,
    };
    return next;
  }

  return [...working, incoming].slice(-80);
}
