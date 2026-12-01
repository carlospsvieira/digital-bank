---
name: write-adr
description: Record an Architecture Decision Record in adr/ using the project template, with the next sequential number, and index it. Use when a decision changes architecture, adds a dependency or infrastructure, or the user says "write an ADR".
---

# Write an ADR

1. Find the next number: `ls adr/ | grep -E '^[0-9]{4}-' | sort | tail -1`, then increment.
2. Create `adr/NNNN-kebab-title.md` from `adr/template.md`. Fill **every** section:
   - **Context:** the problem, constraints and forces. Link the code or docs involved.
   - **Decision:** one direct "We will …" statement plus specifics.
   - **Alternatives Considered:** at least two real alternatives with honest pros/cons.
   - **Consequences:** positive _and_ negative, including new technical debt.
   - **Compliance & Validation:** how we'll know it's followed (test, lint rule, hook, review).
   - Status `Proposed` unless the user confirms it is accepted. Date = today.
3. Add a row to the table in `adr/README.md`.
4. If the decision supersedes another ADR, set the old one's status to `Superseded by ADR-NNNN`.
5. If it changes the architecture, update the matching section of `docs/system-design.md` and link the ADR.

Keep it to about one page; ADRs are read by people deciding whether to change things later.
