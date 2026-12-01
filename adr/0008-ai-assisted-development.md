# ADR-0008: AI-Assisted Development Workflow (Claude Code)

* **Status:** Accepted
* **Date:** 2026-12-01
* **Authors:** Carlos Vieira
* **Deciders:** Carlos Vieira

## Context
Much of this codebase is written with an AI coding agent (Claude Code). Unguided agents drift: they ignore conventions, edit generated or applied files, use floats for money, skip tests, and declare work "done" while the build is red. We want the agent to be productive **and** held to the same bar as a senior engineer.

## Decision
We encode the engineering standards as machine-readable project configuration:
* **CLAUDE.md hierarchy** — root (project map, commands, global rules), `apps/api/CLAUDE.md` (domain/ledger rules), `apps/web/CLAUDE.md` (BFF rules + Next 16 warning). Context is loaded only where it's relevant.
* **Skills** (`.claude/skills/*/SKILL.md`) — repeatable workflows: `new-endpoint`, `db-migration`, `write-adr`, `money-movement-checklist`.
* **Subagents** (`.claude/agents/`) — read-only reviewers with a narrow brief: `security-reviewer`, `ledger-auditor`.
* **Hooks** (`.claude/settings.json`) — deterministic guardrails that don't rely on the model remembering: block edits to applied migrations, env files and lockfiles; block dangerous shell commands; auto-format edited files; run typecheck + tests on stop and make the agent keep going if they fail.

The rule of thumb: **advice goes in CLAUDE.md, procedures go in skills, and anything that must always happen goes in hooks.**

## Alternatives Considered

### Alternative 1: No configuration, prompt each time
* **Pros:** Zero setup.
* **Cons:** Inconsistent output; standards live in someone's head.

### Alternative 2: Only CI checks
* **Pros:** Enforced for humans too.
* **Cons:** Feedback arrives minutes later on a PR, not while the agent is working. We keep CI as the final gate *and* add hooks for a fast inner loop.

## Consequences

### Positive (Pros)
* Standards are versioned, reviewable and shared by humans and agents.
* The agent self-corrects before handing work back.

### Negative / Neutral (Cons & Technical Debt)
* The Stop hook adds ~10–30 s to the end of each agent turn.
* The configuration needs maintenance as the code evolves.

## Compliance & Validation
* `docs/ai-workflow.md` documents each piece with examples; hook scripts are plain Node and can be tested by piping JSON into them.
