import { describe, expect, it } from 'vitest';

import {
  buildContinueFromConvergeGapsPrompt,
  buildFreshContextVerifierPrompt,
  buildSendSelectedTodosPrompt,
  extractConvergeOffer,
} from '../src/convergeOffer.js';

describe('extractConvergeOffer (W10 host)', () => {
  it('returns null for skipped or missing converge', () => {
    expect(extractConvergeOffer(null)).toBeNull();
    expect(extractConvergeOffer({})).toBeNull();
    expect(
      extractConvergeOffer({
        converge: {
          status: 'skipped',
          summaryMarkdown: 'skipped',
        },
      }),
    ).toBeNull();
  });

  it('extracts gaps offer with suggested patches', () => {
    const offer = extractConvergeOffer({
      converge: {
        status: 'gaps',
        summaryMarkdown: '2 plan targets untouched.',
        gaps: [{ kind: 'untouched_target_ref', message: 'a' }],
        scopeCreepPaths: ['extra.ts'],
        untouchedPlanTargets: ['src/a.ts'],
        suggestedPatches: {
          openQuestions: ['Wire auth?'],
          gapTasks: [{ title: 'Finish HTTP', write: ['src/a.ts'] }],
        },
      },
    });
    expect(offer).toEqual({
      status: 'gaps',
      summaryMarkdown: '2 plan targets untouched.',
      gapCount: 1,
      scopeCreepPaths: ['extra.ts'],
      untouchedPlanTargets: ['src/a.ts'],
      openQuestions: ['Wire auth?'],
      gapTasks: [{ title: 'Finish HTTP', write: ['src/a.ts'] }],
    });
  });

  it('extracts converged offer', () => {
    const offer = extractConvergeOffer({
      converge: {
        status: 'converged',
        summaryMarkdown: 'Plan phases match work.',
        gaps: [],
        suggestedPatches: { openQuestions: [], gapTasks: [] },
      },
    });
    expect(offer?.status).toBe('converged');
    expect(offer?.gapCount).toBe(0);
  });
});

describe('buildContinueFromConvergeGapsPrompt', () => {
  it('lists gap tasks and open questions', () => {
    const prompt = buildContinueFromConvergeGapsPrompt({
      status: 'gaps',
      summaryMarkdown: 'Needs more work.',
      gapCount: 1,
      scopeCreepPaths: [],
      untouchedPlanTargets: ['src/x.ts'],
      openQuestions: ['Missing verify?'],
      gapTasks: [{ title: 'Add verify', write: ['src/x.ts'] }],
    });
    expect(prompt).toContain('Needs more work.');
    expect(prompt).toContain('Add verify');
    expect(prompt).toContain('Missing verify?');
    expect(prompt).toContain('src/x.ts');
  });
});

describe('buildFreshContextVerifierPrompt (G11)', () => {
  it('stress-tests converge evidence without asking to implement', () => {
    const prompt = buildFreshContextVerifierPrompt({
      objective: 'Fix login null crash',
      offer: {
        status: 'gaps',
        summaryMarkdown: 'Scope creep on Extra.ts.',
        gapCount: 1,
        scopeCreepPaths: ['src/unrelated/Extra.ts'],
        untouchedPlanTargets: [],
        openQuestions: [],
        gapTasks: [],
      },
    });
    expect(prompt).toContain('Fix login null crash');
    expect(prompt).toContain('Fresh-context adversarial review');
    expect(prompt).toContain('src/unrelated/Extra.ts');
    expect(prompt).toContain('Report findings only');
    expect(prompt).not.toMatch(/close the gaps below/i);
  });
});

describe('buildSendSelectedTodosPrompt (multi-agent split)', () => {
  it('scopes Agent work to selected steps', () => {
    const prompt = buildSendSelectedTodosPrompt({
      objective: 'Migrate mitii-bench',
      steps: [
        { title: 'Change: catalog paths', detail: 'Update loader' },
        { title: 'Verify: pnpm test' },
      ],
    });
    expect(prompt).toContain('Migrate mitii-bench');
    expect(prompt).toContain('Change: catalog paths');
    expect(prompt).toContain('Implement only the selected plan steps');
    expect(prompt).not.toMatch(/entire plan/i);
  });
});
