import { describe, expect, it } from 'vitest';

import {
  breakdownFromPromptReady,
  carryReportedRequest,
  withReportedRequest,
} from '../src/shared/contextUsage.js';

describe('breakdownFromPromptReady', () => {
  it('builds output / tools / usable tree from prompt_ready budget', () => {
    const breakdown = breakdownFromPromptReady({
      type: 'prompt_ready',
      runId: 'r1',
      status: 'ok',
      totalOmittedTokens: 0,
      totalTruncatedTokens: 0,
      budget: {
        contextWindowTokens: 100_000,
        outputReservedTokens: 20_000,
        inputBudgetTokens: 75_000,
        totalUsedTokens: 12_500,
        withinLimits: true,
        sections: [
          {
            section: 'repository',
            allocatedTokens: 40_000,
            usedTokens: 8_000,
            omittedTokens: 100,
            truncatedTokens: 0,
          },
          {
            section: 'conversation',
            allocatedTokens: 20_000,
            usedTokens: 3_000,
            omittedTokens: 0,
            truncatedTokens: 0,
          },
          {
            section: 'skills',
            allocatedTokens: 5_000,
            usedTokens: 500,
            omittedTokens: 0,
            truncatedTokens: 0,
          },
          {
            section: 'system',
            allocatedTokens: 5_000,
            usedTokens: 1_000,
            omittedTokens: 0,
            truncatedTokens: 0,
          },
          {
            section: 'tools',
            allocatedTokens: 5_000,
            usedTokens: 0,
            omittedTokens: 0,
            truncatedTokens: 0,
          },
        ],
      },
      window: {
        toolSchemaTokens: 5_000,
        usableInputTokens: 75_000,
        repositoryTokens: 40_000,
        conversationTokens: 20_000,
        planTokens: 0,
        skillsTokens: 5_000,
        systemTokens: 5_000,
      },
      at: new Date().toISOString(),
    });

    expect(breakdown).not.toBeNull();
    expect(breakdown!.source).toBe('prompt_budget');
    expect(breakdown!.contextWindow).toBe(100_000);
    expect(breakdown!.totalTokens).toBe(12_500);
    expect(breakdown!.tree!.map((n) => n.id)).toEqual([
      'output',
      'tools',
      'usable',
    ]);
    const usable = breakdown!.tree!.find((n) => n.id === 'usable');
    const childIds = usable?.children?.map((c) => c.id) ?? [];
    expect(childIds).toContain('repository');
    expect(childIds).toContain('conversation');
    expect(childIds).toContain('skills');
    expect(breakdown!.slices.map((slice) => slice.id)).toContain('mcp');
    expect(breakdown!.slices.map((slice) => slice.id)).toContain('memory');
    expect(breakdown!.slices.find((slice) => slice.id === 'skills')?.tokens).toBe(500);
  });

  it('splits MCP tokens out of the tools slice', () => {
    const breakdown = breakdownFromPromptReady({
      type: 'prompt_ready',
      budget: {
        contextWindowTokens: 100_000,
        outputReservedTokens: 20_000,
        inputBudgetTokens: 75_000,
        totalUsedTokens: 2_000,
        withinLimits: true,
        sections: [
          {
            section: 'tools',
            allocatedTokens: 5_000,
            usedTokens: 1_200,
            omittedTokens: 0,
            truncatedTokens: 0,
          },
        ],
      },
      window: {
        toolSchemaTokens: 5_000,
        usableInputTokens: 75_000,
        repositoryTokens: 0,
        conversationTokens: 0,
        planTokens: 0,
        skillsTokens: 0,
        systemTokens: 0,
        mcpTokens: 400,
      },
    });
    expect(breakdown!.slices.find((slice) => slice.id === 'mcp')?.tokens).toBe(400);
    expect(breakdown!.slices.find((slice) => slice.id === 'tools')?.tokens).toBe(800);
  });

  it('returns null for non-prompt_ready events', () => {
    expect(breakdownFromPromptReady({ type: 'model_turn' })).toBeNull();
  });
});

function plannedBreakdown(totalUsedTokens: number) {
  return breakdownFromPromptReady({
    type: 'prompt_ready',
    budget: {
      contextWindowTokens: 100_000,
      outputReservedTokens: 20_000,
      inputBudgetTokens: 75_000,
      totalUsedTokens,
      withinLimits: true,
      sections: [
        { section: 'repository', allocatedTokens: 40_000, usedTokens: 8_000, omittedTokens: 0, truncatedTokens: 0 },
      ],
    },
  })!;
}

describe('withReportedRequest', () => {
  it('fills the bar from the last request input tokens and shows its cached share', () => {
    const planned = plannedBreakdown(12_500);
    const reported = withReportedRequest(planned, { inputTokens: 41_000, cacheHitTokens: 30_000 }, 0)!;
    expect(reported.source).toBe('provider_reported');
    expect(reported.totalTokens).toBe(41_000);
    expect(reported.fillRatio).toBeCloseTo(0.41);
    expect(reported.cachedTokens).toBe(30_000);
    expect(reported.slices).toEqual(planned.slices);
    expect(reported.tree).toEqual(planned.tree);
  });

  it('leaves the cached share out when the provider did not report it', () => {
    const first = withReportedRequest(plannedBreakdown(1), { inputTokens: 9_000, cacheHitTokens: 4_000 }, 0);
    const next = withReportedRequest(first, { inputTokens: 10_000 }, 0)!;
    expect(next.totalTokens).toBe(10_000);
    expect('cachedTokens' in next).toBe(false);
  });

  it('keeps a reported 0 cached and clamps cached to the input', () => {
    expect(withReportedRequest(undefined, { inputTokens: 500, cacheHitTokens: 0 }, 8_000)!.cachedTokens).toBe(0);
    expect(withReportedRequest(undefined, { inputTokens: 500, cacheHitTokens: 900 }, 8_000)!.cachedTokens).toBe(500);
  });

  it('builds a bar without a prompt plan when the window is known, and caps fill at 1', () => {
    const reported = withReportedRequest(undefined, { inputTokens: 12_000 }, 8_000)!;
    expect(reported.contextWindow).toBe(8_000);
    expect(reported.fillRatio).toBe(1);
    expect(reported.slices).toEqual([]);
  });

  it('keeps the allocation view when nothing usable was reported', () => {
    const planned = plannedBreakdown(12_500);
    expect(withReportedRequest(planned, { inputTokens: 0 }, 0)).toBe(planned);
    expect(withReportedRequest(undefined, { inputTokens: 5_000 }, 0)).toBeUndefined();
  });
});

describe('carryReportedRequest', () => {
  it('keeps the last measured request when a new prompt plan arrives', () => {
    const reported = withReportedRequest(plannedBreakdown(1), { inputTokens: 41_000, cacheHitTokens: 30_000 }, 0);
    const replanned = carryReportedRequest(plannedBreakdown(2_000), reported);
    expect(replanned.totalTokens).toBe(41_000);
    expect(replanned.cachedTokens).toBe(30_000);
    expect(replanned.source).toBe('provider_reported');
  });

  it('uses the new plan before any request was measured', () => {
    const planned = plannedBreakdown(2_000);
    expect(carryReportedRequest(planned, plannedBreakdown(1))).toBe(planned);
    expect(carryReportedRequest(planned, undefined)).toBe(planned);
  });
});
