<div align="center">

<img src="docs/assets/banner-readme.png" alt="ForgeAI Agentic Init" width="720" />

### A G E N T I C &nbsp;&nbsp; I N I T

`Task` → `Context` → `Route` → `Agents` → `Review` → `✓`

**Focused code context for your next AI coding task**

[![npm version](https://img.shields.io/npm/v/forgeai-agentic-init?style=flat-square&logo=npm&logoColor=white)](https://www.npmjs.com/package/forgeai-agentic-init)
[![Node.js ≥20](https://img.shields.io/badge/node-%E2%89%A520-brightgreen?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](./LICENSE)

[Quick start](#quick-start) · [MCP Server](#mcp-server) · [Why ForgeAI](#why-forgeai) · [Monitor](#terminal-monitor) · [Profiles](#profiles) · [Commands](#core-commands)

</div>

---

ForgeAI installs a plain-file `.ai/` harness into your repository: shared
project context, rules, memory, task lifecycle, model routing, review gates,
and bounded context tools. It works with any coding agent that can read
Markdown; no server or database is required.

## Quick start

Requirements: Node.js 20+ and npm, pnpm, or Yarn.

From an existing repository, create context for a specific bug or change:

```bash
npx --yes forgeai-agentic-init@latest context "fix login redirect loop"
```

Use file or symbol names from your project for the best matches. The command
prints source excerpts with file locations, selection reasons, applicable
rules, and detected validation scripts. Give this output to your current
coding agent. No initialization, API key, or adapter configuration is needed.
It does not execute a model or modify your repository by default.

Save it to a **new** file, copy it directly to your clipboard, or request the JSON artifact for automation:

```bash
npx --yes forgeai-agentic-init@latest context "fix login redirect loop" --copy
npx --yes forgeai-agentic-init@latest context "fix login redirect loop" --output login-context.md
npx --yes forgeai-agentic-init@latest context "fix login redirect loop" --json --budget 8000
```

Existing output files are never overwritten; the parent directory must exist.
Selection uses keyword matches and dependencies, not semantic translation.
No matches produce an actionable error. Context may be incomplete: omitted
excerpts and signature-only excerpts are reported. Markdown also lists selected
files without full implementation excerpts. Within objective-matched files,
the compiler searches declaration bodies as well as symbol names, and prioritizes
matching implementation excerpts before test bodies and imports. This is lexical
matching, including limited English word variants in declaration names such as
`estimation` and `estimateTokens`, so a match does not guarantee that the right
implementation is present. Word-variant matching applies within selected files;
file selection still uses the original keyword and dependency rules.
The budget applies to the
estimated JSON artifact size (characters / 4), not exact provider usage or the
rendered Markdown size. Source exclusion percentages are not token savings.
The command works locally once the npm package is available.

## MCP Server

Expose ForgeAI's bounded context compiler and code-quality gates directly to
Claude Code, Cursor, Windsurf, Cline, or VS Code Copilot over `stdio`:

```bash
# Claude Code
claude mcp add forgeai -- npx -y forgeai-agentic-init@latest mcp
```

Or add to `.cursor/mcp.json` / `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "forgeai": {
      "command": "npx",
      "args": ["-y", "forgeai-agentic-init@latest", "mcp"]
    }
  }
}
```

Available MCP tools:
- `forgeai_context`: Compile AST-level source excerpts, rules, and line provenance within a token budget.
- `forgeai_try`: Preview matching source files and exclusion ratios before reading files.
- `forgeai_check_quality`: Check modified or specified files for cyclomatic complexity (`< 10`), LCOV CRAP score (`< 10`), and structural duplication (`< 0.8`).
- `forgeai_diagnostics`: Return compact git status and diff summaries.
- `forgeai_code`: Execute a JavaScript Code Mode script inside an isolated VM sandbox to chain and filter multiple ForgeAI tools (`try`, `context`, `expandContext`, `checkQuality`, `diagnostics`, `graph`) in a single turn.

## Why ForgeAI

| Approach | Granularity | Setup / Infra | Budget Enforcement | Code Quality Gate |
| --- | --- | --- | --- | --- |
| **ForgeAI (`context` / `mcp`)** | AST declarations, signatures & dependency edges | Zero-config (`npx`), no DB or API key | Hard character/4 token budget with signature fallback | Built-in complexity (`< 10`), CRAP & clone detection |
| **Repo dumpers (`repomix`, `code2prompt`)** | Whole files / entire repo | Zero-config | None (dumps entire files) | None |
| **Vector RAG / Embeddings** | Fixed text chunks (often splits syntax nodes) | Requires vector DB + embedding API key | Approximate top-K chunks | None |
| **Manual agent `grep` / `read`** | Ad-hoc | None | Unbounded multi-turn reads | None |

## Optional: install the full workflow

Run the initializer from your project root:

| Package manager | Command |
| --- | --- |
| npm / npx | `npx --yes forgeai-agentic-init@latest --profile auto` |
| npm exec | `npm exec --yes --package=forgeai-agentic-init@latest -- forgeai-init --profile auto` |
| pnpm | `pnpm dlx forgeai-agentic-init@latest --profile auto` |
| Yarn 2+ | `yarn dlx forgeai-agentic-init@latest --profile auto` |

Then build the source graph and verify the harness:

```bash
npx --yes forgeai-agentic-init@latest --refresh-codegraph
npx --yes forgeai-agentic-init@latest --check
```

Finally, tell your coding agent:

```text
Read AGENTS.md and follow the ForgeAI workflow for this task.
```

ForgeAI creates root `AGENTS.md` and `CLAUDE.md` pointers, so Codex and Claude
Code discover the harness automatically. Other tools should start at
`.ai/README.md`.

> Installing the npm package is not initialization. `npm install`, `pnpm add`,
> or `yarn add` only adds a dependency. The commands above execute the CLI and
> create `.ai/`. ForgeAI deliberately has no `postinstall` hook that silently
> writes project files.

## See it before installing

Preview the complete task plan in one command:

```bash
npx --yes forgeai-agentic-init@latest task --dry-run "add authentication middleware"
```

This combines profile detection, relevant context, adapter availability, and
validation commands without writing `.ai/` or changing source files.

Adapter names are annotated as `available`, `unavailable`, or `unknown` using
their configured healthcheck, so a preview exposes setup problems before an
execution attempt.

With a CLI adapter configured, the same command can execute the bounded task
after confirmation:

```bash
npx --yes forgeai-agentic-init@latest task "fix the login validation bug" --yes
```

ForgeAI snapshots git state, checks changes against the selected context (or an
explicit `--write-scope`), and runs detected validation scripts. API-only
adapters remain previewable but cannot apply repository edits.

If no CLI adapter is configured, `task` does not require you to edit router
files. It writes a bounded context artifact and a copy/paste-ready assignment
for the current coding agent, then records the task as `needs-human`. Configure
`.ai/cli-adapters.json` only when ForgeAI should spawn a separate CLI model.

For configured stdin adapters, ForgeAI sends the compact `assignment` payload
by default rather than the full audit artifact. It contains only the selected
excerpts, applicable rules, write boundary, and a fixed JSON response contract;
use `--payload artifact` with `--add-model` when an integration needs the full
machine-readable artifact instead.

For automation, opt into strict response validation:

```bash
forgeai-init --add-model my-agent --command my-agent \
  --model my-model --payload assignment --output json
```

Invalid JSON or a response missing `status`, `summary`, `changed_files`,
`validation`, `risks`, or `next_action` is rejected before ForgeAI records the
route as successful.

The context boundary can be tuned for a task with `--budget`, `--max-depth`,
and `--max-nodes`. If validation must run elsewhere, use `--no-check`; the
saved task report will remain `needs-human` rather than claiming verification.

For CI or scripts, add `--json`; the result includes status, scope, changed
files, validation results, and the next action. Reports are also saved under
`.ai/state/tasks/`.

Preview context selection without creating `.ai/` or writing files:

```bash
npx --yes forgeai-agentic-init@latest try "add authentication middleware"
```

Preview the files initialization would create:

```bash
npx --yes forgeai-agentic-init@latest --dry-run --profile auto
```

## Terminal monitor

The Ink UI is an event monitor. Start it in terminal A from the project root:

```bash
npx --yes forgeai-agentic-init@latest --watch
```

It should immediately show `READY`. In terminal B, run a check to verify the
event connection:

```bash
npx --yes forgeai-agentic-init@latest --check-all
```

You can also send a manual event:

```bash
npx --yes forgeai-agentic-init@latest --emit \
  '{"type":"orchestrator.start","task":"Build auth flow","ts":1720000000}'
```

The monitor receives events from:

- ForgeAI check commands such as `--check` and `--check-all`.
- Native API routes run with `--route`.
- Delegated CLI assignments run through `.ai/router/run-model.ts`.
- Explicit `--emit` calls.

It does **not** inspect arbitrary Codex, Claude Code, or shell processes. If no
ForgeAI command emits an event, `READY` is the expected state. The watcher and
event producer must use the same project directory, or the same absolute
`FORGEAI_PIPE` path.

## What gets installed

```text
.ai/
├── PROJECT.md          project identity and constraints
├── RULES.md            mandatory engineering rules
├── MEMORY.md           durable decisions and pitfalls
├── WORKFLOW.md         task lifecycle
├── AGENT_REGISTRY.md   roles and delegation policy
├── model-routing.yaml  model tiers and token budgets
├── cli-adapters.json   local model CLI adapters
├── api-adapters.json   native API adapters
├── codegraph/          source map and dependency graph
├── skills/             model-agnostic task guidance
├── state/              tasks, reviews, runs, and context artifacts
└── workflows/          review, security, and lifecycle playbooks
```

The detailed operating guide lives in `.ai/README.md` after initialization.

## Profiles

`--profile auto` detects the project stack. You can also select or combine
profiles explicitly:

```bash
npx --yes forgeai-agentic-init@latest --profile nextjs
npx --yes forgeai-agentic-init@latest --profile fastapi+go
npx --yes forgeai-agentic-init@latest --profile tauri+react-native
```

Available profiles: `nextjs`, `sveltekit`, `node-api`, `python-api`, `fastapi`,
`django`, `go`, `rust`, `mobile`, `react-native`, `tauri`, and `monorepo`.

```bash
npx --yes forgeai-agentic-init@latest --list-profiles
```

## Bounded context and routing

Compile only the relevant source context for a task:

```bash
npx --yes forgeai-agentic-init@latest --compile-context \
  --objective "refactor router fallback" \
  --task TASK-20260903-router \
  --output .ai/state/context/TASK-20260903-router.json
```

Route that artifact through a configured adapter:

```bash
npx --yes forgeai-agentic-init@latest --route \
  --artifact .ai/state/context/TASK-20260903-router.json \
  --adapter anthropic
```

API keys are read only from environment variables: `ANTHROPIC_API_KEY`,
`OPENAI_API_KEY`, or `GOOGLE_API_KEY`. Never add keys to project files.

Model routing is explicit. ForgeAI provides policy and adapters; your active
agent still needs to follow `AGENTS.md` and invoke the router when delegation
is useful.

### Experimental System-One routing

ForgeAI can compose calibrated, atomic task signals into a typed routing
decision without generating a chain-of-thought or prose justification:

```bash
npx --yes forgeai-agentic-init@latest --system-one-route \
  --signals .ai/state/system-one-signals.json
```

The result is `answer_now` (`direct` tier), `fast`, or `deliberate`
(`standard` tier). Low-confidence probabilities are pulled toward uncertainty;
high-risk tasks fail closed to deliberate routing. See
`.ai/workflows/system-one-routing.md` for the seven-signal schema. This feature
is experimental: measure pass rate, total tokens, latency, and false-direct
rate on your own tasks before automating execution.

## Core commands

| Command | Purpose |
| --- | --- |
| `context "<objective>"` | Print usable source context without initialization; supports `--copy` (`-c`), `--json`, `--budget`, and `--output` |
| `mcp` | Start the Model Context Protocol (`stdio`) server for Claude Code, Cursor, Windsurf, and Copilot |
| `try "<objective>"` | Preview context selection without initialization |
| `task --dry-run "<objective>"` | Preview a complete bounded task plan |
| `task "<objective>" --yes` | Execute through a CLI adapter and validate the change |
| `--profile auto` | Initialize with stack detection |
| `--upgrade` | Update managed harness files while preserving project state |
| `--refresh-codegraph` | Rebuild the dependency graph |
| `--compile-context` | Create a bounded context artifact |
| `--route` | Send an artifact to a configured model adapter |
| `--watch` | Start the terminal orchestration monitor |
| `--check` | Validate the installed harness |
| `--check-all` | Run all local ForgeAI gates |
| `--check-sessions [--recover-stale]` | Validate active sessions and concurrent locks for overlapping write scopes or stale leases |
| `--lock-session` / `--heartbeat-session` / `--unlock-session` | Atomically acquire, extend, and release worktree-aware write-scope locks |
| `--check-upgrade` | Compare installed harness and CLI versions offline |
| `--decompose` | Produce a scored task decomposition |
| `--system-one-route --signals <file>` | Compose typed signals into a reasoning tier |
| `--evaluate` / `--report` | Record and aggregate task outcomes |

See every command and option:

```bash
npx --yes forgeai-agentic-init@latest --help
```

## CI

A GitHub Actions starter is included at
[`ci-templates/github/forgeai.yml`](./ci-templates/github/forgeai.yml). Pin the
ForgeAI version in CI rather than using `@latest`.

## Upgrade

```bash
npx --yes forgeai-agentic-init@latest --check-upgrade
npx --yes forgeai-agentic-init@latest --upgrade
```

Project context, task journals, run records, routing customizations, and memory
are preserved during a normal upgrade. Use `--force` only when you explicitly
want to overwrite preserved files.

## Development: evaluate context retrieval

From a source checkout with dependencies installed, run
`npm run --silent evaluate:context` to report required implementation coverage
for five local investigations. Add `-- --check` to fail when a requirement is
missing. This measures retrieval, not task success or provider-token savings.
See [the evaluation guide](docs/context-retrieval-evaluation.md) for current
results and limitations.

## License

MIT
