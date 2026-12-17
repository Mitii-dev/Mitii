/** Agent / engine knobs for Developer settings. */

import type { SettingsModel } from '../useSettingsPanelModel.js';
import { SettingsSection, Field } from '../fields.js';

export function AgentFeature({ m }: { m: SettingsModel }) {
  const { tab, draft, patch } = m;

  return tab === 'debug' ? (
    <SettingsSection
      title="Agent & engine"
      description="Runtime behavior for task lists, orchestration, and apply_patch."
    >
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={draft.agent.taskListAutoAdvance}
          onChange={(e) =>
            patch({
              agent: { taskListAutoAdvance: e.target.checked },
            })
          }
        />
        Task list auto-advance
      </label>
      <Field id="engineImpl" label="Engine implementation">
        <select
          id="engineImpl"
          value={draft.engine.implementation}
          onChange={(e) =>
            patch({
              engine: {
                implementation: e.target.value as 'legacy' | 'v8',
              },
            })
          }
        >
          <option value="v8">V8 (sole orchestrator)</option>
          <option value="legacy">Legacy (alias → v8)</option>
        </select>
      </Field>
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={draft.tools.applyPatch.fuzzyMatch}
          onChange={(e) =>
            patch({
              tools: {
                applyPatch: { fuzzyMatch: e.target.checked },
              },
            })
          }
        />
        Fuzzy match for apply_patch
      </label>
    </SettingsSection>
  ) : null;
}
