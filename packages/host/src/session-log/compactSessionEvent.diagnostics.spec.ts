import { describe, expect, it } from 'vitest';
import type { RunEvent } from '@mitii/sdk';

import { compactEvent } from './compactSessionEvent.js';

const limits = {};
const at = '2026-12-26T00:00:00.000Z';

describe('compactEvent run diagnostics', () => {
  it('keeps the routing vote on decision_made', () => {
    const line = compactEvent(
      {
        type: 'decision_made',
        runId: 'r1',
        at,
        route: 'diagnose',
        taskBand: 'medium',
        taskSizeSource: 'default',
        direction: {
          primaryTaskIntent: 'diagnose',
          fallback: true,
          reasonCodes: ['assess_llm_retry', 'assess_llm_fallback_deterministic'],
        },
      } as RunEvent,
      limits,
    );
    expect(line).toMatchObject({
      route: 'diagnose',
      taskSizeSource: 'default',
      direction: {
        primaryTaskIntent: 'diagnose',
        fallback: true,
        reasonCodes: ['assess_llm_retry', 'assess_llm_fallback_deterministic'],
      },
    });
  });

  it('keeps cache, request size, and compaction on model_turn', () => {
    const line = compactEvent(
      {
        type: 'model_turn',
        runId: 'r1',
        at,
        turnIndex: 3,
        inputTokens: 9_000,
        outputTokens: 40,
        cacheHitTokens: 6_000,
        cacheMissTokens: 3_000,
        messageCount: 41,
        compactionPressure: 'warn',
        compactionStages: ['soft_tool_stubs'],
        retryCount: 1,
      } as RunEvent,
      limits,
    );
    expect(line).toMatchObject({
      turnIndex: 3,
      cacheHitTokens: 6_000,
      cacheMissTokens: 3_000,
      messageCount: 41,
      compactionPressure: 'warn',
      compactionStages: ['soft_tool_stubs'],
      retryCount: 1,
    });
  });

  it('keeps runner status and declared command results on verification_completed', () => {
    const declaredChecks = [
      {
        command: 'npm run test',
        outcome: 'missing_output',
        expectedExit: 0,
        expectOutput: '# fail 0',
        exitCode: 0,
        outputTail: 'ℹ pass 12\nℹ fail 0',
      },
    ];
    const line = compactEvent(
      {
        type: 'verification_completed',
        runId: 'r1',
        at,
        status: 'implemented_unverified',
        reasonCodes: ['agent_verify_failed'],
        runnerStatus: 'passed',
        runnerReasonCodes: ['verify_runner_passed'],
        declaredChecks,
      } as RunEvent,
      limits,
    );
    expect(line).toMatchObject({
      status: 'implemented_unverified',
      runnerStatus: 'passed',
      runnerReasonCodes: ['verify_runner_passed'],
      declaredChecks,
    });
  });

  it('keeps per-check results and the truncation flag on verification_completed', () => {
    const checks = [
      { checkId: 'root:typecheck', kind: 'typecheck', outcome: 'failed', summary: 'TS2415 in src/old.ts' },
    ];
    const line = compactEvent(
      {
        type: 'verification_completed',
        runId: 'r1',
        at,
        status: 'implemented_unverified',
        reasonCodes: ['checks_failed'],
        checks,
        diagnostics: [],
        warnings: [],
        truncated: true,
      } as RunEvent,
      limits,
    );
    expect(line).toMatchObject({ checks, truncated: true });
  });

  it('keeps the tool effect class on tool events', () => {
    const line = compactEvent(
      {
        type: 'tool_completed',
        runId: 'r1',
        at,
        callId: 'c1',
        toolName: 'apply_patch',
        effect: 'mutate',
        status: 'succeeded',
        summary: 'patches=1 paths=src/a.ts',
      } as RunEvent,
      limits,
    );
    expect(line).toMatchObject({ toolName: 'apply_patch', effect: 'mutate' });
  });

  it('keeps why discovery stopped on stage_completed', () => {
    const line = compactEvent(
      {
        type: 'stage_completed',
        runId: 'r1',
        at,
        stage: 'discovery',
        discoveryStop: { reasonCode: 'discovery_dig_verdict_stable', modelTurns: 4 },
      } as RunEvent,
      limits,
    );
    expect(line).toMatchObject({
      stage: 'discovery',
      discoveryStop: { reasonCode: 'discovery_dig_verdict_stable', modelTurns: 4 },
    });
  });

  it('keeps why the plan gate refused a draft on stage_completed', () => {
    const planRejection = {
      reasonCode: 'plan_quality_failed',
      qualityCodes: ['plan_quality_no_concrete_targets'],
      concreteTargets: 0,
    };
    const line = compactEvent(
      { type: 'stage_completed', runId: 'r1', at, stage: 'plan_ready', planRejection } as RunEvent,
      limits,
    );
    expect(line).toMatchObject({ stage: 'plan_ready', planRejection });
  });
});
