import { describe, expect, it } from 'vitest';

import { isWeakSeededTaskList } from '../src/shared/hostOffer.js';
import { planArtifactToFollowView } from '../src/renderer/chat/planFollowView.js';

describe('planArtifactToFollowView desk owner', () => {
  it('treats focus path-dump desks as weak (no Plan Continue)', () => {
    expect(
      isWeakSeededTaskList({
        schemaVersion: 1,
        source: 'agent',
        purpose: 'execution',
        title: 'Campaign checklist',
        items: [
          {
            id: 'slice_1',
            title: '`folders` and `folders/files`',
            status: 'active',
          },
        ],
      }),
    ).toBe(true);
    expect(
      planArtifactToFollowView(null, false, {
        schemaVersion: 1,
        source: 'agent',
        purpose: 'execution',
        title: 'Campaign checklist',
        items: [
          {
            id: 'slice_1',
            title: '`folders` and `folders/files`',
            status: 'active',
          },
        ],
      }),
    ).toBeNull();
  });

  it('shows phase names instead of desk titles', () => {
    const view = planArtifactToFollowView(
      {
        objective: 'Campaign',
        phases: [
          {
            id: 'phase-1',
            name: 'Phase',
            steps: [
              { id: 'p1', intent: 'Plan title A' },
              { id: 'p2', intent: 'Plan title B' },
            ],
          },
        ],
      },
      false,
      {
        schemaVersion: 1,
        source: 'agent',
        purpose: 'execution',
        title: 'Campaign checklist',
        items: [
          { id: 'slice_1', title: 'Desk title A', status: 'done' },
          { id: 'slice_2', title: 'Desk title B', status: 'pending' },
        ],
      },
    );
    expect(view?.steps?.map((step) => step.title)).toEqual(['Phase']);
  });

  it('does not paint Fix→Re-verify as the Plan strip without a plan', () => {
    const view = planArtifactToFollowView(
      null,
      false,
      {
        schemaVersion: 1,
        source: 'agent',
        purpose: 'execution',
        title: 'Verification repair',
        items: [
          {
            id: 'repair_fix',
            title: 'Address verification failures',
            status: 'active',
          },
          {
            id: 'repair_reverify',
            title: 'Re-run verification for this change set',
            status: 'pending',
          },
        ],
      },
    );
    expect(view).toBeNull();
  });

  it('keeps campaign plan phases visible during verification repair', () => {
    const view = planArtifactToFollowView(
      {
        objective: 'HTTP redesign',
        phases: [
          {
            id: 'phase-change',
            name: 'Change',
            steps: [
              { id: 'p1', intent: 'Desugar nested http.start' },
              { id: 'p2', intent: 'Session continuity' },
              { id: 'p3', intent: 'Scaffold three React cases' },
            ],
          },
        ],
      },
      false,
      {
        schemaVersion: 1,
        source: 'agent',
        purpose: 'execution',
        title: 'Verification repair',
        items: [
          {
            id: 'repair_fix',
            title: 'Address verification failures',
            status: 'active',
          },
          {
            id: 'repair_reverify',
            title: 'Re-run verification for this change set',
            status: 'pending',
          },
        ],
      },
      new Set(['p1']),
    );
    expect(view?.steps?.map((step) => step.title)).toEqual(['Change']);
    expect(view?.steps?.[0]?.status).not.toBe('done');
  });

  it('uses host phase progress for the active and paused phase', () => {
    const view = planArtifactToFollowView(
      {
        objective: 'Campaign',
        phases: [
          {
            id: 'phase-change',
            name: 'Change',
            steps: [{ id: 'c1', intent: 'Patch login' }],
          },
          {
            id: 'phase-verify',
            name: 'Verify',
            steps: [{ id: 'v1', intent: 'Run checks' }],
          },
        ],
      },
      false,
      null,
      undefined,
      undefined,
      {
        activePhaseId: 'phase-verify',
        completedPhaseIds: ['phase-change'],
        phaseStatus: 'paused',
        phases: [
          { id: 'phase-change', status: 'done' },
          { id: 'phase-verify', status: 'paused' },
        ],
      },
    );
    expect(view?.steps?.map((step) => [step.title, step.status])).toEqual([
      ['Change', 'done'],
      ['Verify', 'paused'],
    ]);
  });

  it('hides Discover after planning already discovered, and keeps it when still execute work', () => {
    const hidden = planArtifactToFollowView(
      {
        objective: 'Campaign',
        phases: [
          {
            id: 'phase-discover',
            name: 'Discover',
            steps: [{ id: 'd1', intent: 'Locate current behavior' }],
          },
          {
            id: 'phase-change',
            name: 'Change',
            steps: [{ id: 'c1', intent: 'Patch login' }],
          },
        ],
      },
      false,
    );
    expect(hidden?.steps?.map((step) => step.title)).toEqual(['Change']);

    const shown = planArtifactToFollowView(
      {
        objective: 'Campaign',
        phases: [
          {
            id: 'phase-discover',
            name: 'Discover',
            steps: [
              {
                id: 'd1',
                intent: 'Inspect login callers',
                targetRefs: ['src/auth/Login.ts'],
              },
            ],
          },
          {
            id: 'phase-change',
            name: 'Change',
            steps: [{ id: 'c1', intent: 'Patch login' }],
          },
        ],
      },
      false,
      {
        schemaVersion: 1,
        source: 'plan',
        purpose: 'execution',
        items: [
          {
            id: 'd1',
            title: 'Inspect login callers',
            status: 'active',
            sourceRef: 'd1',
          },
        ],
      },
    );
    expect(shown?.steps?.map((step) => step.title)).toEqual([
      'Discover',
      'Change',
    ]);
  });

  it('does not mark a phase done from completed plan step ids alone', () => {
    const view = planArtifactToFollowView(
      {
        objective: 'Campaign',
        phases: [
          {
            id: 'phase-change',
            name: 'Change',
            steps: [{ id: 'c1', intent: 'Patch login' }],
          },
          {
            id: 'phase-verify',
            name: 'Verify',
            steps: [{ id: 'v1', intent: 'Run checks' }],
          },
        ],
      },
      true,
      null,
      new Set(['c1']),
      undefined,
      {
        activePhaseId: 'phase-change',
        completedPhaseIds: [],
        phaseStatus: 'running',
        phases: [
          { id: 'phase-change', status: 'active' },
          { id: 'phase-verify', status: 'pending' },
        ],
      },
    );
    expect(view?.steps?.map((step) => [step.title, step.status])).toEqual([
      ['Change', 'active'],
      ['Verify', 'pending'],
    ]);
  });

  it('returns null when plan has no structured steps (Build banner only)', () => {
    const view = planArtifactToFollowView(
      {
        objective: 'I need you to redesign how HTTP checks work…',
        phases: [{ name: 'Change', steps: [] }],
      },
      false,
      {
        schemaVersion: 1,
        source: 'agent',
        purpose: 'execution',
        title: 'Campaign checklist',
        items: [
          {
            id: 'slice_1',
            title: 'I need you to redesign how HTTP checks work…',
            status: 'active',
          },
        ],
      },
    );
    expect(view).toBeNull();
  });
});
