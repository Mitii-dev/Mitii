import { createFileSystemSkillsCatalog } from './skillsCatalog.js';

describe('bundled clarification skill', () => {
  it('loads the SKILL.md body from the default catalog', async () => {
    const catalog = createFileSystemSkillsCatalog();
    const body = await catalog.loadBody?.('clarification');
    expect(body?.content).toContain(
      'Decide from the ask and the files already observed',
    );
    expect(body?.content).toContain('## Decide');
    expect(body?.content).toContain('D17 leftovers');
    expect(body?.content).not.toContain(
      'Ask only when the next step would otherwise guess a different outcome.',
    );
  });
});
