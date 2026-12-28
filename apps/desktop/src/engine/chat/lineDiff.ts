/** Unified line diff between two versions of one file, for chat display. */

type Op = { kind: ' ' | '-' | '+'; text: string };

const CONTEXT = 2;
const MAX_EDIT_DISTANCE = 1_000;

function splitLines(text: string): string[] {
  if (text === '') return [];
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/** Myers diff of two line arrays; falls back to replace-all when too costly. */
function diffMiddle(a: string[], b: string[]): Op[] {
  const n = a.length;
  const m = b.length;
  const limit = Math.min(n + m, MAX_EDIT_DISTANCE);
  const offset = limit + 1;
  const v = new Int32Array(2 * limit + 3);
  const trace: Int32Array[] = [];

  for (let d = 0; d <= limit; d += 1) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      const down = k === -d || (k !== d && v[offset + k - 1]! < v[offset + k + 1]!);
      let x = down ? v[offset + k + 1]! : v[offset + k - 1]! + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x += 1;
        y += 1;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) return backtrack(trace, a, b, offset);
    }
  }
  return [
    ...a.map((text): Op => ({ kind: '-', text })),
    ...b.map((text): Op => ({ kind: '+', text })),
  ];
}

function backtrack(trace: Int32Array[], a: string[], b: string[], offset: number): Op[] {
  const ops: Op[] = [];
  let x = a.length;
  let y = b.length;
  for (let d = trace.length - 1; d >= 0; d -= 1) {
    const v = trace[d]!;
    const k = x - y;
    const down = k === -d || (k !== d && v[offset + k - 1]! < v[offset + k + 1]!);
    const prevK = down ? k + 1 : k - 1;
    const prevX = d === 0 ? 0 : v[offset + prevK]!;
    const prevY = d === 0 ? 0 : prevX - prevK;
    while (x > prevX && y > prevY) {
      x -= 1;
      y -= 1;
      ops.push({ kind: ' ', text: a[x]! });
    }
    if (d === 0) break;
    if (x === prevX) {
      y -= 1;
      ops.push({ kind: '+', text: b[y]! });
    } else {
      x -= 1;
      ops.push({ kind: '-', text: a[x]! });
    }
  }
  return ops.reverse();
}

function diffLines(a: string[], b: string[]): Op[] {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1;
    endB -= 1;
  }
  const same = (text: string): Op => ({ kind: ' ', text });
  return [
    ...a.slice(0, start).map(same),
    ...diffMiddle(a.slice(start, endA), b.slice(start, endB)),
    ...a.slice(endA).map(same),
  ];
}

export interface LineDiff {
  diff: string;
  additions: number;
  deletions: number;
}

/** Unified diff with a little context; empty `diff` when nothing changed. */
export function buildLineDiff(path: string, before: string, after: string): LineDiff {
  const ops = diffLines(splitLines(before), splitLines(after));
  const additions = ops.filter((op) => op.kind === '+').length;
  const deletions = ops.filter((op) => op.kind === '-').length;
  if (additions + deletions === 0) return { diff: '', additions, deletions };

  const out = [`--- a/${path}`, `+++ b/${path}`];
  let oldNo = 1;
  let newNo = 1;
  let i = 0;
  while (i < ops.length) {
    if (ops[i]!.kind === ' ') {
      oldNo += 1;
      newNo += 1;
      i += 1;
      continue;
    }
    const lead = Math.min(CONTEXT, i);
    let start = i;
    while (start > i - lead && ops[start - 1]!.kind === ' ') start -= 1;
    let end = i;
    let lastChange = i;
    while (end < ops.length && end - lastChange <= CONTEXT * 2) {
      if (ops[end]!.kind !== ' ') lastChange = end;
      end += 1;
    }
    end = Math.min(ops.length, lastChange + 1 + CONTEXT);
    const hunk = ops.slice(start, end);
    const oldCount = hunk.filter((op) => op.kind !== '+').length;
    const newCount = hunk.filter((op) => op.kind !== '-').length;
    const back = i - start;
    out.push(`@@ -${oldNo - back},${oldCount} +${newNo - back},${newCount} @@`);
    for (const op of hunk) out.push(`${op.kind}${op.text}`);
    oldNo += oldCount - back;
    newNo += newCount - back;
    i = end;
  }
  return { diff: out.join('\n'), additions, deletions };
}
