/**
 * Desktop settings — full parity with VS Code `mitii.*` configuration.
 * Catalog and defaults come from @mitii/settings (single source of truth).
 * Secrets never live in these JSON files.
 */

import type { DesktopAgentMode } from './protocol.js';
import {
  DEFAULT_DESKTOP_SETTINGS,
  SETTINGS_CATALOG,
  catalogEntriesForPrefix,
  type DesktopSettings,
  type SettingsCatalogEntry,
} from '@mitii/settings';

export {
  DEFAULT_DESKTOP_SETTINGS,
  SETTINGS_CATALOG,
  catalogEntriesForPrefix,
  type DesktopSettings,
  type SettingsCatalogEntry,
};

export type DesktopProviderType =
  | 'echo'
  | 'openai-compatible'
  | 'anthropic'
  | 'gemini';

export type DesktopProviderPreset =
  | 'echo'
  | 'ollama'
  | 'ollama-cloud'
  | 'lm-studio'
  | 'openai'
  | 'openrouter'
  | 'deepseek'
  | 'azure-openai'
  | 'openai-compatible'
  | 'anthropic'
  | 'gemini';

export type { DesktopAgentMode };

export const PROVIDER_PRESET_OPTIONS: Array<{
  id: DesktopProviderPreset;
  label: string;
  type: DesktopProviderType;
  /** Default API base URL applied when the preset is selected. */
  baseUrl: string;
  /** Optional default model applied when the preset is selected. */
  model?: string;
}> = [
  { id: 'echo', label: 'Echo (local stub)', type: 'echo', baseUrl: '', model: 'echo' },
  {
    id: 'ollama',
    label: 'Ollama',
    type: 'openai-compatible',
    baseUrl: 'http://localhost:11434/v1',
  },
  {
    id: 'ollama-cloud',
    label: 'Ollama Cloud',
    type: 'openai-compatible',
    baseUrl: 'https://ollama.com/v1',
  },
  {
    id: 'lm-studio',
    label: 'LM Studio',
    type: 'openai-compatible',
    baseUrl: 'http://localhost:1234/v1',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    type: 'openai-compatible',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    type: 'openai-compatible',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/gpt-4o-mini',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    type: 'openai-compatible',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
  },
  {
    id: 'azure-openai',
    label: 'Azure OpenAI',
    type: 'openai-compatible',
    baseUrl:
      'https://YOUR_RESOURCE.openai.azure.com/openai/deployments/YOUR_DEPLOYMENT',
    model: 'gpt-4o-mini',
  },
  {
    id: 'openai-compatible',
    label: 'OpenAI-compatible (/v1)',
    type: 'openai-compatible',
    baseUrl: 'http://localhost:11434/v1',
  },
  {
    id: 'anthropic',
    label: 'Anthropic (Claude)',
    type: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    model: 'claude-sonnet-4-5',
  },
  {
    id: 'gemini',
    label: 'Gemini',
    type: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com',
    model: 'gemini-2.5-flash',
  },
];

export type SettingsTabId =
  | 'profiles'
  | 'context'
  | 'autocomplete'
  | 'scm'
  | 'index'
  | 'integrations'
  | 'locations'
  | 'debug';

/**
 * Enterprise nav: who you talk to → what you attach → inline complete →
 * source control prefs → workspace index → external services → places → power tools.
 */
export const SETTINGS_TABS: Array<{ id: SettingsTabId; label: string }> = [
  { id: 'profiles', label: 'Providers' },
  { id: 'context', label: 'Context' },
  { id: 'autocomplete', label: 'Autocomplete' },
  { id: 'scm', label: 'Source Control' },
  { id: 'index', label: 'Index' },
  { id: 'integrations', label: 'Integrations' },
  { id: 'locations', label: 'Locations' },
  { id: 'debug', label: 'Developer' },
];

const LEGACY_SETTINGS_TABS: Record<string, SettingsTabId> = {
  storage: 'locations',
  workspaces: 'locations',
  features: 'index',
};

/** Map legacy Storage/Workspaces ids (and unknown values) onto the current tabs. */
export function normalizeSettingsTabId(value: unknown): SettingsTabId {
  if (typeof value === 'string') {
    if (LEGACY_SETTINGS_TABS[value]) return LEGACY_SETTINGS_TABS[value]!;
    if (SETTINGS_TABS.some((tab) => tab.id === value)) {
      return value as SettingsTabId;
    }
  }
  return 'profiles';
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** Deep-merge settings; arrays replace, objects merge. */
export function mergeDesktopSettings(
  partial: unknown,
  base: DesktopSettings = structuredClone(DEFAULT_DESKTOP_SETTINGS),
): DesktopSettings {
  if (!isPlainObject(partial)) {
    return lockAutocomplete(
      alignSemanticIndexEnabled(
        migrateLegacyEngineImplementation(structuredClone(base)),
      ),
    );
  }
  return lockAutocomplete(
    alignSemanticIndexEnabled(
      migrateLegacyEngineImplementation(
        deepMerge(base as Record<string, unknown>, partial) as DesktopSettings,
        partial,
      ),
    ),
  );
}

/**
 * Keep `semanticIndex.enabled` aligned with `source`. The Index UI turns the
 * feature off by setting source=`disabled`; older defaults left enabled=false
 * with source=bundled, which skipped vectors.
 */
export function alignSemanticIndexEnabled(
  settings: DesktopSettings,
): DesktopSettings {
  const source = settings.semanticIndex.source;
  const shouldEnable = source !== 'disabled';
  if (settings.semanticIndex.enabled === shouldEnable) return settings;
  return {
    ...settings,
    semanticIndex: {
      ...settings.semanticIndex,
      enabled: shouldEnable,
      ...(shouldEnable &&
      (settings.semanticIndex.backend === 'disabled' ||
        settings.semanticIndex.backend === 'auto')
        ? {
            backend:
              source === 'bundled' ||
              source === 'ollama' ||
              source === 'openai-compatible'
                ? source
                : ('bundled' as const),
          }
        : {}),
    },
  };
}

/**
 * Fold the pre-SSOT `agent.engineImplementation` into `engine.implementation`
 * (an explicit `engine.implementation` in the overlay wins) and drop the old key.
 */
export function migrateLegacyEngineImplementation(
  settings: DesktopSettings,
  overlay?: Record<string, unknown>,
): DesktopSettings {
  const agent = settings.agent as Record<string, unknown> | undefined;
  if (!agent || !('engineImplementation' in agent)) return settings;
  const legacy = agent.engineImplementation;
  const overlayEngine = overlay?.engine;
  const overlaySetsEngine =
    isPlainObject(overlayEngine) && typeof overlayEngine.implementation === 'string';
  const { engineImplementation: _drop, ...restAgent } = agent;
  void _drop;
  const engine = { ...settings.engine };
  if (!overlaySetsEngine && (legacy === 'legacy' || legacy === 'v8')) {
    engine.implementation = legacy;
  }
  return {
    ...settings,
    agent: restAgent as DesktopSettings['agent'],
    engine,
  };
}

/** Desktop FIM is not shipped yet — keep autocomplete permanently off. */
function lockAutocomplete(settings: DesktopSettings): DesktopSettings {
  if (!settings.autocomplete.enabled) return settings;
  return {
    ...settings,
    autocomplete: {
      ...settings.autocomplete,
      enabled: false,
    },
  };
}

function deepMerge(
  base: Record<string, unknown>,
  overlay: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(overlay)) {
    if (value === undefined) continue;
    const current = out[key];
    if (isPlainObject(current) && isPlainObject(value)) {
      out[key] = deepMerge(current, value);
    } else {
      out[key] = value;
    }
  }
  return out;
}

function looksLikeOllamaUrl(baseUrl?: string): boolean {
  if (!baseUrl?.trim()) return false;
  return /ollama|11434/i.test(baseUrl);
}

/** Keep chat tags in sync with Ollama Cloud / local cloud-proxy aliases. */
export function normalizeDesktopProviderModel(
  model: string,
  baseUrl?: string,
): string {
  const trimmed = model.trim();
  if (!trimmed || !looksLikeOllamaUrl(baseUrl)) return trimmed;
  if (/:cloud$/i.test(trimmed) || /:\d+b-cloud$/i.test(trimmed)) return trimmed;
  const known: Record<string, string> = {
    'qwen3.5:397b': 'qwen3.5:cloud',
    'qwen3.5:397b-a17b': 'qwen3.5:cloud',
  };
  const alias = known[trimmed.toLowerCase()];
  if (alias) return alias;
  if (/ollama\.com/i.test(baseUrl ?? '')) {
    const sized = trimmed.match(/^([a-z0-9._/-]+):(\d+b)$/i);
    if (sized) return `${sized[1]}:${sized[2]}-cloud`;
  }
  return trimmed;
}

/** Map to `.mitii/config.json` (CLI/ACP compatible subset, no secrets). */
export function settingsToMitiiConfigFile(
  settings: DesktopSettings,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    provider: settings.provider.type,
    providerPreset: settings.provider.preset,
    defaultMode:
      settings.ui.defaultMode === 'plan' || settings.ui.defaultMode === 'agent'
        ? settings.ui.defaultMode
        : 'ask',
  };
  const model = normalizeDesktopProviderModel(
    settings.provider.model,
    settings.provider.baseUrl,
  );
  if (model) payload.model = model;
  if (settings.provider.baseUrl.trim()) {
    payload.baseUrl = settings.provider.baseUrl.trim();
  }
  if (settings.search.searxngBaseUrl.trim()) {
    payload.searxngBaseUrl = settings.search.searxngBaseUrl.trim();
  }
  payload.embeddingSource = settings.semanticIndex.enabled
    ? settings.semanticIndex.source === 'disabled'
      ? 'bundled'
      : settings.semanticIndex.source
    : 'disabled';
  if (settings.semanticIndex.model.trim()) {
    payload.embeddingModel = settings.semanticIndex.model.trim();
  }
  if (settings.semanticIndex.dimensions > 0) {
    payload.embeddingDimensions = settings.semanticIndex.dimensions;
  }
  if (settings.loopPolicy.enabled) {
    const { enabled, ...thresholds } = settings.loopPolicy;
    payload.loopPolicy = { enabled, thresholds };
  }
  return payload;
}

export function mitiiConfigFileToSettings(
  raw: Record<string, unknown>,
  base?: DesktopSettings,
): DesktopSettings {
  const next = mergeDesktopSettings(base);
  if (typeof raw.provider === 'string') {
    next.provider.type = raw.provider as DesktopSettings['provider']['type'];
  }
  if (typeof raw.providerPreset === 'string') {
    next.provider.preset =
      raw.providerPreset as DesktopSettings['provider']['preset'];
  }
  if (typeof raw.model === 'string') next.provider.model = raw.model;
  if (typeof raw.baseUrl === 'string') next.provider.baseUrl = raw.baseUrl;
  if (typeof raw.searxngBaseUrl === 'string') {
    next.search.searxngBaseUrl = raw.searxngBaseUrl;
  }
  if (
    raw.embeddingSource === 'bundled' ||
    raw.embeddingSource === 'ollama' ||
    raw.embeddingSource === 'openai-compatible' ||
    raw.embeddingSource === 'disabled'
  ) {
    next.semanticIndex.source = raw.embeddingSource;
    next.semanticIndex.enabled = raw.embeddingSource !== 'disabled';
    if (raw.embeddingSource === 'disabled') {
      next.semanticIndex.backend = 'disabled';
    } else if (
      next.semanticIndex.backend === 'disabled' ||
      next.semanticIndex.backend === 'auto'
    ) {
      next.semanticIndex.backend = raw.embeddingSource;
    }
  }
  if (typeof raw.embeddingModel === 'string') {
    next.semanticIndex.model = raw.embeddingModel;
  }
  if (typeof raw.embeddingDimensions === 'number' && raw.embeddingDimensions > 0) {
    next.semanticIndex.dimensions = Math.floor(raw.embeddingDimensions);
  }
  if (raw.loopPolicy && typeof raw.loopPolicy === 'object') {
    const lp = raw.loopPolicy as Record<string, unknown>;
    if (lp.enabled === true && lp.thresholds && typeof lp.thresholds === 'object') {
      next.loopPolicy = {
        ...next.loopPolicy,
        enabled: true,
        ...(lp.thresholds as Record<string, number>),
      } as DesktopSettings['loopPolicy'];
    }
  }
  return next;
}

/** Env injected into the engine from settings + optional API keys. */
export function settingsToEngineEnv(
  settings: DesktopSettings,
  options: { apiKey?: string; searchApiKey?: string } = {},
): Record<string, string> {
  const env: Record<string, string> = {
    MITII_PROVIDER: String(settings.provider.type),
    MITII_PROVIDER_PRESET: String(settings.provider.preset),
  };
  if (settings.provider.model.trim()) {
    env.MITII_MODEL = normalizeDesktopProviderModel(
      settings.provider.model,
      settings.provider.baseUrl,
    );
  }
  if (settings.provider.baseUrl.trim()) {
    env.MITII_BASE_URL = settings.provider.baseUrl.trim();
  }
  const contextWindow = Math.max(
    0,
    Math.floor(Number(settings.provider.contextWindow) || 0),
  );
  if (contextWindow > 0) {
    env.MITII_CONTEXT_WINDOW = String(contextWindow);
  }
  const maxOut = Math.max(
    0,
    Math.floor(Number(settings.provider.maximumOutputTokens) || 0),
  );
  if (maxOut > 0) {
    env.MITII_MAXIMUM_OUTPUT_TOKENS = String(maxOut);
  }
  if (settings.search.searxngBaseUrl.trim()) {
    env.MITII_SEARXNG_URL = settings.search.searxngBaseUrl.trim();
  }
  if (settings.provider.type === 'echo') {
    env.MITII_FORCE_ECHO = '1';
  } else {
    env.MITII_FORCE_ECHO = '0';
  }
  if (!settings.skills.workspace.enabled) {
    env.MITII_DISABLE_WORKSPACE_SKILLS = '1';
  }
  if (!settings.agent.taskListAutoAdvance) {
    env.MITII_TASK_LIST_AUTO_ADVANCE = '0';
  }
  if (settings.engine.implementation === 'legacy') {
    env.MITII_ENGINE_IMPLEMENTATION = 'legacy';
  } else {
    env.MITII_ENGINE_IMPLEMENTATION = 'v8';
  }
  if (settings.tools.applyPatch.fuzzyMatch) {
    env.MITII_APPLY_PATCH_FUZZY = '1';
  }

  // Host process sandbox (seatbelt/bwrap/docker). Default ON when unset so
  // selective node/pnpm verify runs fail-closed outside the workspace.
  // Explicit `enabled: false` still disables.
  const sandboxExplicit = settings.safety.sandbox.enabled;
  const sandboxOn = sandboxExplicit !== false;
  if (sandboxOn) {
    env.MITII_SANDBOX = '1';
    env.MITII_SANDBOX_NETWORK = String(
      settings.safety.sandbox.network ??
        (settings.safety.approvalMode === 'pilot' ? 'allow' : 'deny'),
    );
    env.MITII_SANDBOX_BACKEND = String(settings.safety.sandbox.backend);
    const lifecycle = settings.safety.sandbox.lifecycle;
    if (lifecycle === 'session' || lifecycle === 'ephemeral') {
      env.MITII_SANDBOX_LIFECYCLE = lifecycle;
    }
  } else {
    env.MITII_SANDBOX = '0';
  }

  if (options.apiKey?.trim()) {
    const key = options.apiKey.trim();
    env.MITII_API_KEY = key;
    if (settings.provider.type === 'anthropic') {
      env.MITII_ANTHROPIC_API_KEY = key;
    }
    if (settings.provider.type === 'gemini') {
      env.MITII_GEMINI_API_KEY = key;
    }
  }
  if (options.searchApiKey?.trim()) {
    env.BRAVE_API_KEY = options.searchApiKey.trim();
    env.MITII_SEARCH_API_KEY = options.searchApiKey.trim();
  }

  // Pass serialized desktop settings for hosts that read MITII_DESKTOP_SETTINGS_JSON
  env.MITII_DESKTOP_SETTINGS_JSON = JSON.stringify(settings);
  return env;
}

/**
 * Whether applying `next` (and optional secret changes) must restart the
 * desktop engine process. Renderer-only fields (ui / onboarding / autocomplete)
 * do not force a restart so an in-flight chat run can keep streaming.
 */
export function settingsRequireEngineRestart(
  previous: DesktopSettings,
  next: DesktopSettings,
  options: {
    apiKeyChanged?: boolean;
    searchApiKeyChanged?: boolean;
  } = {},
): boolean {
  if (options.apiKeyChanged || options.searchApiKeyChanged) return true;

  const stripRendererOnly = (settings: DesktopSettings): unknown => {
    const clone = structuredClone(
      settings as unknown as Record<string, unknown>,
    );
    delete clone.ui;
    delete clone.onboarding;
    delete clone.autocomplete;
    return clone;
  };

  return (
    JSON.stringify(stripRendererOnly(previous)) !==
    JSON.stringify(stripRendererOnly(next))
  );
}

export function getSettingAtPath(
  settings: DesktopSettings,
  dotted: string,
): unknown {
  const parts = dotted.replace(/^mitii\./, '').split('.');
  let cur: unknown = settings;
  for (const part of parts) {
    if (!isPlainObject(cur) || !(part in cur)) return undefined;
    cur = cur[part];
  }
  return cur;
}

export function setSettingAtPath(
  settings: DesktopSettings,
  dotted: string,
  value: unknown,
): DesktopSettings {
  const parts = dotted.replace(/^mitii\./, '').split('.');
  const clone = structuredClone(settings) as Record<string, unknown>;
  let cur: Record<string, unknown> = clone;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const part = parts[i]!;
    const next = cur[part];
    if (!isPlainObject(next)) {
      cur[part] = {};
    }
    cur = cur[part] as Record<string, unknown>;
  }
  cur[parts[parts.length - 1]!] = value;
  return clone as DesktopSettings;
}
