/** Per-tab page titles and descriptions. */

import { type SettingsTabId } from '../../shared/settings.js';

export const PAGE_COPY: Record<
  SettingsTabId,
  { title: string; description: string }
> = {
  profiles: {
    title: 'Providers',
    description:
      'Connect and manage LLM providers. Open one to edit, or add a new connection.',
  },
  context: {
    title: 'Context',
    description:
      'Sources for each turn, workspace memory, and run checkpoints.',
  },
  autocomplete: {
    title: 'Autocomplete',
    description:
      'Inline completion while you type. Not available in Desktop yet.',
  },
  scm: {
    title: 'Source Control',
    description:
      'Commit message style and Code Review visibility. Run jobs from the Git pane.',
  },
  index: {
    title: 'Index',
    description:
      'Lexical search always runs. Optionally enable semantic (vector) indexing.',
  },
  integrations: {
    title: 'Integrations',
    description: 'External services Mitii can call, such as web search.',
  },
  locations: {
    title: 'Locations',
    description:
      'Active workspace folder and where Mitii stores project data.',
  },
  debug: {
    title: 'Developer',
    description: 'Diagnostics and advanced engine controls.',
  },
};
