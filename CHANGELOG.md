# Changelog

## Unreleased

## 3.20.2 — 2026-12-11

### Zero runtime dependencies (remove `@babel/parser` and `tsx`)

- Replace `@babel/parser` in `bin/lib/source-analysis.ts` with a zero-dependency
  JS/TS lexer and top-level scanner supporting static/dynamic/`require`/TS
  import-equals, exports (including destructuring), top-level declarations,
  class member names, signatures, `it`/`test` blocks, and balanced delimiter
  validation.
- Replace `tsx` in test and evaluation scripts with a lightweight Node.js
  `registerHooks` loader (`scripts/ts-loader.mjs`) using native TypeScript type
  stripping.
- Remove `@babel/parser` and `tsx` from `package.json` (0 runtime dependencies;
  only `typescript` and `@types/node` remain in `devDependencies`).
- Add unit tests covering the custom JS/TS analyzer (`test/source-analysis.test.ts`).

## 3.20.1 — 2026-12-09

### Remove Ink/React dependencies for faster CLI & MCP startup

- Replace the Ink/React terminal monitor (`bin/lib/watch.tsx` and `bin/ui/*.tsx`)
  with a zero-dependency Node.js monitor (`bin/lib/watch.ts`) reusing the
  existing FIFO pipe reader (`bin/ui/pipe.ts`) and event reducer
  (`bin/ui/reducer.ts`).
- Remove `ink`, `react`, and `@types/react` from `package.json` (cutting 42
  transitive packages so runtime dependencies contain only `@babel/parser`) and
  remove JSX compiler settings from `tsconfig.json` / `tsconfig.build.json`.
- Significantly reduce cold install size and MCP server (`forgeai-init mcp`)
  startup latency.

## 3.20.0 — 2026-12-06

### Bounded Code Mode sandbox for MCP & API adapters

- Add `executeCodeMode` (`bin/lib/code-mode.ts`), a bounded JavaScript VM
  sandbox (`codeGeneration: { strings: false, wasm: false }`) with configurable
  timeout (`100`–`30000` ms), output size caps, sandbox-escape protection,
  explicit `return` and expression-at-end support, and enforced `readScope` /
  `writeScope` / `.ai/` harness boundaries.
- Expose a typed `forgeai` global API inside the sandbox (`try`, `context`,
  `expandContext`, `checkQuality`, `diagnostics`, `graph`, `symbols`,
  `callers`, `runCheck`, `writeScope`, `readScope`, `changedFiles`,
  `readScopedFile`, `writeFile`, `editFile`) so agents can chain and filter
  multiple ForgeAI operations in a single turn.
- Add the `forgeai_code` tool to the MCP server (`forgeai-init mcp`) and update
  `README.md`, `templates/AGENTS.md`, and `templates/CLAUDE.md` to recommend
  `forgeai_code` for multi-step investigation.
- Add multi-provider Code Mode tool-use loops (`bin/lib/api-adapters/code-mode-loop.ts`)
  for Anthropic (`tool_use`), OpenAI (`tool_calls`), and Gemini (`functionCall`),
  enabled via `code_mode` / `max_tool_rounds` in `.ai/api-adapters.json` or the
  `--code-mode` CLI flag on `task` and `--route`.
- Record Code Mode telemetry (`code_mode`, `tool_rounds`, `sandbox_operations`)
  in run records (`bin/lib/run-record.ts`) and emit `code_mode_step` events for
  the Ink terminal UI monitor (`bin/ui/reducer.ts`).
- Refactor touched router, task, API adapter, run-record, and UI reducer modules
  to satisfy ForgeAI cyclomatic complexity (`< 10`) and structural duplication
  (`< 0.8`) gates; fix empty `context_exclusions.profiles` / `include_globs`
  artifact validation in `router.ts` and lazy provider driver resolution across
  API adapters to prevent circular ESM TDZ initialization errors.

## 3.19.0 — 2026-11-23

### Concurrent session locking (Phase 17)

- Add `--lock-session`, `--heartbeat-session`, and `--unlock-session` for atomic
  write-scope lock acquisition, lease extension, and release under
  `.ai/state/locks/<session>.json` (protected by an atomic `.gate.lock` mutex).
- Enforce normalized file and directory prefix overlap checks across both
  `.ai/state/locks/` (including linked `git worktree` checkouts) and active rows
  in `.ai/state/sessions.md`, emitting worktree- and branch-aware conflict
  messages when scopes collide.
- Add lock ownership checks, configurable TTL expiry (`--ttl`), optional PID
  liveness tracking (`--pid`), automatic stale-lock reclamation during lock
  acquisition, and explicit `--check-sessions --recover-stale` cleanup while
  keeping bare `--check-sessions` (and `--check-sessions --json`) strictly
  read-only.
- Integrate crash-safe session lock acquisition and release into `forgeai-init task`
  when executing a CLI adapter, and exclude `.ai/state/locks/` from task safety
  snapshots, out-of-scope file detection, and git tracking (`.gitignore` and
  `--upgrade` preservation).

### Context compiler: symbol-level caller analysis & project memory selection (Phase 10 completion)

- Add symbol-level caller analysis in `compileContext`: identify target symbols
  from objective-matched seed files and extract caller declarations in dependent
  files (including private/non-exported callers) with `caller of "<symbol>"`
  provenance and higher packing priority than generic dependent exports.
- Pack task-applicable project memory sections from `.ai/MEMORY.md` into compiled
  context artifacts (`context`, `--compile-context`, `task`, and `mcp`) when
  populated memory entries match objective terms or reference selected file
  paths, while skipping unpopulated `TODO` template sections.

## 3.18.0 — 2026-11-17

- Add `forgeai-init mcp` (and `--mcp`) to run a built-in Model Context Protocol
  (`stdio`) server exposing `forgeai_context`, `forgeai_try`,
  `forgeai_check_quality`, and `forgeai_diagnostics` to Claude Code, Cursor,
  Windsurf, Cline, and VS Code Copilot.
- Add `--copy` (`-c`) to `context "<objective>"` to copy bounded context directly
  to the system clipboard, and register the short `forgeai` CLI bin alias
  alongside `forgeai-init`.
- Resolve TypeScript/JavaScript path aliases (`@/`, `~/`, `$lib`, `$lib/`, `#`)
  against indexed repository source files during dependency graph construction.
- Add a camelCase/snake_case word-stem fallback pass to seed selection when no
  file path, export, or exact declaration name matches the objective.
- Reuse a fresh `.ai/codegraph/dependency-graph.json` in `context`, `try`, and
  `task` before re-parsing the repository from scratch.
- Fix character-offset corruption in `extractClassMethodSpans` (`--check-quality`)
  when comments or string literals precede or appear inside class methods, and
  skip brace-based class method extraction on Python source files.
- Truncate Rust signature excerpts at the opening brace instead of including up
  to 8 lines of function body.
- Skip the interactive npm update preflight on JSON/machine-output and TUI
  commands (`--json`, `--compile-context`, `--expand-context`,
  `--system-one-route`, `--watch`, `--emit`, `mcp`), and route invalid
  `package.json` notices to `stderr` when `--json` is active.
- Add `.forgeai.pipe` to managed `.gitignore` entries and `task` internal paths,
  and surface a clear POSIX FIFO error on Windows when running `--watch`.
- Update `templates/AGENTS.md` and `templates/CLAUDE.md` to prioritize bounded
  context (`context "<objective>"`) and offline verification (`--check-quality`,
  `--check-upgrade`).

## 3.17.0 — 2026-11-04

- Match common English word variants in declaration names within selected files
  (for example, `estimation` with `estimateTokens`), splitting camelCase,
  acronym, and snake_case identifiers. Preserve existing substring matches.
  The unchanged local retrieval corpus now retrieves all nine required
  implementations across five cases within the same 6,000-token estimated budget.

- Add a development-only `evaluate:context` command with five labeled local
  investigations, implementation coverage, source-provenance checks, budget
  verification, and an optional strict `--check` gate. Document observed misses
  separately from task success or provider-token savings.

- Match objective terms in declaration bodies within seed files, including
  private helpers, so relevant branches can be included even when enclosing
  symbol names do not match the objective.
- Pack matched declarations before test bodies and imports, and use selection
  rank instead of alphabetical file order to break priority ties.
- List selected files without full implementation excerpts in Markdown output.
  Artifact schemas and estimated budget enforcement remain unchanged.
- Add `ub-mode`-inspired engineering guardrails and deterministic code-quality
  gates:
  - Integrate TDD (`Red -> Green -> Refactor`), behavioral testing, root-cause
    discipline, boundary/type discipline, and `Attack the Premise` escalation
    into `.ai/RULES.md`, `.ai/TASTE.md`, `.ai/skills/testing/SKILL.md`,
    `.ai/skills/code-review/SKILL.md`, `.ai/agents/tester.md`, and
    `.ai/workflows/quality-gates.md`.
  - Add `--check-quality [--strict]` (also run during `--check-all` and
    post-task validation) to enforce cyclomatic complexity (`< 10`), LCOV-backed
    CRAP score (`< 10` when `coverage/lcov.info` is present, `null` otherwise),
    and structural duplication-lite (`< 0.8` shingle similarity across changed
    functions, class methods, and existing repository source files). Does not
    bundle a mutation-testing runner.
  - Enforce `Attack the Premise` in `--check-review` when a gated task journal
    records two consecutive `fail` rows for the same validation command or two
    consecutive `Request changes` findings without a `Premise:` statement or
    `## Premise Check` section.
- Remove the unused `ink-testing-library` development dependency. Keep `ink`,
  `react`, and `@types/react`, which are required by the terminal monitor.

## 3.16.0 — 2026-10-12

- Add `context "<objective>"` to compile source excerpts directly from an
  existing repository without initialization, model calls, or automatic writes.
  Supports Markdown stdout, `--json`, exclusive-create `--output`, and bounded
  selection via `--budget`, `--max-depth`, and `--max-nodes`.
- Report no-match selection as a failure for `context`; stop showing a misleading
  100% exclusion ratio in empty `try` previews.
- Explain estimated budgets and incomplete context in the new onboarding flow.
- Align task previews with the existing current-agent handoff behavior.

## 3.15.0 — 2026-09-28

### System-One routing

- Add `--system-one-route --signals <json-file>` to compose seven independent,
  calibrated task signals into typed `answer_now`, `fast`, or `deliberate`
  decisions without asking a generative model to write a routing explanation.
- Shrink low-confidence probabilities toward uncertainty, calculate a
  conservative eligibility lower bound, measure entropy, and fail closed on
  high-risk work before selecting the token-minimal direct tier.
- Add a `direct` tier with a 1,200-token context budget and reduce the `fast`
  tier budget from 4,000 to 2,500 tokens.
- Add provider-native reasoning controls: `reasoning_effort` for OpenAI and
  `thinking_budget`/`thinking_level` for Gemini, including strict validation
  against incompatible provider settings.
- Add a bundled `gemini-direct` API adapter that disables thinking for Gemini
  2.5 Flash and caps visible output at 1,200 tokens.

This release introduces an experimental routing policy, not a claim of
production-proven token savings. Teams should compare pass rate, total tokens,
latency, and false-direct decisions against their own baseline before enabling
automatic execution.

## 3.14.0 — 2026-09-21

### Token-efficient single-agent workflow

- Add compact model-facing assignments that preserve bounded excerpts, rules,
  write scope, contracts, and a standard JSON response contract without sending
  the full audit artifact to stdin adapters.
- Add `payload: assignment|artifact` and optional strict `output: text|json`
  adapter modes. JSON responses are schema-validated before routing succeeds.
- Compare an agent's declared `changed_files` with the actual git changes and
  persist the validated response in the task report.
- Let `task` hand off to the current agent when no CLI adapter is configured;
  router configuration is no longer required for single-agent projects.
- Use packaged baseline rules for pre-initialization context compilation without
  writing `.ai/RULES.md` into the user's repository.
- Make task context bounds apply consistently to previews and execution, and
  add `--no-check` with an explicit `needs-human` result.

### Terminal monitor

- Avoid Ink raw-mode failures when `--watch` runs without an interactive stdin.

## 3.13.0 — 2026-09-14

### User-facing task preview

- Add `task --dry-run "<objective>"`, a single-command preview that combines
  profile detection, bounded context selection, adapter availability, detected
  validation scripts, and explicit next actions. It performs no writes and
  bypasses the update preflight.
- Add bounded `task "<objective>"` execution through CLI adapters with
  confirmation, git-backed out-of-scope detection, and post-run validation.
  Native API-only adapters remain ineligible because they cannot apply edits.
- Persist a structured task report under `.ai/state/tasks/` and support
  `--json` output for automation, including scope, changed files, validation
  results, and next action.
- Show CLI adapter availability during task preview and provide a direct setup
  hint when no adapter is configured. Task execution now runs adapters from the
  target repository root and excludes ForgeAI's own generated state from the
  user-change proof.

### Phase 16.2c — Rust and Python source layouts

- Add a dependency-graph language parser for Rust (`.rs`), indexing public
  functions, structs, enums, traits, types, constants, and modules.
- Resolve Rust `crate::`, `self::`, and `super::` module imports to `*.rs` or
  `mod.rs`, while keeping standard-library and third-party imports external.
- Resolve Python absolute imports from a conventional `src/` layout in addition
  to repository-root packages.
- Rust excerpts now render with a `rust` Markdown fence.

## 3.12.1 — 2026-09-03

### Documentation

- Clarify that npm, pnpm, and Yarn must execute the ForgeAI initializer to
  create `.ai/`; installing the package as a dependency only adds it to the
  package graph. Add equivalent one-off and local-package commands for all
  three package managers, and document why ForgeAI intentionally has no
  `postinstall` hook.
- Replace the long-form README with a focused quick start, a compact command
  reference, and an accurate terminal-monitor troubleshooting flow.

### Terminal monitor

- Show `READY` as soon as the Ink monitor has opened its event pipe, including
  the pipe path and a useful next action instead of an ambiguous `WAITING`.
- Emit `check.run` and `check.result` events from ForgeAI check commands so the
  monitor's checks panel now reflects real CLI activity.

## 3.12.0

### Phase 16.6 — Quantified Context Proof

- **`try` exclusion metrics**: output now shows `~42.1 KB of ~380.4 KB indexed source (89% excluded)` so users see the selection ratio at a glance.
- **State-aware CTA in `try`**: the call-to-action at the bottom of `try` output adapts to the actual state of `.ai/` — `uninitialized`, `graph-unreadable`, `needs-reinit`, `needs-graph`, `needs-refresh`, or `ready`.
- **`--repair-codegraph`**: new CLI command that restores a malformed `graph.json` from the package template with an atomic backup-first approach. Refuses to run if the file is already valid JSON or cannot be read.
- **`--compile-context` source scope**: when `--output` is provided, the log now includes `source scope ~X KB of ~Y KB indexed source (N% excluded)` before the token estimate line.
- **`--check-codegraph` null guards**: no longer crashes with TypeError on `null`, `[]`, `42`, or `{"nodes":[null]}` graph.json inputs — reports `invalid` with a clear message.
- **Shared normalizer**: `normalizeCuratedGraph` moved to `context-pack.ts`; both `readCuratedCodeGraph` and `tryReadCuratedCodeGraph` now use a shared private `parseCuratedCodeGraph`.

### Phase 16.5 — Zero-to-Value: Context Proof

- **`try` subcommand** (`forgeai-init try "<objective>"`): read-only context selection preview requiring no `.ai/` initialization, no file writes, no network calls after the package is locally available. Detects languages and source file counts from the live repo, runs objective-matched context selection, and prints a human-readable terminal report with an included-file table and a three-step CTA for full installation.
- **`normalizeCuratedGraph`**: pure function that rebuilds every CodeGraph node field-by-field so all six spread-iterated fields (`tags`, `entrypoints`, `public_contracts`, `dependencies`, `dependents`, `owners`) are always `string[]` — prevents `TypeError` when `.ai/codegraph/graph.json` exists but has stale or partially-valid schema.
- **Terminal sanitization**: objective, file paths, and selection reasons are stripped of ANSI escape sequences and control characters before display.
- **Update preflight bypass**: `try` never triggers the npm update check or version banner.
- `try` is listed in `--help` with a value description.

## 3.11.0 — 2026-08-13

This release consolidates Phases 16.1, 16.2, and 16.2b, which were developed
after npm `3.10.0` but not published as separate package versions.

### Phase 16.2b — Go language parser

- **Go language support** (`bin/lib/go-analysis.ts`): `goParser` indexes `.go` files with real declaration spans — `func`, method receivers, `type` (struct/interface/alias), grouped `const`/`var`/`type` — including contiguous leading doc-comment blocks. Capitalization-based exports. Test files (`*_test.go`) get `kind: 'test'` and are excluded from exports. Generic types and receivers are handled correctly (type-parameter list bracket-depth counter; `[T ~[16]byte]` and multi-line `[K comparable, V any]` lists both classified correctly).
- **go.mod module-path import resolution**: an import under the module path (e.g. `github.com/acme/svc/store`) resolves to every non-test `.go` file in the target package directory, producing one edge per file. Imports outside the module path are treated as external.
- `ImportResolution.resolved` now carries `paths: readonly string[]` (internal contract; single-path parsers return a one-element array — JS/TS and Python graph output is unchanged).
- Additive `ImportResolutionContext.goModulePath?: string` populated from the root `go.mod`.
- `go.mod` is included in the source fingerprint: changing the module path now correctly reports the graph as stale.
- Go Markdown fences: Go excerpts render inside ` ```go ` blocks in compiled context output.
- `node.language: 'go'` on all Go nodes (`schema_version` stays `1`).

**Note:** repositories containing `.go` files will report `stale` once after upgrade and require `--refresh-codegraph`. Repos with a root `go.mod` but no `.go` files will also report `stale` once (go.mod content now participates in the fingerprint). Repos with neither `.go` files nor a `go.mod` are completely unaffected.

### Phase 16.2 — language parser registry

Additive only (`schema_version` stays
`1`); dependency graphs written by earlier 3.x versions read back unchanged, and
nodes without the new `language` field are treated as `typescript`.

- **Extension-keyed parser registry** (`bin/lib/language-registry.ts`): a stable
  `LanguageParser` contract with a discriminated `ImportResolution` result and a
  fail-fast, atomic registry. The existing Babel JS/TS analyzer is wrapped
  unchanged as `typescriptParser`; JS/TS graphs are byte-stable (guarded by a
  golden-fixture regression test).
- **Python indexing** (`bin/lib/python-analysis.ts`): a line-based parser that
  extracts full declaration spans (decorators through body), export/test
  heuristics (`__all__` or public names), and resolves relative + repo-root
  absolute imports. No new runtime dependency.
- Both the dependency graph and the context compiler/expander now select a parser
  by file extension, so `--context-pack`, `--compile-context`, and
  `--expand-context` handle `.py`/`.pyi` source (never feeding it to Babel).
- **Additive `language` node field** on the dependency graph; Python excerpts
  render with a ```python Markdown fence.
- `.venv` and `__pycache__` are added to the graph-level ignored directories.
- **Phase 16.1 exclusion enforcement now applies to Python**: `migrations/` and
  `alembic/versions/` directly omit `.py`/`.pyi` graph nodes; `.env`/`*.pyc`
  remain documentation-only policy.
- Note: a repository containing Python files reports its dependency graph as
  `stale` once after upgrading; run `forgeai-init --refresh-codegraph`.
- Go registers against the same contract in Phase 16.2b; Rust remains deferred
  to Phase 16.2c.

### Phase 16.1 — profile context-exclusion enforcement

Additive only
(`schema_version` stays `1`); artifacts written by earlier 3.x versions read back
with safe defaults.

### Added

- **Enforced profile exclusions**: each profile's documented `## Context
  exclusion hints` are now enforced during selection by `--context-pack`,
  `--compile-context`, and `--expand-context` — previously advisory prose. An
  excluded path is dropped before it enters the selection, so it never consumes
  the `--max-nodes` bound and traversal never crosses it. Objective keywords are
  not an escape hatch. Enforced profiles: `go`, `rust`, `fastapi`, `django`,
  `react-native`, `sveltekit`, and (new hint sections) `python-api`, `mobile`,
  `tauri`. `nextjs`/`node-api`/`monorepo` add no rules (already covered by the
  graph-level ignored directories). Composite profiles union their components'
  rules. Directory patterns (`vendor/`) match at any depth; filename patterns
  (`*.pb.go`) match at root and nested. Patterns live in code
  (`bin/lib/profile-exclusions.ts`) mirrored by the profile Markdown, guarded by
  a drift test.
  The current graph indexes JS/TS only; non-JS extension rules are forward policy
  for the planned language-parser registry, while matching directories are enforced
  for indexed JS/TS files today.
- **`--include-excluded "<glob>[,<glob>...]"`** on `--context-pack`,
  `--compile-context`, and `--expand-context`: keep repo-relative paths the
  active profile would otherwise exclude. Absolute paths and `.`/`..` segments
  are rejected. It is the only exclusion override.
- **Compiled-artifact fields** `context_exclusions` (`{ profiles, include_globs,
  rules }`) and `omitted_context` (`{ path, pattern, profiles, reason }[]`,
  sorted by path) record the effective policy and dropped paths. `--context-pack`
  gains an "Omitted by Profile Exclusion" Markdown section; the compiled-context
  Markdown mirrors it.
- **`profile_excluded` context-escape reason**: in `--expand-context`, a request
  resolving to an excluded file/test/symbol path is rejected and recorded as a
  `profile_excluded` escape (a symbol resolving to both kept and excluded paths
  partially succeeds). Expansion inherits the primary artifact's persisted policy
  (falling back to the current manifest for legacy primaries) and unions any
  expansion-level `--include-excluded`.

### Changed

- The router (`--validate-artifact`) validates `context_exclusions` and
  `omitted_context` when present (shape, sorted-unique omission paths, and no
  overlap with `selection.files`), accepts their absence on legacy artifacts, and
  normalizes them to safe defaults only after the historical token estimate check.

## 3.10.0 — 2026-07-31

Phase 13D — model-tier routing advice and a human outcome override. Additive
only (`schema_version` stays `1`); 3.9.0 records read back unchanged.

### Added

- **SvelteKit profile** (`--profile sveltekit`): auto-detected from the
  `@sveltejs/kit` dependency, or `svelte.config.js`/`.mjs` with `src/routes/`.
  Adds guidance for
  filesystem routing, server/universal load boundaries, form actions, hooks,
  adapters, and SSR/prerender behavior.
- **Model-tier routing recommendation** (13D): `--report` prints a `Routing`
  advisory naming the **lowest-token** tier (by mean tokens/eval) whose pass rate
  holds within 5 pts of the best tier, withheld until ≥ 2 tiers each have
  `MIN_TIER_SAMPLES` (default **20**, overridable via `--min-samples`) evaluations.
  A tier whose records span more than one provider/model, or that has no derived
  routing signature, is excluded rather than blended/trusted. Presented as an
  explicit **heuristic** (token count, not cost; does not control for task
  difficulty); `--report --json` gains a `routing` object (with
  `heuristic`/`caveat` and, when withheld, `reason`/`reason_code`/`eligible_tiers`)
  and an `invalid_records` array — a corrupt evaluation record is now surfaced (with
  a terminal warning) and withholds routing rather than being silently dropped.
- **`--evaluate --outcome pass|fail --reason "<text>" [--by "<name>"]`** (13D): a
  human can override the outcome of a `Needs human decision` task. Recorded as a
  `manual_override` `outcome_source` with the reason, original verdict, and
  provenance (`decided_by`, `decided_at`). Rejected (no record) for any other
  verdict. Re-evaluating without override flags **preserves** an existing override
  while its verdict is still `Needs human decision` (refreshing metrics only);
  `--clear-outcome` removes it. If the review has since changed to a clear verdict,
  or the stored record is corrupt, `--evaluate` exits 1 rather than overwrite (use
  `--clear-outcome`/`--outcome`, or `--force` — which backs the corrupt file up as
  `<task>.json.corrupt-<ts>` — for a corrupt record). Concurrent `--evaluate` on one
  task is unsupported.

### Changed

- Evaluation records gain a structured `routing_signatures` (`{provider, model}[]`)
  derived from their runs; the run-record validator now requires a non-empty `model`.
- `--outcome`/`--reason`/`--by`/`--clear-outcome` are now a usage error unless
  `--evaluate` is the selected command (previously the override flags were silently
  ignored when another command ran — including a higher-precedence one like `--version`
  given alongside `--evaluate`).

## 3.9.0 — 2026-07-28

Phase 13 — structured evaluation, context experiments, and context-escape
measurement. All schema changes are additive (`schema_version` stays `1`); data
written by earlier 3.x versions reads back with safe defaults.

### Added

- **Structured evaluation records** (13A): `--evaluate --task <id>` joins a
  task's review scorecard, journal, run records, and compiled-context artifact by
  a real `task_id` key, enforces a strict consistency gate, derives the outcome
  from the review `Verdict` (`approve→pass`, `request changes→fail`, `needs human
  decision→partial`), and writes `.ai/state/evaluations/<task_id>.json`.
- **`--report [--json]`** (13A): aggregates evaluation records by model tier
  (pass rate, token cost, latency, retries); `--json` emits the aggregate for CI.
- **`task_id` linkage** (13A): `--compile-context --task <id>` stamps `task_id`
  and `artifact_role` into the artifact; `--route` carries `task_id` into the run
  record.
- **Context experiments** (13B): `--compile-context --mode baseline|compact
  --experiment <EXP-id>`. `baseline` sends selected files whole (budget-honest);
  `compact` is the bounded compilation. Artifacts/evaluation records gain `mode`
  and `experiment_id`; evaluation records gain a `comparability` block; run
  records gain `mode`.
- **Experiment report** (13B): `--report` pairs baseline/compact records by
  `experiment_id` under a comparability gate, reports per-pair and aggregate
  token/latency savings and pass-rate deltas, honors a sample-sufficiency gate
  (`--min-samples`, default 5), and prints an advisory context-mode
  recommendation. `--report --json` gains `experiments` and `recommendation`.
- **Context escapes** (13C): `--expand-context` records every declined
  `need_context` request to a per-task, digest-attributed store at
  `.ai/state/context-escapes/<task_id>/` (`observed/<primary_digest>.json`
  markers + `events/<escape_id>.json` records), covering schema/graph rejections,
  whole-set `budget_exceeded`/`no_new_context`, and the low-capacity early
  return. Records are deduped by `escape_id` filename with atomic writes.
- **`context_escapes` metric** (13C): `--evaluate` reports the count of distinct
  declined context needs for the evaluated primary by content digest — `null`
  when the primary was never observed, `0` when observed with no escapes, `N`
  otherwise; a malformed store fails evaluation and writes no record.
- **`parent_artifact`** (13C): expansion artifacts record their primary's path
  (`null` for primary artifacts).
- Evaluation records and the context-escape store are gitignored (local derived
  state) and preserved on `--upgrade`.

### Changed

- **`--check-evaluation` deprecated (soft)**: it still validates the manual
  `.ai/evaluation/*.md` files but prints a notice pointing to `--evaluate` /
  `--report`. No files are removed.
- **`--expand-context` rejects an expansion artifact as `--artifact`**
  (expansion-of-expansion is not supported) and an artifact outside the
  repository root.

### Migration

Run `forgeai-init --upgrade`. Additive — see `docs/migrations/3.9.0.md`.
Artifacts and run records written before 3.9.0 lack `task_id` / `mode` /
`experiment_id` / `parent_artifact` and read as `null` / `compact`; they are not
retro-evaluated or retro-paired.

## 3.8.0 — 2026-07-23

### Added

- **Streaming output** (Phase 12B): `--route --adapter <name> --stream` streams
  incremental model output to stdout as it arrives, for all three API providers
  (Anthropic, OpenAI, Gemini). Streaming is opt-in; without `--stream` the
  buffered Phase 12A behavior is unchanged. CLI adapters ignore `--stream` (they
  already stream via inherited stdio).
- **Retry with exponential backoff**: per-adapter `max_retries` (0–5, default 2)
  and `retry_base_ms` (default 500) in `.ai/api-adapters.json`. Retryable
  failures (network, 5xx, 429) are retried with `retry_base_ms * 2^attempt`
  backoff before the existing quota→CLI fallback. Auth failures and mid-stream
  failures are never retried.
- **Lifecycle events**: `run_start`, `retry_attempt`, and `run_complete` are
  emitted as NDJSON to the `--watch` pipe (best-effort) and rendered in the
  activity log. `run_complete` describes the API-adapter run only — a `quota`
  completion may precede a successful CLI fallback.
- **`retry_count`** on run records. Records written before 3.8.0 (no
  `retry_count`) are read as `0`.

### Migration

Run `forgeai-init --upgrade`. Additive change — see `docs/migrations/3.8.0.md`.

## 3.7.0 — 2026-07-22

### Added

- **LLM-Native Adapter Layer** (Phase 12A — buffered MVP): `--route --adapter
  anthropic|openai|gemini` delivers a compiled context artifact to the provider
  API via Node.js built-in `fetch` (no new runtime deps). API keys from env
  vars only (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GOOGLE_API_KEY`); never
  stored in project files. Gemini key sent via `x-goog-api-key` header.
- **Normalized error taxonomy:** `ApiCallResult` carries `error_kind`
  (`auth | quota | network | provider | invalid_response`), `http_status`, and
  `retryable`. Auth errors fail fast; quota (HTTP 429) falls back to CLI adapter.
  HTTP 408/5xx responses are `retryable: true`.
- **Config validation:** `loadApiAdapters()` distinguishes missing config (null)
  from invalid config (error), preventing silent CLI fallthrough on typos.
  Validation rejects arrays, unknown providers, empty names, non-string system,
  max_tokens > 65536, and version ≠ 1.
- **Run records:** every API call writes a best-effort JSON record to
  `.ai/state/runs/<run-id>.json`. View with `forgeai-init --list-runs`.
- **`--list-runs`:** prints all run records newest-first.
- **`templates/.ai/api-adapters.json`**: starter config for Anthropic
  (`claude-sonnet-4-6`), OpenAI (`gpt-4.1`), and Gemini (`gemini-2.5-flash`).
  Copy to `.ai/api-adapters.json` and set the relevant env var.
- **`.ai/api-adapters.json` preserved on upgrade** — added to
  `PRESERVE_ON_UPGRADE_FILES`.
- Streaming output, retry loop, and lifecycle events deferred to Phase 12B.

## 3.6.0 — 2026-07-21

### Added

- **CI/CD Integration** (Phase 15): `ci-templates/github/forgeai.yml` ships
  in the npm package — a GitHub Actions workflow with five critical gates
  (`upgrade-check`, `harness-check`, `security`, `codegraph`, `review`). Copy into `.github/workflows/`, replace `VERSION`
  with your harness version from `.ai/manifest.json`. No provider credentials
  required. See [CI/CD Integration](README.md#cicd-integration) in the README.

## 3.5.0 — 2026-07-17

### Added

- **Go profile** (`--profile go`): auto-detected from `go.mod`. Package-boundary,
  `go vet`/`go test` workflow, and context exclusion hints for `vendor/` and
  generated files.
- **Rust profile** (`--profile rust`): auto-detected from `Cargo.toml`. Ownership/
  borrowing guidance, `cargo clippy` workflow, context exclusion hints for `target/`.
- **FastAPI profile** (`--profile fastapi`): auto-detected from exact `fastapi` package
  name in Python dependency files. Pydantic schema guidance and Alembic awareness.
- **Django profile** (`--profile django`): auto-detected from exact `django` package
  name in Python dependency files. App structure, ORM, and migration workflow.
- **React Native profile** (`--profile react-native`): auto-detected from
  `react-native` or `expo` dependencies. Platform targeting, navigation, and native
  module boundary guidance.
- **Profile composition**: `--profile nextjs+monorepo` applies both profiles, stores
  the composite name in the manifest, validates structural correctness (empty
  segments, duplicates, reserved names), and validates each component during
  `--check-profile`.
- **Three-state confidence**: `--check-profile` shows `(confident)`, `(ambiguous)`,
  or `(confidence: unknown)`. `--profile auto` logs a composition suggestion including
  monorepo when multiple primary stacks are found.
- `--upgrade --profile <name>` now uses the explicit profile instead of the manifest
  profile, enabling in-place profile migration (e.g., `mobile` → `react-native`).

### Changed

- Python detection uses format-specific exact-match parsers; `django-stubs` and
  comments no longer produce false positives.
- FastAPI and Django are detected independently; a project with both is reported
  as `ambiguous`.
- Mobile detection separates React Native/Expo (`react-native`) from Flutter/native
  (`mobile`).
- Monorepo secondary-stack warning suggests the composite form
  (`--profile monorepo+<secondary>`).
- `--help` lists all profiles including `go`, `rust`, `fastapi`, `django`,
  `react-native`, and the `a+b` composition syntax.

### Migration

Run `forgeai-init --upgrade`. See `docs/migrations/3.5.0.md`.
React Native/Expo projects: run `forgeai-init --upgrade --profile react-native`
and remove leftover mobile profile files (see migration guide for exact paths).

## 3.4.0 — 2026-07-17

### Added

- `--check-upgrade` command: offline three-state harness version check (`ok` /
  `outdated` / `cli-too-old`). Validates manifest package identity and version
  format. No network access — designed for CI use.
- `--upgrade --dry-run` now classifies managed files as `no change`, `would
  update`, or `would create`. The real apply path uses the same classifier —
  what the preview reports is what the apply does.
- `--upgrade` now logs `updated` (not `created`) when overwriting changed
  managed files, and skips unchanged files entirely (`no change`).
- `--upgrade` refuses to downgrade the harness and exits 1 with a clear message.
- `--upgrade` prints migration notes filtered to the installed-to-current
  version range after a successful update.

### Changed

- Version assertions in `test/lifecycle.test.ts` and `test/profile.test.ts` now
  read from `package.json` dynamically — version bumps no longer require manual
  test edits.
- Upgrade file-operation log paths are normalized to `/` on all platforms.

### Migration

Run `forgeai-init --upgrade`. See `docs/migrations/3.4.0.md`.

## 3.3.0 — 2026-07-14

### Added

- `--validate-artifact` command: validates a compiled context artifact against
  its dependency graph — structural schema, Phase 10 compiler bounds, path
  membership, fingerprint freshness, and token estimate consistency.
- `--route` command: validates and delivers a compiled context artifact to a
  configured `input: 'stdin'` CLI adapter. Writes an append-only routing journal
  to `.ai/state/context-routes.md`. Falls back to stdout when `--adapter` is
  omitted.
- `--expand-context` command: validates a `forgeai_need_context` request,
  resolves symbol/file/test requests against both graphs, and compiles a
  supplemental artifact with kind-aware inclusion and mode-aware deduplication
  against the primary artifact.
- `computeArtifactEstimate()` exported from `context-compiler` as a pure shared
  helper for consistent token estimation.
- `tokenizeObjective()` exported from `context-pack` for use by the expansion
  compiler.
- **Phase 9 (formal)** — `DependencyGraphNode` now stores `declarations: string[]`
  (all top-level non-test symbol names, exported and non-exported). Context pack
  seed scoring gains a declaration name match bucket (weight 1, capped at +1 per
  node, exact token match only) so objectives can find files by internal function
  or class names that are not exported.

### Changed

- `forgeai-init` and `--upgrade` now maintain `.ai/state/context/` and
  `.ai/state/context-routes.md` entries in the project `.gitignore`.

### Migration

Run `forgeai-init --upgrade`. See `docs/migrations/3.3.0.md`.

## 3.2.0 — 2026-07-13

This release delivers Phase 9 (dependency-aware context selection) and Phase 10
(context compiler) together.

### Added

- **Phase 9** — Dependency-aware CodeGraph refresh for TypeScript, TSX,
  JavaScript, and JSX. File hashes and repository fingerprints for stale graph
  detection. Forward/reverse dependency traversal with test prioritization and
  graph-path explanations. Explicit no-match result; no fallback to confidence
  or graph order.
- `forgeai-init --compile-context` for budgeted AST excerpts with JSON and
  Markdown output.
- Full-node extraction with signature fallback and source-line provenance.
- Mandatory and task-applicable rule packing from `.ai/RULES.md`.
- Deterministic read-only git diagnostics and validation-script discovery in
  compiled context artifacts.

### Changed

- `--context-pack` now requires a valid generated dependency graph and refuses
  stale source evidence.
- The default context selection bound is 12 files at traversal depth 2.

### Migration

Existing installations must run `forgeai-init --upgrade`, then explicitly run
`forgeai-init --refresh-codegraph` before using `--context-pack` or
`--compile-context`. Curated `.ai/codegraph/graph.json` and project-owned state
remain preserved. See `docs/migrations/3.2.0.md`.
