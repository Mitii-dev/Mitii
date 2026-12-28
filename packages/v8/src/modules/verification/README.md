# Verification

The inspector: after a change, it runs the right trusted checks and says whether the work looks done.

## Does
- Maps changed files to projects from the pinned repository state.
- Discovers trusted checks from manifests, selects them under a cap, and executes them through a tool port.
- Normalizes diagnostics (new vs baseline), inspects the diff, and recommends completion.
- Captures and compares build state, builds records, and writes a user summary.
- Owns two data-driven registries in `rules/` that other modules read through the public index:
  - `ENVIRONMENT_FAILURE_SIGNATURES` / `matchEnvironmentFailure(text)`: output lines that mean the environment refused or could not host a command (OS permission, sandbox, missing program, unreachable local service, browser or device runtime that would not start (WebDriver `session not created:` / `SessionNotCreatedError`, `Chrome failed to start`, `DevToolsActivePort file doesn't exist`, `cannot find Chrome binary`; app assertions that merely mention a session do not match), missing configuration such as `<NAME> is missing from your .env`, `environment variable <NAME> is not set`, or `ENOENT … .env`, kind `missing_config`). Such a run proves nothing about the change, so callers report it as blocked or unavailable, never failed. Assertion text such as "expected env to equal 'prod'" does not match.
  - `EXTERNAL_RUNTIME_RUNNERS` / `matchExternalRuntimeRunner(text)`: command or script-body signatures of checks that need a live browser or device. Commands that only list or describe checks never match; `isNonLaunchingCommand(command)` names them (`--list`, `--dry-run`, `--help`, `--version`, or a lone `list` / `help` forwarded after `--`).
  - `EXTERNAL_RUNTIME_CONFIGS` / `matchExternalRuntimeConfig(path)`: runner configuration paths (`wdio.*.conf.*`, `playwright.config.*`, `cypress.config.*`, `nightwatch.conf.*`, `.testcaferc.*`, `.detoxrc*`, `.appiumrc*`). A plan that writes one, or a step that names one, marks the scripts it creates as part of a live-runtime suite.
  - Add or remove an entry to tune either one; no caller hard-codes a tool name.
- Owns the closeout claim table (`rules/closeoutClaims`): `CLOSEOUT_CLAIM_PATTERNS` / `findCloseoutClaims(text)` find success claims in a final answer by class (`verified`, `tests_pass`, `complete_and_working`). A claim negated earlier in its clause ("not verified", "could not pass") or a label whose value reports a non-pass (`Verified: Failed via …`, `Verified: none`) is not a claim. The runtime uses it both to append the correction line (`CLOSEOUT_CLAIM_CORRECTION_PREFIX`, reason code `CLOSEOUT_CLAIM_CORRECTED` = `closeout_claim_corrected`) and in the `closeout_contradicts_verdict` health check, so the two never disagree.

## Contract
Works on a contract: validated input in → pipeline/steps → validated output out. Reason codes explain outcomes.

**Input:** `VerificationInput` (`workspaceRoot`, `pinnedState`, `changedFiles`, `projects`, `verification` requirement, `grant`, optional baseline / `maxChecks` / `widenScope`).
**Output:** `VerificationResult` (checks run, diagnostics, completion recommendation, reason codes); optionally `RepoBuildState` or `VerificationRecord`.

**Pre-existing errors outside the change:** a failed typecheck, build, or diagnostics check whose parsed error diagnostics all sit in unchanged files (relative paths, outside the changed scope) does not fail the task. Completion is accepted as `implemented_unverified` with reason code `residual_out_of_scope_preexisting`. A failed check with no parsed errors, with an error in a changed file, or alongside a failed test still fails with `checks_failed`.
**Diagnostics checks are judged on content:** a `read_diagnostics` call succeeds whatever it finds, so after normalization (`judgeDiagnosticsChecks`) the diagnostics check is `failed` when it reports an error not in the baseline, and `unavailable` when every requested file is in the tool's `uncheckedPaths`. A passing build no longer hides an undeclared name the diagnostics already reported.
**Pipeline:** `VerificationPipeline` stages: `1-map-affected-projects` → `2-discover-checks` → `3-select-checks` → `4-execute-checks` → `5-normalize-diagnostics` → `6-inspect-diff` → `7-recommend-completion`; plus `8-capture-build-state`, `9-build-record`, `10-build-user-summary`
**Ports we offer / need:** needs `VerificationToolExecutorPort` and `VerificationManifestReaderPort`; optional `VerificationRecordStorePort`, `VerificationSyntaxPort`, and `ModuleLoggerPort`. Adapters fulfill them (`InMemoryManifestReader`, `WorkspaceFileSystemManifestReader`, in-memory and file record stores).

## Dependencies
**Upstream (this module uses):** decision-policy (grant and verification requirement), repository-state (projects and pinned state).
**Downstream (who uses this):** planning (verify steps) and the engine (preflight build, start reuse, composition).

## How to use
```ts
import { VerificationPipeline, InMemoryManifestReader } from "@mitii/v8/modules/verification";

const pipeline = new VerificationPipeline({ tools, manifests: new InMemoryManifestReader({}) });
const result = await pipeline.verify(input);
```

## Example
Input (illustrative, abbreviated):
```json
{ "schemaVersion": 1, "workspaceRoot": "/repo", "changedFiles": ["src/auth.ts"], "changeScope": "localized", "maxChecks": 3 }
```
Output (illustrative, abbreviated):
```json
{ "checks": [{ "id": "typecheck", "status": "passed" }], "diagnostics": [], "recommendation": "complete" }
```

## Non-responsibilities
Does not run git, implement the tool runtime, grant authority (decision-policy), mutate files, or generate review findings.
