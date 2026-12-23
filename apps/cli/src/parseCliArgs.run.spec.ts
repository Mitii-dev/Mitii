import { describe, expect, it } from 'vitest';

import { parseCliArgs } from './parseCliArgs/index.js';

describe('parseCliArgs run --auto', () => {
  it('parses run with --auto and prompt', () => {
    const parsed = parseCliArgs([
      'node',
      'mitii',
      'run',
      '--auto',
      'fix tests',
      '--echo',
    ]);
    expect(parsed.command).toBe('run');
    expect(parsed.auto).toBe(true);
    expect(parsed.prompt).toBe('fix tests');
    expect(parsed.forceEcho).toBe(true);
  });

  it('parses --force-planning-depth', () => {
    const parsed = parseCliArgs([
      'node',
      'mitii',
      'run',
      '--auto',
      'fix tests',
      '--force-planning-depth',
      'internal',
    ]);
    expect(parsed.forcePlanningDepth).toBe('internal');
  });
});
