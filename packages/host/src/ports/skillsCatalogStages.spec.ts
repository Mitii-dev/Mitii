import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { SkillsPipeline, SKILLS_SCHEMA_VERSION } from '@mitii/v8';

import { createFileSystemSkillsCatalog, loadDiskSkills } from './skillsCatalog.js';

describe('skill stages frontmatter', () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'mitii-skill-stages-'));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('maps stages and drops unknown values', async () => {
    const dir = join(root, '.mitii', 'skills', 'draft-only');
    await mkdir(dir, { recursive: true });
    await writeFile(
      join(dir, 'SKILL.md'),
      `---
name: draft-only
description: Used only while writing a plan.
routes: [plan]
stages: [plan_draft, not_a_stage]
---

# Draft only
`,
      'utf8',
    );
    const skills = await loadDiskSkills({
      workspaceRoot: root,
      includeBundled: false,
      includeDefaults: false,
    });
    expect(skills.find((skill) => skill.id === 'draft-only')?.stages).toEqual(['plan_draft']);
  });

  it('declares bundled planning skills for plan drafts and execution skills for the tool loop', async () => {
    const skills = await loadDiskSkills({ workspaceRoot: root });
    const stagesOf = (id: string) => skills.find((skill) => skill.id === id)?.stages;
    expect(stagesOf('planning-visible')).toEqual(['plan_draft']);
    expect(stagesOf('agent-internal-planning')).toEqual(['plan_draft']);
    expect(stagesOf('agent-plan-execution')).toEqual(['tool_loop']);
    expect(stagesOf('agent-fast-track')).toEqual(['tool_loop']);
    expect(stagesOf('safety-always')).toBeUndefined();
  });

  it('keeps planning skills out of the execute tool loop even when the plan pins them', async () => {
    const pipeline = new SkillsPipeline({
      catalog: createFileSystemSkillsCatalog({ workspaceRoot: root }),
    });
    const result = await pipeline.select({
      schemaVersion: SKILLS_SCHEMA_VERSION,
      query: 'Add config-driven run profiles',
      mode: 'agent',
      route: 'execute',
      evidence: { primaryIntent: 'feature', secondaryIntents: [] },
      requiredSkillIds: ['planning-visible', 'agent-plan-execution'],
      stage: 'tool_loop',
    });
    const ids = result.instructions.map((skill) => skill.id);
    expect(ids).toContain('agent-plan-execution');
    expect(ids).not.toContain('planning-visible');
    expect(ids).not.toContain('agent-internal-planning');
    expect(ids).not.toContain('agent-fast-track');
    expect(result.omissions).toContainEqual({ skillId: 'planning-visible', reason: 'stage_mismatch' });
  });

  it('does not auto-match agent-plan-execution without a plan', async () => {
    const pipeline = new SkillsPipeline({
      catalog: createFileSystemSkillsCatalog({ workspaceRoot: root }),
    });
    const result = await pipeline.select({
      schemaVersion: SKILLS_SCHEMA_VERSION,
      query: 'Fix the null crash in the profile loader',
      mode: 'agent',
      route: 'execute',
      evidence: { primaryIntent: 'bugfix', secondaryIntents: [] },
      stage: 'tool_loop',
    });
    expect(result.instructions.map((skill) => skill.id)).not.toContain('agent-plan-execution');
  });
});
