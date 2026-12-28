# @mitii/ui-react

Props-only React components shared by Mitii Desktop and the VS Code webview. Each component takes data and callbacks and renders markup with documented class names; hosts supply styling (shared `--mitii-*` tokens come from `@mitii/ui-theme`).

## Responsibility

Own UI that must look and behave the same in every shell:

| Component | Purpose |
|---|---|
| `PendingPlanBanner` | Strip shown when a plan awaits hand-off to Agent mode. |
| `ConvergeReportBanner` | Post-Build W10 converge strip (converged / gaps vs plan). |
| `MemoryPanel` | Workspace memory list with a compose box. |
| `CheckpointPanel` | Checkpoint list with restore / review / delete / clear. |
| `ModelQuickSelect` | Model picker with filter, custom model id, and profile shortcut. Optional `profiles` + `onSelectProfile` turn it into one combined Profile / Model menu (trigger reads `Profile · model`). |
| `ComposerControls` | Mode, approval (or DB access), and thoroughness pickers. Lives in `composer-controls/` with default option catalogs; see its README. |
| `ReviewFindingChip` / `summarizeReviewFindings` | Review-finding DTO and open/fixed/complete split for the composer review strip. See `working-tree-review/`. |
| `TokenBudgetAllocation` | Context-window allocation bar and legend. |
| `TokenMeter` | Token chip + compact popover: totals, cost, and context section bars. Split under `token-meter/`. A breakdown with `source: 'provider_reported'` means `totalTokens` is the last request's measured input; `cachedTokens`, when present, is shown as that request's cached share. |
| `TokenBudgetEditor` | Allocation chart, Simple sliders, optional Advanced policy fields; includes `NumberField` and `SliderField`. |

Helpers: `emptyTokenUsage`, `addTurnTokens`, `cacheHitRatio`, `formatCompact`, `formatPct`, `formatDuration`, `buildChallengePlanPrompt` (G3/D23 staff-review prompt for Plan mode), `extractConvergeOffer` / `buildContinueFromConvergeGapsPrompt` (W10 host converge surface).

## Input / output

Props in, callbacks out. Domain math (budget previews, pricing, policy merge) comes from `@mitii/ui-core`; this package never fetches, never reads host globals, and never imports a host. `react` is a peer dependency.

Hosts tune presentation with explicit props instead of forks: `className` (panel chrome), `placement` / `glyph` / `reportedLabel` / `liveStatsLayout` (`TokenMeter`), `triggerIcon` / `checkIcon` / `showCaret` / `custom` (`ModelQuickSelect`), `icons` / `checkIcon` / `intensityCustom` / `dbAccess` / option-list overrides / `menuAlign` (`ComposerControls`), `hintMode` / `renderFieldHelp` (`TokenBudgetEditor`).

## Class-name contract

Components emit stable class names (`btn`, `btn-primary`, `btn-ghost`, `token-chip*`, `token-popover*`, `slider-field*`, `model-quick-select*`, `composer-controls`, `composer-dropdown*`, …). Each host stylesheet must define them from `--mitii-*` tokens. Ghost buttons use `btn btn-ghost`; the VS Code stylesheet treats `.btn.ghost` and `.btn.btn-ghost` the same.

## Exports

Everything is exported from the package root (`@mitii/ui-react`). No deep imports.

## Failure modes

Components render safe empty states for missing data (no breakdown, no cost rates, empty lists) and clamp numeric input. Invalid numbers in `NumberField` revert to the last committed value on blur.

## Non-responsibilities

- No host messaging, Electron/VS Code APIs, or engine calls.
- No CSS files (tokens live in `@mitii/ui-theme`; component rules stay in each app's stylesheet until stylesheets are split per feature).
- Not shared: Markdown body, the working-tree review bar and composer review strip components (Desktop and VS Code each own theirs; only the finding model is shared, see `working-tree-review/README.md`), and per-field help with docs links (`TokenBudgetFieldHelp` stays in VS Code and plugs in through `renderFieldHelp`).

## Settings catalog

The `mitii.*` settings catalog lives in `@mitii/settings` (`SETTINGS_CATALOG`, nested `DEFAULT_MITII_SETTINGS`, `catalogEntriesForPrefix`). Desktop reads it through `apps/desktop/src/shared/settings.ts`; `node packages/settings/scripts/check-vscode-contributes.mjs` keeps `apps/vscode/package.json` in sync with it. The VS Code webview still hardcodes its fields. Budget settings already route through `@mitii/ui-core` (`deriveLiveTokenBudgetPreview`, `mergeLiveWindowBudgetPolicy`, pin helpers) in both hosts via `TokenBudgetEditor`. Next step: render catalog entries through `NumberField` / `SliderField`.

## Scripts

```bash
pnpm --filter @mitii/ui-react build
pnpm --filter @mitii/ui-react test
```
