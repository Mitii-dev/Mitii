import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { persistRunPlan } from '../src/engine/chat/persistRunPlan.js';

const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

const plan = {
  schemaVersion: 1 as const,
  objective: 'Update README smoke notes',
  assumptions: [],
  openQuestions: [],
  contextReviewed: [],
  constraints: [],
  dimensions: {
    scope: 'single_location',
    risk: 'low' as const,
    clarity: 'clear' as const,
    complexity: 'simple' as const,
    changeImpact: [],
  },
  phases: [],
  risks: [],
  alternatives: [],
  verification: { checks: [], manualQa: [], commands: [] },
  approvalRequired: false,
  processHintsApplied: [],
};

describe('persistRunPlan', () => {
  it('writes an agent internal plan markdown path', () => {
    const workspaceRoot = mkdtempSync(join(tmpdir(), 'mitii-agent-plan-'));
    dirs.push(workspaceRoot);
    const saved = persistRunPlan({
      mode: 'agent',
      route: 'execute',
      plan,
      workspaceRoot,
      threadId: 'thread-1',
    });
    expect(saved).toMatch(/^\.mitii\/plans\/.+\.md$/);
    expect(readFileSync(join(workspaceRoot, saved!), 'utf8')).toContain(
      'Update README smoke notes',
    );
  });
});
