# D10 prefactor structural evidence

## Reading (session 1, 2026-12-04)

Read in full: the handoff, `plan/kickoff.md`, `AGENTS.md`, `.claude/docs/implementing.md`; the breakdown's sections 1, 2, 4, 5, 6, 7, 8, 9 and 10; the design record's sections 1 to 7; `plan/D10-prefactor-spec-changes.md`. From `plan/implementation-plan.md`: "Rules every deliverable follows" with its cumulative obligations and the benchmark rule, the deliverable summary, every decision's heading line (1 to 148), and decisions 113, 115, 122, 143, 147 and 148 in full. The `specs/` ranges of A348 except the acceptance-contract rows: `glossary.md`, ADRs 0001, 0003 and 0007, `overview.md`, `trade-analysis.md`, `trade-views-and-reporting.md`, `market-data.md`, `daily-review.md`, `trade-workflows.md`, `workspace.md`, `ui-contract.md`, `delivery-contract.md`, `trade-record.md` and `reference-catalog.md`. Earlier breakdowns: D11's A346 and A347, D9's P130, P133, A260, W51 and W52, D08P's A211 and W3, the D7S prefactor's P77.

Not read up front, to keep the main session's context small (decision 45's intent, as D11's session did): the other decisions' full text, the earlier deliverables' definition sections, the tech debt list, the acceptance matrix, the acceptance-contract rows of A348, the D7S prefactor's T7SP.17, and `plan/D07-approved-words.md` C1 to C8. Each brief names the ranges its subagent reads, and the main session reads a range itself before a brief, an ocr judgement or a pending decision that depends on it (C1 to C8 and the acceptance rows before the group 4 briefs and the gate).

## Run order (decision 113)

One task at a time, in the Progress section's order; no waves or lanes. Each task is blocked by the tasks the task graph names.

| Task | Level | Blocked by |
|---|---|---|
| T10P.1 | Light | — |
| T10P.2 | Full | T10P.1 |
| T10P.3 | Full | T10P.2 |
| T10P.4 | Full | T10P.3 |
| T10P.5 | Full | T10P.4 |
| T10P.6 | Full | T10P.2 |
| T10P.7 | Full | T10P.3 |
| T10P.8 | Full | T10P.5 |
| T10P.9 | Full | T10P.3 |
| T10P.10 | Full | T10P.5, T10P.7, T10P.9 |
| T10P.11 | Light | T10P.4, T10P.6, T10P.8, T10P.10 |
| T10P.12 | Full | T10P.11 |
| T10P.13 | Full | T10P.12 |
| T10P.14 | Full | T10P.12 |
| T10P.15 | Full | T10P.13, T10P.14 |
| T10P.16 | Full | T10P.15 |
| T10P.17 | Full | T10P.16 |
| T10P.18 | Full | T10P.17 |
| T10P.19 | Full | T10P.18 |
| T10P.20 | Full | T10P.19 |
| T10P.21 | Full | T10P.20 |
| T10P.22 | Full | T10P.21 |
| T10P.23 | Gate | all |
