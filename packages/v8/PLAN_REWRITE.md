# Plan Rewrite

**Scope:** Plan mode + plan routes only.  
**Out of scope (later):** full agent continue-loop rewrite, verify repair, ask/diagnose.  
**Status:** Plan rewrite MVP + optional §5.1 bag **complete**. Do not invent further §5.1 slices.  
**Locks (all landed):**  
1. ~~§3.2 / D11–D12 — progress into plan + improvise~~ **landed (W3c)**  
2. ~~D1 / W1–W2 — exit story (Build via suspend) + ENGINE patch~~ **landed**  
3. ~~W3b + W7 — no plan-time todos; no auto turns in Plan~~ **landed**  
4. ~~W3 — enterprise outline + observed-refs + decision-complete + skills outline + C4 junk strip~~ **landed**  
5. ~~§3.3–§3.5 / D13–D16 — bands + capabilities + `getPhase` packs~~ **landed**  
6. ~~W4 + W5 — clear-context Build host wire + plan-as-reset copy + handoff rails~~ **landed**  
7. ~~W8b — dig dry-runs (S8/D20)~~ **landed**
8. ~~W9 — bounded living plan (D19/S9)~~ **landed**
9. ~~W10 / §3.7 — converge vs plan (D22)~~ **landed**
10. ~~W6 / C2 — dual-orch cleanup~~ **landed**
11. ~~§3.8 / W11 — remaining cleanup checklist~~ **landed**

Related: `ENGINE_REWRITE_PLAN.md` (§6/§10 — D1 COMPLETE vs suspend), `ARCHITECTURE.md`, Cursor / Codex / Claude Code plan mode, GitHub Spec Kit, Codex PLANS.md.

---

## 0. Problem (why rewrite Plan)

1. ~~**Two orchestration surfaces** still draft plans~~ **fixed (W6)** — runtime 7–8 only.
2. ~~**Exit policy drift**~~ **fixed (W2/W11)** — `complete_plan_ready` is the policy label; I/O is suspend `plan_approval_required` + host Build.
3. **Route / plate confusion:** `mode=plan`, `route=plan`, agent seal-to-plan-first, and agent `planGate=required_before_execute` are related but not one coherent story for hosts.
4. ~~**Post-Build continue thrash**~~ **softened (W5):** after-plan readonly budget 6 + soft nudges before Continue 2.
5. **Codex gaps worth stealing for Plan only:** no automatic turns while in Plan; clear plan-ready → user Build; no silent mutate.
6. **Shallow dig → thin plan:** numeric turn caps + early natural-stop produced incomplete `.mitii/plans` MD vs Cursor-depth research (e.g. mitii-bench migration). Dig must continue until **semantic** ready, then the **saved plan** must reflect readiness + gaps — not only stream thinking %.

---

## 1. Mind map

```mermaid
mindmap
  root((PLAN_REWRITE))
    Intent
      Plan = research + draft MD + stop
      Never mutate in plan route
      Host Build executes from plan file
      Agent plans only for bigger problems
    Product shape Cursor-like
      Research tools first
      Optional clarify questions
      Editable markdown plan SSOT
      Todos live inside the plan
      Build runs against that MD
    Dig until ready
      Per-turn LLM progressPct
      readyToDraft + gaps
      Hard caps + stagnation
      Write % + gaps into plan MD
      Post-cap assess then improvise draft
    Task size bands
      normal small
      medium
      big large
      very_big xlarge
      Dig budget + outline depth scale
    Capabilities in Plan
      Skills selection by size intent
      MCP attach readonly in dig
      Helpers points registries
      Record needed MCP Skills per phase
    TaskList decision
      Not an LLM step in Plan mode
      Optional derived desk at Build
      No update_todos tax while planning
    Plan strategy
      mode_plan → always discover_and_plan
      agent → plan only when large or sealed
      repair → follow_evidence skip plan MD
      small known paths → skip plan
    Enterprise plan quality
      Findings from observed files only
      Target structure + ownership
      Phased Change + Verify + targetRefs
      Commands + risks + rollback
      Improvise draft from progress gaps
    Phase execution pack
      common slice
      full phase index
      getPhase n mini pack
      previous context
      phase MCP Skills helpers
    Routes
      mode_plan
      route_plan plate
      agent_seal_plan_first
      agent_execute_plus_planGate
    Pipeline
      DiscoveryPass dig loop
      Progress assessor
      PlanningPipeline draft + refine
      MD persist .mitii/plans
      ResolvePlanExit
    GatesAfterPlan
      clarify_hollow_or_scope_fork
      requirePlanApproval_agent
      completePlanMode_host_Build
    Host UX
      Plan editor / MD review
      Discovery % in thinking + plan header
      PendingPlanBanner Build
      Steer / Reject
      No Continue chips on plan route
    Handoff to Execute
      approve → replate execute
      carry plan MD + structured artifact
      getPhase active into prompt
      progress from plan steps not LLM todos
    Adopted from Cursor Codex
      Decision complete big plus
      Clarify hybrid
      Steer full replace
      Plan as reset
      Dig dry run checks
      Skills as structure
      MVP cut no Mermaid blocker
    Cleanup debt
      Clear context on Build
      Single plan orchestrator
      ENGINE gate doc align
      Strip junk discovery steps
      No plan time todos
      Fingerprint stale guard
      getPhase prompt hygiene
    NonGoals
      Full continue-loop rewrite
      Codex proposed_plan streaming parity
      Engine enrichment as long-term SSOT
      Forcing TaskList as plan-time LLM work
      Infinite research without hard caps
      Dumping entire plan every execute turn
```

```mermaid
flowchart TB
  subgraph intake [Intake]
    M["mode: ask | plan | agent"]
    P[SelectDecisionPlate]
  end

  subgraph routes [Route bodies]
    PR["PlanRoute: runPlan=true, turnLoop=false, exit=complete"]
    ER["ExecuteRoute: runPlan if depth, turnLoop=true"]
  end

  subgraph s3a [Runtime 7-8 SSOT]
    D[DiscoveryPass dig + progressPct]
    A[Progress assessor per turn / post-cap]
    PP[PlanningPipeline draft + improvise]
    MD[".mitii/plans MD includes readiness"]
    TL[TaskList from plan]
    EX[ResolvePlanExit]
    G8[GatesAfterPlan]
  end

  subgraph exits [Exits]
    BUILD["plan mode → host Build / plan_approval_required"]
    APPR["agent visible + planGate → plan_approval_required"]
    INT["internal → continue enrich+loop"]
    CLAR["hollow/scope_fork → clarify"]
  end

  subgraph handoff [Build / Approve]
    R[resumePlanDecision approve]
    REP[replate → execute]
    PACK["getPhase(active): common + phase + prev + MCP + Skills"]
    LOOP[Turn loop on mini pack only]
  end

  M --> P
  P -->|mode/route plan| PR
  P -->|agent seal plan-first| PR
  P -->|execute + depth| ER
  PR --> D --> A --> PP --> MD --> TL --> EX --> G8
  ER --> D
  G8 --> BUILD
  G8 --> APPR
  G8 --> INT
  G8 --> CLAR
  BUILD --> R --> REP --> PACK --> LOOP
  APPR --> R
```

---

## 2. Target contract (locked once finalized)

### 2.1 One sentence

**Plan researches (scaled by task size; with Skills/MCP awareness), writes an enterprise Markdown plan (structured twin validated), then stops for the host. Build hands the Agent a phase mini-pack via `getPhase(n)` — common + active phase + prior context + phase MCP/Skills — not the whole plan every turn. Mutate only after explicit Build/Approve.**

### 2.2 Route matrix (desired)

| Entry | Plate / route | `runPlanPipeline` | `runTurnLoop` | After-plan exit |
|-------|---------------|-------------------|---------------|-----------------|
| `mode=plan` | `planVisiblePlate` (`route=plan`, `planGate=none`) | yes | **no** | Host **Build** via suspend `plan_approval_required` (`nextOnApprove: host_build`; exit kind `complete_plan_ready`) |
| Agent seals plan-first | temporarily `route=plan` | yes | **no** | Same as plan mode Build/Approve |
| Agent execute + visible + `planGate` | `route=execute` | yes | yes after approve | Suspend `plan_approval_required` before mutate |
| Agent internal plan | `route=execute`, depth=internal | yes | yes | `continue_internal` (no host card) |
| Ask / clarify / diagnose | — | **no** | per route | — |

### 2.3 Non-responsibilities

| Owner | Does not |
|-------|----------|
| `planning` | approve, run turn loop, offer Continue, attach MCP clients |
| `decision-policy` | draft artifact, run discovery, build getPhase packs |
| Plan route body | mutate, verify, Continue walls |
| `getPhase` pack helper | run tools, select skills itself (returns ids; callers select/attach) |
| Host | replate logic, hollow detection |

---

## 3. Decisions to lock before coding

| # | Decision | Options | Recommendation | Status |
|---|----------|---------|----------------|--------|
| D1 | Pure plan mode terminal | A) suspend `plan_approval_required` (current gates/tests) · B) `plan_ready_complete` + Build banner only | **A** — one suspension kind for Build/Approve; align `resolvePlanExit` docs/codes to “host_build via suspend” | **landed** (W1–W2) |
| D2 | SSOT orchestrator | Runtime 7–8 only vs keep engine enrichment | **Runtime 7–8**; engine path thin adapter or deleted in a later phase | **landed** (W6) |
| D3 | Agent seal-plan-first | Keep seal to `route=plan` then Build · or stay `execute` + gate only | **Keep seal** for large/visible work; same host Build UX as plan mode | **landed** (with D8 visible-class) |
| D4 | Post-Build first-slice rails | Soften after-plan readonly→Continue · or leave to continue rewrite | **Soften handoff only**: raise after-plan readonly budget; do **not** reset soft-nudge counters on first post-approve continue | **landed** (W5: afterPlan=6, softNudgesBeforeContinue=2) |
| D5 | Codex automatic-turn block | Add admission “no auto start in plan mode” | **Yes** for automation/heartbeat; host-only starts while `mode=plan` / suspended plan | **landed** (W7) |
| D6 | Plan file shape | A) Markdown-first (Cursor) · B) structured `PlanArtifact` only · C) both (MD view + JSON machine) | **C** — human edits MD; machine keeps/validates structured twin under `.mitii/plans/` (via `savePlanToWorkspace`) | **landed** |
| D7 | TaskList in Plan mode | A) LLM must `update_todos` · B) drop TaskList entirely · C) derive desk from plan at Build only | **C** — no plan-time LLM todo tax; optional derived desk for execute progress | **landed** (W3b) |
| D8 | When Agent auto-plans | Always · only medium+ / architecture · never (user Plan mode only) | **Only bigger problems** — Cursor-like; small/known-path → execute without plan MD | **landed** (visible-class seal via `resolvePlatePlanningDepth`) |
| D9 | Enterprise plan sections | Free-form MD · fixed enterprise outline | **Fixed outline** for `mode=plan` / sealed visible plans (see §3.1) | **landed** (W3) |
| D10 | Dig completion signal | A) numeric floors only · B) LLM progress% only · C) hybrid (LLM ready + soft evidence + hard caps) | **C** — semantic ready from LLM; caps/stagnation always win | **landed** (runtime dig + W3c readiness on MD) |
| D11 | Write progress into plan | A) thinking stream only · B) plan MD header + openQuestions from gaps · C) both | **C** — stream during dig; persist readiness block into `.mitii/plans` MD + structured twin | **landed** (W3c) |
| D12 | Improvise after thin dig / post-cap | A) draft once anyway · B) one refine pass using gaps + progress · C) multi-refine until 100% | **B** — one (max two) improvise/refine draft call using assessor gaps; never unbounded | **landed** (W3c) |
| D13 | Task-size bands for Plan | Collapse to M/L only · four bands (normal / medium / big / very_big) | **Four bands** — dig budget, outline depth, phase count, skill prefer, MCP invite scale (§3.3) | **landed** resolvePlanBand (W8); dig floors already scaled |
| D14 | MCP in Plan dig | Never · host pins only · pins + `@mcp:` + plan-declared needs | **Pins + mentions in dig (readonly)**; plan records per-phase MCP needs for Build | **landed** pack.mcpIds + capabilities (W8); dig attach still host pins |
| D15 | Skills in Plan | Skeleton hints only · draft prompt + prefer by size · L skill for very_big | **Prefer by band + inject phase outline into draft** (not playbook dump); record skill ids on phases | **landed** (W3 outline + W8 band prefer + capabilities) |
| D16 | Execute handoff pack | Full plan every turn · desk only · **`getPhase(n)` mini-pack** | **`getPhase(n)`** = common + phase n + previous context + phase MCP/Skills/helpers (§3.5) | **landed** getPhase + serialize + execute prompt wire (W8) |
| D17 | Clarify before vs after dig | Always dig first · Codex-style intent Q&A when ambiguous · hybrid | **Hybrid** — soft unclear → dig-with-openQuestions; dig blocked → **evidence_gap** short clarify; hard forks still A/B/C (§3.6) | **landed** (soft dig + openQuestions + evidence_gap; hard = fork language only) |
| D18 | Decision-complete bar | Ship thin plans · require implementer-ready decisions | **Require decision-complete** for big/very_big (assumptions explicit; no “TBD approach”) | **landed** (W3) |
| D19 | Living plan during Build | Freeze MD after approve · allow bounded revise | **Bounded revise** — Agent may update plan MD on material discovery; Steer/re-approve if fingerprint drifts hard | landed (W9) |
| D20 | Readonly validate in dig | Files only · allow dry-run/tests that don’t edit tracked files | **Allow** Codex-like non-mutating checks (test/build to cache) under dig grant when band ≥ medium | landed (W8b) |
| D21 | Clear context on Build | Keep dig transcript · **clear/compact to plan-only** on approve | **Offer clear-context Build** (Claude Code `showClearContextOnPlanAccept`) — execute from plan/`getPhase` alone | **landed** runtime (W4) + desktop + **VS Code Build parity** |
| D22 | Post-Build converge vs plan | Trust execute · **read-only converge** that diffs work vs plan | Spec Kit–style converge/analyze; append gaps, don’t mutate freely | **landed** (W10 + host + G11 CTA) |
| D23 | Plan interrogation pass | Ship after draft · optional “staff review” questions | **Optional** second pass / host prompt: risks, rejected alternatives, breakages (§3.7) | **landed** (host Challenge plan CTA) |
| D24 | Idempotent / retryable steps | Freeform steps · steps declare retry/safe re-run | **Encourage** in enterprise outline for big+ (Codex PLANS.md practice) | **landed** soft prompt + optional `retrySafe` on plan / draft steps + MD `retry-safe:` |

---

## 3.0 Competitive review — Cursor · Codex · what Mitii brings (§10 detail)

| Capability | Cursor | Codex | Mitii today / PLAN_REWRITE | Recommendation |
|------------|--------|-------|----------------------------|----------------|
| Research then plan | Yes | Yes (explore first) | Dig-until-ready + % | Keep; **persist % on MD** (D11) |
| Clarifying questions | First-class interactive | Chat until intent + decision-complete | Soft unclear → dig (may under-ask) | **D17** hybrid clarify |
| Editable MD plan SSOT | `.cursor/plans/`, inline editor, Mermaid | `<proposed_plan>` stream + TUI | `.mitii/plans` MD+JSON + phase Mermaid | Keep twin; **open MD + Build**; Mermaid flowchart landed |
| Todos in plan not side tool | In-plan todos | `update_plan` **blocked** in Plan | W3b demote TaskList | Align with both — **no plan-time todo tool** |
| Build / Implement CTA | Build from plan | Exit Plan / implement | suspend + Build | Keep; fix D1 vs ENGINE COMPLETE wording |
| No mutate in Plan | Yes | Strict + dry-run allowed | Readonly dig tools | **D20** widen to non-mutating checks |
| No auto turns in Plan | Host-driven | Idle/automatic gated | W7 | Keep W7 |
| Plan as reset point | Revert + re-run plan | Re-propose full plan | Fingerprint; weak product story | Document **revert → edit plan → Build again** |
| Skills shape plan | Explicit (dynamic planning) | Prompt template | Skeleton hints only | **D15** inject skill outline into draft |
| Suggest Plan for complex | Yes | Mode switch | Seal plan-first medium+ + Ask hint CTA | Keep D8; **AskPlanHintBanner** landed |
| Streaming plan UX | Editor stream | PlanDelta protocol | Chat answer + save | Defer full PlanDelta; optional later |
| Phase mini-pack execute | Implicit / full context | Full proposed plan to implementer | **getPhase (unique)** | **Double down — Mitii bet** |
| Progress / readiness % | No | No | Assessor landed | **Mitii bet — write into plan** |
| MCP per phase | Weak/product | Weak | Planned §3.4 | **Mitii bet** |
| Contract / Zod / reason codes | Weak | Weak | Strong V8 | **Mitii bet — never dilute** |
| Observed-refs only | Soft | Soft | Planned W3 | **Mitii bet** |
| Multi-host (desktop/cli/vscode) | IDE | TUI/app | Host-neutral | **Mitii bet** |

**Steal from Cursor:** clarify UX, skills-as-structure, plan-as-reset, optional Mermaid, save-by-default.  
**Steal from Codex:** decision-complete bar, mutate vs explore rules (incl. dry-run), plan-mode blocks todo tool + auto turns, full plan replacement on revise (not silent deltas).  
**Do not copy blindly:** freeform-only plans (lose Zod twin); unbounded living-plan churn; IDE-only editor as v1 blocker.

---

## 3.1 Product: how Plan should work (enterprise)

### Cursor reference (what we want to feel like)

Cursor Plan Mode ([blog](https://cursor.com/blog/plan-mode)):

1. Research the codebase (tools).
2. Ask clarifying questions when needed.
3. Write an **editable Markdown plan** (paths + refs + todos **inside** the plan).
4. User reviews/edits → **Build**.
5. Agent executes from that plan; plan is the reset point if Build goes wrong.
6. **Not every task needs a plan** — Agent does most work; Plan for complex / longer work.

Mitii already saves `.mitii/plans/*.md` + `*.json` (`savePlanToWorkspace`). Gap is product emphasis: MD as the thing users trust, not a second LLM checklist.

### Scenario north star (mitii-bench migration)

User ask pattern:

> Research X… then produce a Build-ready plan with findings, target structure, phased Change+Verify, targetRefs, verification commands, risks/rollback. Do not invent unobserved files.

**Plan mode must:**

| Stage | Behavior |
|-------|----------|
| Research | Tool reads only; follow user-listed paths + discovery of loader/CLI/catalog |
| Draft | One enterprise MD plan (not “wanted a migration plan” meta — **be** the migration plan) |
| Stop | Host Build / edit — **no mutate**, no TaskList LLM churn |
| Build | Execute phases from the saved plan; progress from plan steps |

**Enterprise MD outline (required sections for `mode=plan` / visible seal):**

1. **Objective**
2. **Current-state findings** (inconsistent / legacy / duplicated — only from observed refs)
3. **Proposed target structure** (folders, naming, ownership)
4. **Migration phases** — each phase: Change steps + Verify steps + **explicit `targetRefs`**
5. **Verification matrix** (commands/tests that prove discovery, scaffolding, CLI, catalog)
6. **Risks / rollback**
7. **Constraints echoed** (incremental, stable IDs, no invented files)

Structured `PlanArtifact` maps to this: phases → steps with `targetRefs`, `verification`, `contextReviewed`, risks. MD is the editable surface; JSON is validation + Build handoff.

### Do we need TaskList?

**Recommendation: keep the module, stop treating it as a Plan-time LLM job.**

| Role | Keep? | Notes |
|------|-------|-------|
| Live checklist the LLM fills via `update_todos` during Plan | **No** | Extra step; Cursor puts todos **in the plan MD** |
| Deterministic desk derived from plan phases at Build | **Yes (optional)** | Cap ~8 active; refill by phase — engine progress / Continue, not a second plan |
| Prompt pressure to call `update_todos` in plan route | **Remove** | Plan route has no turn loop; agent-with-plan should prefer plan-step progress |

TaskList remains useful as **execution chrome** derived from the plan — not a peer artifact the model must invent.

### Plan strategy (when + which)

Today (`ResolvePlanStrategy`):

| Situation | Strategy |
|-----------|----------|
| `mode=plan` | always `discover_and_plan` |
| Architecture / medium+ | `discover_and_plan` |
| Repair + diagnostics | `follow_evidence` (skip rediscover) |
| Small + known paths (agent) | `plan_from_ask` / skip discover |
| Soft unclear (not plan mode) | `clarify` |

**Desired product rule (align D8):**

```text
mode=plan          → always research + enterprise MD plan + stop
agent + big/arch   → seal plan-first (same MD quality) then Build
agent + repair     → no plan MD; follow evidence / mutate
agent + small      → no plan MD; execute
```

Strategy enums stay; **gating who enters PlanPipeline** is the product lever (decision-policy depth/seal), not a second LLM “should I plan?” call.

### Anti-patterns to kill in Plan drafts

- Plan that only says “write a migration plan” (meta-plan) — draft **is** the plan.
- Invented paths not in discovery / `contextReviewed`.
- Phases without `targetRefs` or Verify.
- Forcing `update_todos` before Build.
- Chat-only short summary as the only artifact — full MD must exist under `.mitii/plans/`.
- Dig progress that only appears in thinking and never in the saved plan.
- Shipping a Build-ready looking plan when post-cap progress ≪ ready bar without surfacing gaps.

---

## 3.2 Dig progress → write into PLAN → improvise (D10–D12)

**Goal:** Cursor-like “keep digging until the plan is properly drafted,” without an infinite loop — and make readiness **visible on the plan artifact**, not only in the thinking stream.

### Already landed (runtime dig — do not re-litigate)

| Piece | Location | Behavior |
|-------|----------|----------|
| Dig-until-ready | `DiscoveryDigPolicy` + `RunDiscoveryModelLoop` | Keep researching while LLM says incomplete |
| Per-turn assessor | `AssessDiscoveryProgress` | `{ progressPct, readyToDraft, gaps[] }` each dig turn |
| Stream preview | `model_delta` reasoning | `Discovery 62% — keep digging. Gaps: …` |
| Hard stops | budget + stagnation | Turn/read/tool/search caps; idle spin guard |
| Soft evidence | dig floor by taskSize | Guard for `llm_ready`; fallback if assessor fails |
| Draft ready gate | `isDiscoveredPlanDraftReady` | Change+Verify shape; strip `discovery_tool_read` junk |
| Plan = 2× discovery budget | `resolvePlanModeDiscoveryBudget` | Already amplified |

**Not landed yet (this subsection — implement only after PLAN_REWRITE lock):**

1. **Persist progress into the plan** (`.mitii/plans/*.md` + JSON twin).
2. **Improvise / refine the draft** using final progress + gaps (especially post-cap).

### When is dig “complete”?

```text
STOP (ready)     = readyToDraft && progressPct >= readyBar (~75)
                   && soft productive-read guard
STOP (forced)    = turn/read/tool/search cap OR stagnation
CONTINUE         = under caps, not stagnating, LLM incomplete
AFTER FORCED STOP = one final assessor call (afterHardCap=true)
                 → then draft (+ improvise once) using gaps
```

Progress % is **semantic coverage of the objective**, not “% of budget used.”

### What to write into the PLAN (saved MD + structured twin)

Add a **Discovery readiness** block near the top of every `mode=plan` / sealed visible plan MD (and mirror fields on `PlanArtifact` or plan save metadata):

```markdown
## Discovery readiness
- Progress: 78%
- Status: ready_to_draft | capped_incomplete | stagnated
- Assessor gaps (if any):
  - cases/ layout not fully inventoried
  - scripts/ generators unread
```

| Field | Source | Why |
|-------|--------|-----|
| `discoveryProgressPct` | last assessor (or post-cap) | User sees how complete research was |
| `discoveryReadyStatus` | `ready` / `capped` / `stagnated` | Honest when we stopped on budget |
| `discoveryGaps[]` | assessor gaps | Feeds openQuestions + improvise prompt |
| reasonCodes | existing dig codes | Telemetry / support |

**Rule:** if status ≠ `ready`, plan MD **must** list gaps (no silent “looks complete”). Build may still be offered (thin-plan policy = D1/hollow decision), but gaps are first-class.

### Improvise the plan (after dig, before host Build)

After discovery (and after post-cap assess when forced stop):

```text
1. draftPlanFromDiscovery (existing JSON Change+Verify)
2. if !draftReady OR discoveryReadyStatus != ready OR progressPct < readyBar:
     one IMPROVISE pass:
       input = discovery brief + prior draft + gaps + progressPct
       output = improved Change+Verify JSON (same schema)
3. apply → validate → formatPlanAsAnswer / savePlanToWorkspace
4. stop for Build
```

**Improvise does:**

- Fill missing Verify / split mushy Change blobs
- Prefer filling assessor gaps with observed paths (or openQuestions if still unread)
- Re-assert enterprise outline sections in MD render

**Improvise does not:**

- Re-open the tool dig loop (unless a future “Steer → dig more” product exists)
- Loop until 100% (max **one** improvise; optional second only on truncate — same as draft retry)
- Mutate the repo

### Efficiency (cost control)

| Call | When | Bound |
|------|------|-------|
| Research model + tools | dig turns | `maxModelTurns` (Plan 2×) |
| Progress assessor | each dig turn + once post-cap | ≤ turns+1; tiny output tokens |
| Draft | once | existing |
| Improvise | 0–1 (rarely 2 if truncate) | fixed |

Stop early when LLM marks ready — do not burn the full cap.

### Host UX

- During dig: keep streaming `%` in thinking (already).
- On plan card / MD: show readiness header so Build is informed.
- Host **Research more** CTA: re-dig from readiness gaps (plan-mode ask; no auto Steer).

### Acceptance (this slice)

- [x] Saved `.mitii/plans/*.md` contains Discovery readiness with % + status + gaps
- [x] JSON twin / artifact carries the same fields (or save metadata equivalent)
- [x] Post-cap run: gaps non-empty when progress &lt; ready bar; improvise runs once
- [x] Ready dig: improvise skipped; plan still has readiness `ready` + high %
- [x] No infinite dig; caps/stagnation still terminate
- [x] mitii-bench migration-style ask: readiness + enterprise sections present; fewer evidence-only Change rows
  — root cause fixed 2026-12-09: situation_pack seeds no longer consume dig `fileReads` budget (immediate hard-cap → 0% → junk Change); assessor empty/truncated → evidence heuristic; taskSize falls back from difficulty/scope.

**W3c landed** (runtime dig + plan MD/JSON readiness + one improvise). Dig-budget soak regression covered by `DiscoveryBudgetSeed.spec.ts`.

---

## 3.3 Task-size bands (scenarios) — D13

Plan must behave differently for a 2-file tweak vs a multi-package migration. Map Officer `taskSize` (+ complexity/scope) onto **four Plan bands**:

| Band | Typical ask | Dig (Plan 2× base) | Outline depth | Phase shape | Skills prefer | MCP in dig |
|------|-------------|--------------------|---------------|-------------|---------------|------------|
| **normal** (`small`) | Known paths, 1–2 files | Low turns; soft floor 2 reads / 1 search; ready ~70% | Short: objective + Change+Verify + risks | 1 Change phase + Verify | `planning-default` / none | Pins / `@mcp:` only if mentioned |
| **medium** | Few related files / feature slice | Medium dig; floor 3/1; ready ~75% | Findings + targets + phased steps | 2–4 phases | `medium-planning` | Pins + mentions; optional catalog invite if ask names server |
| **big** (`large`) | Package refactor, multi-module | High dig; floor 4/2; ready ~75% | Full enterprise outline (§3.1) | 4–8 phases, explicit Verify matrix | L planning skill (`planning-and-task-breakdown`) + medium demoted | Pins + mentions + plan may **declare** MCP needs per phase |
| **very_big** (`xlarge` / architecture / migrate+) | Cross-package rewrite, bench migration | Max dig cell + dig-until-ready; post-cap improvise expected | Enterprise + ownership + incremental slices | Campaign of phases; each Buildable alone | L planning + domain skills (schema, migrate, test) | Same as big; readiness gaps may list unread MCP surfaces |

**Rules:**

- `mode=plan` always enters discover_and_plan; **band only scales effort and outline**, never skips research for clear multi-phase asks.
- Agent auto-seal plan-first: **visible-class** (D8: large/arch/long/repo-scale); medium → internal execute; small → no plan MD.
- very_big: prefer **campaign** (phase Continue / next-phase offer) over one giant execute dump.
- Dig progress % ready bar may stay ~75 across bands; **soft evidence floors** scale (already in `DiscoveryDigPolicy`).

**Scenario checklist (fixtures later):**

| Scenario | Band | Must prove |
|----------|------|------------|
| Notes UI in `src/App.jsx` | normal/medium | Short plan, few targets, quick ready % |
| Multi-file feature + tests | medium | Change+Verify pairs, medium skill outline |
| Package ownership split | big | Enterprise MD, L skill, multi-phase |
| mitii-bench migration | very_big | Dig-until-ready, readiness on MD, campaign phases, getPhase packs |
| Plan with `@mcp:…` + skill-heavy ask | any | MCP tools in dig; phase records mcp/skill ids; getPhase filters them |

---

## 3.4 MCP, Skills, helpers, points in Plan — D14–D15

Plan is not “files only.” Enterprise plans often need **which MCP servers**, **which skills**, and **which helpers/points** each phase needs — recorded at plan time, applied at Build.

### During Plan (research + draft)

| Capability | Plan dig | Draft / MD |
|------------|----------|------------|
| **Skills** | Select by band + intent (prefer ids); inject **Planning:** phase outline into draft prompt (not Playbook essay) | List `skills[]` globally + optional per-phase `skillIds` |
| **MCP** | Readonly attach: host pins ∪ `@mcp:` ∪ (optional) catalog invite when ask names a server; dig may use MCP read tools under grant | List `mcpNeeds[]` globally + per-phase `mcpIds` (invite list for execute) |
| **Helpers / points** | Discovery may note registries, check scripts, CLI entrypoints as verificationHints | Phase `helpers[]` / `checkpoints[]` (commands, docs pointers) — machine fields for getPhase |
| **Other** | Memory/context reviewed paths | `contextReviewed` + constraints; not re-fetched blindly every phase |

**Anti-patterns:**

- Dumping full skill playbook into Change steps (already guarded in `extractSkillPhaseHints`).
- Attaching every MCP server for a normal task.
- Inventing MCP/skill ids not in catalog / pins.
- Plan dig **mutating** via MCP write tools (readonly grant only).

### On saved plan (SSOT)

```markdown
## Capabilities
- Skills: medium-planning, …
- MCP: filesystem (pinned), …
- Helpers / checkpoints: `pnpm case:validate`, …

## Phases
### Phase 2 — Introduce packages/cases
- Skills: planning-and-task-breakdown
- MCP: —
- Helpers: `pnpm --filter @mitii/cases build`
- Change / Verify / targetRefs: …
```

Structured twin mirrors: `plan.capabilities` + `phase.capabilities` (names TBD in contracts — keep Zod at public boundary).

---

## 3.5 Phase execution packs — `getPhase(n)` — D16

**Problem today:** after Build, the Agent often sees too much (whole plan / whole skill set) or too little (desk rows without MCP/Skills/common constraints). Cursor-quality execute needs a **mini phase pack**.

**Campaign already owns** `activePhaseId` (`CampaignState`). Missing piece: a pure **pack builder** the prompt/runtime call each slice.

### Mental model

```text
FULL PLAN (SSOT on disk)
  ├── common          — objective, constraints, ownership, global caps, global MCP/Skills catalog refs
  ├── phases[]        — full index (titles only for non-active)
  ├── helpers/points  — shared checkpoints
  └── per-phase       — steps, targetRefs, verify, phase MCP/Skills

getPhase(n) → MINI PACK for Agent turn loop
  ├── common
  ├── phase n         — full steps for active phase only
  ├── previousContext — compact summary of phases 1..n-1 (done outcomes, not full text)
  ├── mcp             — union(global pins, phase.mcpIds) → attach invite this slice
  ├── skills          — union(global prefer, phase.skillIds) → select within budget
  └── others          — helpers/checkpoints for phase, grants, seed paths from phase targetRefs
```

### API shape (design — owner: runtime plan/campaign helper)

```ts
// Pseudocode contract — implement in W8 after lock
type PlanExecutionPack = {
  phaseId: string;
  phaseIndex: number; // 1-based for hosts
  common: { objective; constraints; risks; rollback; readiness?; };
  phase: { name; steps; targetRefs; verify; capabilities; };
  previousContext: { completedPhaseIds; notes; keyOutcomes; };
  mcpIds: string[];
  skillIds: string[];
  helpers: string[];
  fullPhaseIndex: { id; name; status }[]; // titles only
};

function getPhase(plan, campaign, n | "active"): PlanExecutionPack
```

### Prompt / execute rules

| Do | Don't |
|----|-------|
| Inject **getPhase(active)** into execute prompt construction | Paste entire `.mitii/plans` MD every turn |
| Re-select Skills / re-attach MCP from pack ids each slice | Keep stale full-catalog skills from plan-time |
| Advance campaign → `getPhase(next)` on phase Complete | Start phase 3 tools while phase 1 desk open |
| Keep full plan on disk as reset point if Build goes wrong | Treat desk todos as a second plan |

### Flow

```mermaid
flowchart LR
  MD[".mitii/plans SSOT"] --> GP["getPhase(active)"]
  GP --> PR["PromptConstruction slice"]
  GP --> SK["skills.select(skillIds)"]
  GP --> MCP["mcp-attach(mcpIds)"]
  GP --> DESK["Derive desk from phase steps"]
  PR --> LOOP[Turn loop]
  SK --> LOOP
  MCP --> LOOP
  DESK --> LOOP
  LOOP -->|phase done| ADV[Advance campaign]
  ADV --> GP
```

### Band interaction

| Band | getPhase behavior |
|------|-------------------|
| normal | Often single phase; pack ≈ whole short plan |
| medium | 2–4 phases; previousContext short |
| big / very_big | Strict mini-pack; fullPhaseIndex for orientation; next-phase host offer when phase completes |

### Acceptance (this slice)

- [x] `getPhase(1)` returns common + phase1 + empty previous + filtered MCP/Skills
- [x] `getPhase(2)` includes previousContext from phase1 outcomes
- [x] Execute prompt token share: active phase body ≫ inactive phase text (`serializePlanExecutionPack`)
- [x] MCP attach invite matches pack.mcpIds; skills select matches pack.skillIds (Decide + Enrich + selectSkills)
- [x] very_big migration fixture: Build phase1 does not load later phase file lists into the pack text

**W8 landed** — getPhase + serialize + execute prompt/skills/MCP wire.

**previousContext rule (locked lean):** prefer **deterministic** completed-step outcomes / reason codes from the notebook — not an LLM paraphrase. Optional LLM summary is a later enhancement only.

---

## 3.6 Adopted suggestions (Cursor · Codex recheck) — D17–D20 + process

These are **in the plan** (not scratch). Implement per §5.1 order after locks.

### S1 — MVP cut (process)

Do **not** block v1 on Mermaid, PlanDelta/`<proposed_plan>` streaming, or Cursor-parity inline editors. v1 = dig → readiness on MD → enterprise/decision-complete draft → Build → `getPhase` execute. See §5.1.

### S2 — Reconcile D1 with ENGINE_REWRITE (W2)

**Adopted / landed:** D1 = **A** (suspend for host Build). ENGINE §6/§10/§11 and live gates agree: `complete_plan_ready` is the policy label; I/O is `plan_approval_required` + host Build (W2 + W11).

### S3 — Decision-complete bar (D18 → W3)

For **big / very_big** (and sealed visible plans), a plan is not ready unless it is **decision-complete** (Codex):

| Required | Meaning |
|----------|---------|
| Approach chosen | Named strategy; no “TBD / figure out later” as the only approach |
| Interfaces / ownership | APIs, packages, or module boundaries touched |
| Tests / acceptance | Verify steps or verification matrix with real commands when known |
| Assumptions explicit | Defaults stated where the user did not decide |
| Observed targetRefs | No invented paths |

normal/medium may ship a shorter outline; still need Change+Verify + targets.

### S4 — Plan as reset point (W4 host copy)

Document and surface in host UX (Cursor practice):

```text
If Build goes wrong → revert repo changes → edit .mitii/plans/*.md → Build again
```

Plan file is the reset artifact; do not rely on chat-only steer of a dirty tree.

### S5 — Steer / replan = full replacement (W4)

Codex cumulative rule: a revised plan in the same planning session is a **complete replacement**, not a silent partial delta.

| Action | Behavior |
|--------|----------|
| Steer / replan | New dig and/or draft replaces prior artifact + MD (new fingerprint) |
| Edit MD by hand | Host save updates twin; fingerprint refresh before Build |
| Approve/Build | Carry the **current** full plan only |

### S6 — Skills = structure (D15 → W3 + W8)

Cursor: skills define planning structure.  

**Adopted:** band-preferred planning skills’ `## Planning` / Discover·Change·Verify outline is **injected into the draft prompt** (and improvise prompt). Playbook essays stay out (`extractSkillPhaseHints` stop rules). Phase `skillIds` recorded for `getPhase`.

### S7 — Clarify hybrid (D17 → W3 / W4)

| Case | Behavior |
|------|----------|
| Hard fork / true multi-outcome | Clarify chips (existing) — beats approval |
| Soft unclear + `mode=plan` | Prefer dig; surface openQuestions; **evidence_gap** short clarify if dig capped/stagnated with gaps |
| User answers clarify | Resume dig/draft with answers in evidence (`evidence_gap` → reenter `decide`) |

v1: chips for hard forks + openQuestions for soft dig + **evidence_gap** prompt from readiness gaps (no A/B/C).

### S8 — Readonly validate in dig (D20 → dig grant)

After file/search floor, band ≥ medium **may** run non-mutating checks (test/build writing only caches/artifacts), Codex-style.  

**Do not** fail dig readiness solely because a flaky test failed — record as verificationHint / gap. Mutating formatters/codegen remain forbidden in Plan.

### S9 — Living plan deferred (D19 after W8)

Bounded plan MD revise during Build only **after** `getPhase` exists. Material discovery may update the plan; hard fingerprint drift → Steer/re-approve. No unbounded rewrite every turn.

### S10 — Mitii bets to protect

Never trade away for Cursor/Codex lookalikes: Zod MD+JSON twin, stable reason codes, observed-refs gate, discovery readiness %, `getPhase` packs, multi-host neutrality.

---

## 3.7 Emerging 2026 considerations (online recheck) — not all MVP

Checked against latest public patterns: **Claude Code plan permission mode**, Cursor agent best practices / dynamic planning, **Codex PLANS.md / exec plans**, **GitHub Spec Kit** (specify→plan→tasks→implement→**analyze/converge**), agentic SDD papers (context-grounding hooks).

### Already covered well in PLAN_REWRITE

| Trend | Where we have it |
|-------|------------------|
| Research → approve → build; no mutate in Plan | §§2–3, dig, W7 |
| Editable workspace plan MD | D6, `.mitii/plans` |
| Clarify + decision-complete | D17–D18, §3.6 |
| Plan as reset; Steer full replace | S4–S5 |
| Skills shape structure | S6 / D15 |
| Phase-scoped execute / not dump full plan | getPhase §3.5 (**ahead** of most tools) |
| Readiness / dig quality gates | D10–D12, observed-refs |
| Spec-ish enterprise outline | §3.1 |

### Gaps to consider (add or defer)

| # | Gap (what’s hot online) | Why it matters | Mitii move | Priority |
|---|-------------------------|----------------|------------|----------|
| G1 | **Clear context on plan accept** (Claude Code) — Build starts from plan alone; dig chat is huge and pollutes execute | getPhase fails if prompt still stuffed with discovery transcript | **D21** — Build option: clear/compact conversation; seed from plan pack only | **landed** (runtime + desktop + VS Code) |
| G2 | **Converge / analyze after implement** (Spec Kit) — read-only check that code matches plan/spec; append missing tasks | Prevents “Build claimed done” while phases skipped | **D22 / W10** — after_plan execute finish: converge report vs plan phases | **landed** (W10 + host banner) |
| G3 | **Interrogate the plan** before Build — what breaks, riskiest step, alternatives not chosen (Claude Academy / SDD) | Raises decision-complete quality without more dig | **D23** — optional review pass or host “challenge plan” CTA | **landed** (host CTA) |
| G4 | **Idempotent / retry-safe steps** (Codex exec PLANS.md) | Multi-hour / resume / re-Build safety | **D24** — soft field or MD guidance on big+ steps | **landed** (`retrySafe` + MD) |
| G5 | **Multi-artifact SDD** (spec → plan → tasks) vs single plan MD | Heavyweight; Mitii already collapses plan+tasks via getPhase desk | Keep **one plan twin**; don’t fork Spec Kit three-file ritual unless product wants `/specify` | **Defer** — stay single SSOT |
| G6 | **Second agent reviews plan** (Claude power tip) | Quality without blocking one-shot | Optional host “Review plan” spin; not core runtime | **landed** (`Review in new chat` CTA) |
| G7 | **Default start in Plan** (`permissions.defaultMode: plan`) | Habit for complex work | Host setting / Officer suggest Plan (D8 seals visible-class) | **landed** (`mitii.ui.defaultMode`) |
| G8 | **Classifier for dig shell** (Claude auto-during-plan) | Safer D20 dry-runs | Reuse grant + existing tool policy; no second classifier unless needed | Defer |
| G9 | **PR / audit: diff checked against plan** | Governance / AI-native SDLC | Host or review module later; fingerprint already helps | **landed** (`Check vs plan` + `classifyPathsAgainstPlanTargets`) |
| G10 | **Parallel phase markers** (Spec Kit tasks) | Speed on independent phases | Campaign could mark parallelizable phases; execute still getPhase-serial by default | **landed** (soft `parallelizable` / `parallelGroup` + MD/Mermaid) |
| G11 | **Fresh-context verifier / adversarial review** after Build | Catches scope creep | Overlaps W10 converge + existing verification module | **landed** (host CTA on ConvergeReportBanner; deterministic scope creep already in W10) |
| G12 | **Sync hook when implement departs plan** | Living plan hygiene | Overlaps D19 bounded revise | Keep under W9 |

### What *not* to chase

- Full Spec Kit three-file ceremony as Mitii default (dilutes getPhase + single twin).
- Ultraplan-style remote research previews (Claude removed Ultraplan — local plan mode won).
- Blocking MVP on Mermaid / multi-agent todo split / PlanDelta protocol.

### Adopt into execution (minimal)

1. **D21** into W4/W8 — “Build (clear context)” uses plan/`getPhase` only.  
2. **D23–D24** into W3 soft requirements for big+.  
3. **W10 converge** listed under deferred/next in §5.1 — do not invent before getPhase works.

---

## 3.8 Cleanup & debt (must ship with the rewrite)

Plan rewrite is not only new features — **clean the path** so dig → plan → Build → getPhase stays honest. Track as **W11** (and fold pieces into W2/W3b/W4/W6).

### C1 — Clear context on Build (D21)

| Clean | Detail |
|-------|--------|
| Drop dig transcript from execute prompt | On approve/Build, optional or default **clear/compact**: keep plan id + `getPhase(active)` + short prior outcomes; do **not** replay discovery tool dumps |
| Separate “plan research” vs “execute” message windows | Host may keep dig visible in UI history but runtime pack for Agent is plan-scoped |
| Reason codes | `plan_build_context_cleared`, `plan_build_context_kept` |

### C2 — Dual plan orchestration (W6)

| Clean | Detail |
|-------|--------|
| One drafter | Runtime 7–8 only; engine enrichment becomes call-through or deleted |
| No double dig | Enrichment must not re-run a second discovery that races runtime dig |
| Single `plan_ready` / save | One write to `.mitii/plans` per finalize |

### C3 — Spec / gate / doc drift (W2)

| Clean | Detail |
|-------|--------|
| ENGINE §6/§10 vs gates | Align COMPLETE vs suspend (D1 = suspend for Build) |
| Reason-code glossary | One list for plan exit / hollow / capped_incomplete |
| Dead tests asserting COMPLETE-without-CTA | Fix or delete |

### C4 — Junk in the plan artifact (W3 / apply draft)

| Clean | Detail |
|-------|--------|
| Strip evidence-only Change rows | `discovery_tool_read` / root peeks never ship as Build steps (already partial — finish + tests) |
| No meta-plans | Reject “write a migration plan” as the only Change |
| Compact MD | Readiness + enterprise sections; no pasted tool transcripts in `.mitii/plans/*.md` |
| OpenQuestions from gaps only | Not raw assessor JSON blobs |

### C5 — Plan-time todo / desk noise (W3b)

| Clean | Detail |
|-------|--------|
| Zero `update_todos` in plan mode | Prompt + grants |
| Discovery temp desk | Don’t clobber sealed campaign desk; clear discovery-only lists after plan finalize |
| Execute desk | Derive from getPhase steps only |

### C6 — Stale carry / fingerprint (W4)

| Clean | Detail |
|-------|--------|
| Fingerprint mismatch | Re-approve or refresh; no silent Build on stale twin |
| Orphan plans | Document retention; don’t load wrong thread’s plan |
| Steer full replace | Delete/supersede prior twin cleanly (S5) |

### C7 — Prompt / token hygiene (W8)

| Clean | Detail |
|-------|--------|
| getPhase omits inactive phase bodies | Titles only in fullPhaseIndex |
| Skills/MCP | Re-select from pack ids; drop plan-time full catalog bleed |
| previousContext | Deterministic short outcomes — not full phase MD |

### Cleanup done-when

- [x] Build (clear context) path exists and is tested (C1/D21)  
- [x] Only one orchestration path drafts plans in hosts (C2)  
- [x] ENGINE + gates + tests agree on exit (C3)  
- [x] Saved plans have no discovery_tool_read steps / no tool transcript dumps (C4)  
- [x] Plan-mode traces: no update_todos (C5)  
- [x] Stale fingerprint blocks or forces refresh (C6)  
- [x] Execute prompt token share dominated by active phase pack (C7)

---

## 4. Workstreams (execute later)

### W1 — Routes & plates (small, first) — **landed**

**Owner:** `decision-policy` + `runtime/helpers/routes`

- Document and test the matrix in §2.2 as contract tests.
- Ensure `PlanRoute` stays: research grant, plan pipeline on, turn loop off, verify off.
- Ensure `shouldRunPlanPipeline` never fires for answer/clarify/diagnose.
- Clarify reason codes: `route_plan` vs `plate_agent_visible_seals_plan_first` vs `plan_gate_required`.

**Done when:** plate/route contract tests match the matrix; no plan pipeline on ask. ✅

### W2 — Exit policy alignment — **landed**

**Owner:** `ResolvePlanExit` + `GatesAfterPlan` / `CompletePlanMode`

- Resolve D1: make exit kind, gate action, and host offer tell one story.
- Prefer: plan mode → `complete_plan_ready` **means** “ready for host Build”; gate implements via suspend `plan_approval_required` with `nextOnApprove: host_build`.
- **S2:** Patch `ENGINE_REWRITE_PLAN.md` §6/§10 — COMPLETE ≠ silent terminal; host Build via suspend.
- Fix tests/docs that claim COMPLETE without suspend.

**Done when:** one documented state machine; GatesAfterPlan + ResolvePlanExit + AssembleRuntimeStartResult + ENGINE doc agree. ✅

### W3 — Planning quality in plan mode (no loop) — **landed**

**Owner:** `modules/planning` + plan-discovery

- Keep plan-mode strategy: soft unclear → discover, not clarify (already); apply **S7 / D17** hybrid for hard forks vs soft unclear.
- Keep reject truncated LLM drafts in plan mode.
- **Enterprise outline enforcement** for `mode=plan` / visible seal — reject meta-plans without concrete phases. ✅
- **S3 / D18 decision-complete** for big/very_big. ✅ (`enforceEnterprisePlanBars`)
- **D24:** encourage idempotent / retry-safe step wording (prompt) + optional `retrySafe` schema/MD. ✅
- **D23 (optional after draft):** interrogate pass — **landed** as host **Challenge plan** CTA (desktop + VS Code); fixed prompt; no auto second pass / new gate.
- **S6 / D15:** inject skill Planning outline into draft + improvise prompts. ✅
- **Observed-refs only:** strip invented Change `targetRefs`; fail when none remain observed. ✅
- **C4:** strip `discovery_tool_read` / peek junk from Change steps at validate. ✅
- Hollow / scope fork: existing clarify path unchanged.

**Done when:** mitii-bench-style asks yield Build-ready **decision-complete** MD with observed refs; no turn-loop mutate; hollow/scope_fork covered. ✅ (gates + unit tests)

### W3c — Progress into PLAN + improvise draft (§3.2 / D11–D12)

**Owner:** `plan-discovery` + `modules/planning` + plan MD format/save

**Prerequisite:** dig loop + assessor already landed; lock §3.2 before coding this stream.

- Carry last `progressPct` / status / gaps from discovery result into PlanningPipeline input (not notes-only).
- Extend plan MD renderer (`formatPlanAsAnswer` / save path) with **Discovery readiness** section.
- Extend structured save (`PlanArtifact` fields or plan-file sidecar metadata) so JSON matches MD.
- Add **one improvise pass** after draft when capped/incomplete or draft-not-ready; prompt includes gaps + %.
- Wire reason codes: `plan_discovery_progress_persisted`, `plan_draft_improvised`, `plan_discovery_capped_incomplete`.
- Tests: unit (render readiness; improvise trigger); contract (saved MD contains Progress); dig+draft integration with fake assessor.

**Done when:** §3.2 acceptance checklist passes; desktop shows % in thinking **and** in saved plan MD.

### W3b — TaskList demotion (Plan-scoped) — **landed**

**Owner:** `task-list` + prompt-construction + derive-after-plan

- Plan route / plan mode: **never** instruct model to `update_todos`.
- After Build: derive desk from plan phases (deterministic); refill by phase.
- Soften or remove “empty list → call update_todos” guidance when a carried `PlanArtifact` exists.
- Progress / Continue prefer plan-step / phase completion over LLM todo churn.

**Done when:** plan-mode traces have zero `update_todos` calls; execute with carried plan still shows a desk without an extra LLM replace. ✅

### W4 — Host Build / Approve / Steer — **landed**

**Owner:** runtime resume + desktop/vscode host offers

- Build and ApprovalCard both mean: `resume` + `planDecision: approve` → replate execute. ✅
- Steer stays `after_plan` reentry; reject → `plan_rejected`. ✅
- **S5:** Steer `replacePlan` full twin replace + new fingerprint. ✅
- **S4:** Host copy — plan-as-reset on ApprovalCard / PendingPlanBanner. ✅
- **D21 / G1:** `clearContextOnBuild` on desktop + VS Code Build approve + runtime strip. ✅
- Plan route: **no** Continue chips (`plan_continue` suppressed); only Build. ✅
- Fingerprint freshness on approve — **hard-block** stale when both fps present. ✅

**Done when:** desktop + vscode share same offer surface rules; resume contract tests green; replan replaces full twin; clear-context Build available. ✅

### W5 — Plan → execute handoff (continue-adjacent, Plan-scoped) — **landed**

**Owner:** engine/runtime loop thresholds **only where `planDraftedThisRun`**

- Raise `maxReadOnlyTurnsBeforeMutationNudgeAfterPlan` **2 → 6**. ✅
- Raise `maxSoftMutationNudgesBeforeContinue` **1 → 2** (prefer in-loop nudge). ✅
- Optional: progress fingerprint before Continue — deferred.
- Do **not** implement full empty-strike continue rewrite here. ✅

**Done when:** plan→Build→execute smoke shows ≤1 Continue for a normal multi-file task (or zero until real stall). ✅ (thresholds)

### W6 — Kill dual orchestration (C2) ✅

**Owner:** v8-engine enrichment vs runtime

- Route all plan drafting through runtime 7–8.
- Engine enrichment becomes call-through or deleted.
- Keep `plan_ready` events for hosts.

**Done when:** single code path drafts `PlanArtifact` in production hosts. ✅

**Landed:** `runEnrichmentPlanning` no longer calls `runLiveEnrichmentPlanning` (reason `plan_orchestration_runtime_owned`); carry-only for approved agent plans; runtime dig sets `strategyOverride.skipDiscover` so PlanningPipeline does not rediscover.

### W7 — Automation admission (Codex-like) — **landed**

**Owner:** runtime start / automation

- While `mode=plan` or suspended on plan approval: reject automatic/heartbeat starts (host user actions only).
- Mirror Codex `Automatic => mode != Plan`.

**Done when:** automation cannot spin plan/execute without user Build. ✅

### W8 — Task bands + MCP/Skills + `getPhase` packs (§§3.3–§3.5 / D13–D16) — **landed**

**Owner:** `decision-policy` (band) + `skills` / `mcp-attach` + `campaign` + `prompt-construction` + planning contracts

1. **Bands:** `resolvePlanBand` → normal|medium|big|very_big; skill prefer by band. ✅
2. **Plan-time capabilities:** Zod `plan.capabilities` / `phase.capabilities`; draft stamps skillIds/helpers; MD Capabilities section. ✅
3. **`getPhase(n)`:** pure helper → `PlanExecutionPack`; deterministic previousContext; `serializePlanExecutionPack`. ✅
4. **Build/execute wire:** turn-loop briefcase uses pack text; Decide MCP ∪ pack.mcpIds; Enrich/skills ∪ pack.skillIds. ✅
5. **S6:** skill outline in draft (W3); pack.skillIds drive execute select. ✅
6. **Tests:** getPhase(1)/getPhase(2) + band prefer + serialize + execute planText hygiene. ✅

**Done when:** §3.5 acceptance checklist passes; very_big fixture uses campaign + mini-packs. ✅

### W8b — Dig dry-run checks (D20 / S8) ✅

**Owner:** plan-discovery grant + dig loop

- Extend readonly discovery grant for band ≥ medium to allow non-mutating test/build (cache-only writes).
- Never treat flaky check failure as dig hard-fail; attach hints/gaps instead.
- Still forbid mutating MCP/format/codegen in Plan.

**Done when:** medium+ dig can optionally run a check; readiness still driven by assessor + floors. ✅

**Landed:** `BuildReadonlyDiscoveryGrant` (`DISCOVERY_CORE_TOOLS` vs `DISCOVERY_TOOLS` + `DIG_DRY_RUN_COMMAND_PREFIXES`); `RunDiscoveryModelLoop` soft-records `run_readonly_command` into `verificationHints` / notes (`discovery_dry_run_check_ok` | `_soft_fail`); small dig stays file/search only.

### W9 — Bounded living plan (D19 / S9) ✅

**Owner:** execute loop + plan save + fingerprint

- On material discovery during Build, allow one bounded plan MD/artifact update.
- Hard fingerprint drift → require Steer/re-approve (full replace per S5).
- Do not rewrite the plan every turn.
- **G12:** when implement departs plan, prefer bounded revise over silent drift.

**Done when:** living revise is opt-in/bounded; getPhase reads the updated twin. ✅

**Landed:** `boundedLivingPlanRevise` + drift classify + content fingerprint; execute `path_out_of_scope` soft-adds targets once when `livingPlanReviseEnabled`; desktop Build opts in; hard drift / budget → Steer reason codes; `getPhase` reads updated `planArtifact`.

### W10 — Converge / analyze vs plan (D22 / G2·G11) ✅

**Owner:** verification + planning contracts (read-only)

- After Build slices / campaign complete: read-only report — phases done vs plan, missing targetRefs, scope creep.
- Append gap tasks or openQuestions; **do not** auto-mutate code (Spec Kit converge spirit).
- Fresh-context / adversarial review: host CTA (G11), not a second auto LLM gate.

**Done when:** host can see “converged” vs “gaps vs plan” without a second freeform chat. ✅

**Landed:** `buildConvergeReport` + `ConvergeReport` on `RuntimeRunResult.converge` after agent finish when desk/campaign closed; gaps + suggestedPatches only (no auto Steer/code mutate).

**Host surface:** `extractConvergeOffer` (`@mitii/ui-core`) + `ConvergeReportBanner` on desktop/VS Code; **Continue from gaps** + **Adversarial review** (`buildFreshContextVerifierPrompt`) — report-only Agent ask from converge evidence (no dig dump; no auto Steer / plan mutate).

### W11 — Cleanup & debt (§3.8 C1–C7) ✅

**Owner:** split across W2 / W3b / W4 / W6 / W8 — track as one checklist

- **C1:** ~~Implement clear/compact Build (D21); reason codes; tests that execute prompt lacks dig tool dumps.~~ ✅
- **C2:** ~~Progress W6 — single drafter; no double dig/save.~~ ✅
- **C3:** ~~ENGINE + gates + tests aligned (part of W2).~~ ✅
- **C4:** ~~Finish junk-step stripping + MD without transcripts; regression tests.~~ ✅
- **C5:** ~~Plan-mode zero `update_todos`; discovery desk hygiene (W3b).~~ ✅
- **C6:** ~~Fingerprint / supersede on Steer; stale Build guard.~~ ✅
- **C7:** ~~getPhase prompt hygiene verified in W8 integration tests.~~ ✅

**Done when:** §3.8 cleanup done-when checklist is green. ✅

**Landed (this pass):** ENGINE §10/§11 D1=suspend prose; engine plan-mode path suspends Build CTA (not silent COMPLETE); plan-exit glossary in gates/plan READMEs; C1 execute-prompt regression after `clearContextOnBuild`.

---

## 5. Explicitly deferred

- ~~Global `maxContinueOverrides` / resume counter-reset rewrite~~ **landed** (`shouldResetContinueOverrideCount` — streak resets on successful mutation/git write; `createOfferContinue` reads live count)
- ~~Verification repair Continue~~ **landed** (desktop + VS Code `VerifyRepairOffer` via `run.result.offer`)
- Codex `<proposed_plan>` / PlanDelta protocol streaming (steal later if host needs live plan pane)
- ~~Ask-mode planning hints~~ **landed** (`AskPlanHintBanner` + Switch to Plan CTA)
- Deleting `task-list` module entirely (demote first; delete only if desk unused)
- Full interactive plan editor parity with Cursor’s inline editor (MD open + Build is enough for v1)
- ~~Mermaid-in-plan (Cursor 2.2)~~ **landed** (`buildPlanPhaseMermaid` in serializePlanText / desktop MD)
- ~~“Send selected todos to new agents” (Cursor 2.2)~~ **landed** (PlanFollowStrip select + new Agent chat)
- ~~Host “Research more” / re-dig from readiness gaps~~ **landed** (`buildResearchMorePrompt` + PendingPlanBanner CTA)
- Auto-inviting all MCP servers by inference without pins/mentions/plan ids
- Streaming full plan MD into every execute turn
- Unbounded living-plan rewrite every execute turn (D19 is bounded only)

---

## 5.1 Priority cut (after competitive recheck)

Canonical adopted list: **§3.6 S1–S10**.

**MVP (ship first — closes Cursor/Codex parity gaps users feel):**

1. ~~W3c — progress % + gaps **on plan MD** + one improvise (S1)~~ **landed**  
2. ~~W1–W2 — one exit story (Build suspend) + **ENGINE doc patch (S2 / C3)**~~ **landed**  
3. ~~W3b + W7 — no plan-time todos; no auto turns in Plan (**C5**)~~ **landed**  
4. ~~W3 — enterprise outline + observed-refs + decision-complete + skills structure + **junk-step cleanup (C4)**~~ **landed**  
5. ~~W8 — bands + **getPhase** + capabilities + execute pack wire~~ **landed**  
6. ~~W4 + W5 — host clear-context Build + plan-as-reset + handoff rails~~ **landed**  
7. ~~W8b — dig dry-runs (S8/D20)~~ **landed**  
8. ~~W9 — bounded living plan (S9/D19)~~ **landed**  
9. ~~W10 converge vs plan (D22)~~ **landed**

**MVP plan rewrite workstreams:** all landed (W1–W11).

**Later / optional:**

10. ~~defaultMode=plan host setting (G7)~~ **landed** (`mitii.ui.defaultMode`)  
11. ~~challenge plan CTA (G3/D23)~~ **landed** (host-only; no new gate)  
12. ~~host ConvergeReport surface (W10 done-when)~~ **landed** (`ConvergeReportBanner`)  
13. ~~D21 VS Code clear-context Build parity~~ **landed** (`clearContextOnBuild` on approve)  
14. ~~D8 Agent auto-plan only for bigger problems~~ **landed** (`resolvePlatePlanningDepth`)  
15. ~~D17 hybrid clarify~~ **landed** (soft dig + openQuestions; hard fork = A/B/C only; **evidence_gap** short clarify when dig blocked)  
16. ~~Host Research more / re-dig from readiness gaps~~ **landed** (`PendingPlanBanner` + `buildResearchMorePrompt`)  
17. ~~G11 fresh-context / adversarial review fold into W10~~ **landed** (`buildFreshContextVerifierPrompt` + ConvergeReportBanner CTA)  
18. ~~Mermaid-in-plan~~ **landed** (`## Flow` mermaid from phases in plan MD)  
19. ~~Multi-agent todo split~~ **landed** (select open steps → Send to new agent)  
20. ~~Ask-mode planning hints~~ **landed** (`shouldOfferAskPlanHint` + Switch to Plan banner)  
21. ~~Verification repair Continue (VS Code parity)~~ **landed** (`run.result.offer` + `VerifyRepairOffer`)  
22. ~~Global `maxContinueOverrides` streak reset~~ **landed** (reset on mutation/git write progress; live getter for offer Continue)  
23. ~~D24 / G4 optional `retrySafe` on plan steps~~ **landed** (artifact + draft + serialize MD + host PlanStepView)  
24. ~~G6 second-agent plan review~~ **landed** (`Review in new chat` → Ask follow-up; original Plan/Build thread kept)  
25. ~~G10 parallel phase markers~~ **landed** (optional `parallelizable` / `parallelGroup`; execute stays getPhase-serial)  
26. ~~G9 PR / audit vs plan~~ **landed** (`Check vs plan` CTA + path classifier; W10 converge remains finish-time)  
27. ~~PlanDelta streaming~~ **NonGoal for v1** (MD + Build + getPhase; steal later only if a host needs a live plan pane)

**Status:** Plan rewrite MVP + optional bag **complete**. Do not invent further §5.1 slices. Remaining §5 / G5 / G8 items are product NonGoals outside this bag (task-list delete, full inline editor, auto-MCP invite, full-MD-every-turn, unbounded living plan, Spec Kit multi-file, dig-shell classifier).

---

## 6. Verification plan (when executing)

1. Contract: route matrix + `ResolvePlanExit` + GatesAfterPlan
2. Unit: `CompletePlanMode`, `ShouldSealAgentPlanFirst`, `ShouldRunPlanPipeline`, enterprise outline / observed-refs gates
3. Integration: plan mode → artifact → `.mitii/plans/*.md` → suspend → approve → execute with carried plan
4. Desktop/VS Code: Build banner + no Continue chip on plan route; no `update_todos` in plan traces
5. Fixture smoke: mitii-bench-style migration ask → MD has findings / phases / targetRefs / verify / risks; no invented paths
6. Smoke: plan→Build→patch does not hit Continue wall within first soft-nudge window
7. W3c: saved plan MD includes Discovery readiness %/status/gaps; post-cap run improvises once; ready dig skips improvise
8. W8: band fixtures (normal→very_big); plan MD lists capabilities; getPhase packs; execute prompt scoped to active phase + MCP/Skills filter
9. W11/C1: clear-context Build — execute prompt has no discovery tool dumps
10. ~~W11/C4: saved plan has no `discovery_tool_read` Change steps~~ **landed** (W3 validate strip)

Commands (repo-declared):

```bash
pnpm --filter @mitii/v8 test
pnpm --filter @mitii/sdk build && pnpm --filter @mitii/sdk test
```

---

## 7. File index (touch list)

| Area | Paths |
|------|--------|
| Routes | `runtime/helpers/routes/PlanRoute.ts`, `ExecuteRoute.ts`, `ShouldRunPlanPipeline.ts` |
| Plates | `decision-policy/plates/routes/plan.ts`, `SelectDecisionPlate.ts`, `ShouldSealAgentPlanFirst.ts` |
| Pipeline | `runtime/flow/steps/7-PlanPipeline.ts`, `8-GatesAfterPlan.ts`, `RunThroughPlanPipeline.ts` |
| Exit | `runtime/helpers/plan/ResolvePlanExit.ts`, `gates/predicates/CompletePlanMode.ts` |
| Planning | `modules/planning/**` |
| Dig / progress | `runtime/helpers/plan-discovery/DiscoveryDigPolicy.ts`, `AssessDiscoveryProgress.ts`, `RunDiscoveryModelLoop.ts`, `RunDiscoveryPass.ts` |
| Plan MD readiness | `formatPlanAsAnswer` / CompactPlan + host `savePlanToWorkspace` |
| Draft improvise | `modules/planning/adapters/llm/draftPlanFromDiscovery.ts` (+ new improvise helper) |
| Host offer | `runtime/helpers/host-offer/ResolveCampaignSurface.ts` |
| Resume | `runtime/.../ResumePlanDecision.ts` |
| Post-plan rails | `V8_ENGINE_THRESHOLDS` / MutationNudge (`*AfterPlan*`) |
| Bands / prefer skills | `PreferredSkillIds.ts`, decision-policy taskSize, dig floors |
| MCP plan dig / execute | `modules/mcp-attach/**`, tool grant readonly in discovery |
| Phase packs | new `getPhase` / `PlanExecutionPack` under `runtime/helpers/campaign` or `plan/` |
| Prompt slice | `prompt-construction` consume pack; skills.select / mcp-attach from pack ids |
| Spec drift | `ENGINE_REWRITE_PLAN.md` §6 / §10 |

---

## 8. Suggested execution order

```text
W3c readiness-on-MD+improvise                         (S1 MVP#1)
  → W1+W2 exit/Build + ENGINE patch (S2) + W7 + W3b
  → W3 enterprise + decision-complete (S3) + skills structure (S6) + clarify hybrid (S7)
  → W8 bands + getPhase + MCP/Skills                   ← Mitii wedge
  → W4/W11 Build clear-context (C1/D21) + Steer replace (C6) + plan-as-reset + W5
  → W8b dig dry-runs → W9 living plan → W10 converge → W6 dual-orch cleanup (C2)
```

See §5.1, **§3.6** (S1–S10), **§3.7** (G1–G12), and **§3.8 cleanup (C1–C7 / W11)**. Do not block MVP on Mermaid / PlanDelta / Spec Kit three-file ritual.

---

## 9. Scratch / open mindmap notes

_Use this section while iterating. Promote settled ideas into §§1–4; strike rejected ones._

### Settled lean (pending explicit lock)

- Cursor-like: research → MD plan → Build; Agent plans only for bigger problems.
- Codex-like: no mutate in Plan; no todo-tool in Plan; no automatic turns; decision-complete for big+.
- TaskList: **not** required as plan-time LLM work; derived desk OK at execute.
- Enterprise outline required for explicit Plan / sealed visible plans.
- mitii-bench migration ask is the quality fixture for Plan mode (very_big band).
- Dig: hybrid LLM progress% + hard caps (D10) — **runtime landed**; must **write % into plan** (D11) and **improvise once** when capped/thin (D12).
- **Four bands** (normal → very_big) scale dig, outline, skills, MCP declaration.
- **Build uses `getPhase(n)` mini-packs** — Mitii wedge vs Cursor/Codex dumping full plan.
- Plan records capabilities; execute re-selects/attaches from the pack.
- **Mitii bets to protect:** Zod twin, reason codes, observed-refs, readiness %, getPhase, multi-host.

### Promoted into §3.6 (S1–S10) — do not re-litigate here

D17–D20, MVP cut, ENGINE D1 patch, decision-complete, plan-as-reset, Steer full replace, skills-as-structure, deterministic previousContext, dig dry-runs, deferred living plan, Mitii bets — **all in §3.6 + wired into W2/W3/W4/W8/W8b/W9**.

### Still open

- [ ] Confirm D1–D9 + **D17–D20** / §3.6 with product before coding
- [ ] **Lock D11–D12 / §3.2** then implement W3c (MVP#1)
- [ ] **Lock D13–D16 / §§3.3–3.5** then implement W8 (Mitii wedge)
- [ ] Exact Zod fields for `plan.capabilities` / `phase.capabilities` (ids only vs titles)
- [ ] very_big: introduce Officer `xlarge` or map architecture/migrate → very_big without new enum?
- [ ] Thin / capped_incomplete: Build with warning vs force Steer?
- [ ] Seal-plan-first UX: same banner + enterprise outline as Plan mode?
- [ ] How hard is “no invented files” gate — path set vs directory-level refs?
- [ ] Phase Continue vs step Continue — keep phase gates only?
- [x] D17 v1: clarify chips only vs richer Q&A UI? → **chips for hard forks + openQuestions for soft dig**

### Rejected / do not do

- ~~Progress only in thinking stream~~ — insufficient; plan MD must show readiness.
- ~~Improvise/refine in an unbounded loop until 100%~~ — max one (truncate: two).
- ~~Numeric floors alone as “plan complete”~~ — semantic LLM ready wins when available.
- ~~Dump entire plan + all skills + all MCP into every execute turn~~ — use getPhase packs.
- ~~Plan dig with MCP write/mutate tools~~ — readonly only (dry-run/tests OK under D20).
- ~~One band fits all~~ — normal vs very_big must diverge.
- ~~Block v1 on Cursor inline editor / Mermaid / PlanDelta~~ — MD file + Build is enough.
- ~~Dilute Zod/reason-code twin to match freeform Cursor/Codex~~ — Mitii advantage.
