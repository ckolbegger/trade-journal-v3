# D10 prefactor: user review

Held 2026-12-06 with the user, on the final report (`final-report.md`), one question at a time. Pending decisions: none. New words: none.

## Outcomes

- Tech debt items 1 and 2 (nested ternaries in derive.ts:771 and execution-line.ts:13): kept as tech debt (user, 2026-12-06).
- Tech debt item 3 (two test names saying "coverage NotCovered"): already gone at review; no name matches (2026-12-06).
- Tech debt item 4: renamed, "(O-C3 on Mon Marks)" dropped from the provisional.test.ts case name (user, 2026-12-06).
- Tech debt item 5 (a condition's evidence.instrument and evidence.date): kept on purpose, option (a): three test files use the evidence date to prove which date a condition was read at (user, 2026-12-06).
- Tech debt items 6, 7 and 8 (dead code): removed under the standing direction; the user asked about TradeLifecycle (the Trade List has its own Lifecycle type) and approved the commit (2026-12-06).
- Tech debt items 10 and 11 (Open row repeats its figure and says "close"; tied journal cards swap order): kept as tech debt (user, 2026-12-06).
- Tech debt item 9 (acknowledged-unavailable note dated by the valuation date): fixed test-first in the Today drawer; the note now takes the Expected Mark Date (user, 2026-12-06).
- Ruling, short-quantity sign rule in the UI (storedQuantity beside plannedTotalOf, against ADR 0001): accepted, option (a); settle it in D10 when it decides how a short quantity is shown (user, 2026-12-06).
- Ruling, the Open list's "Prices at" time chosen in TradeList.tsx (.sort().at(-1)): accepted, option (a), left as D11 shipped it (user, 2026-12-06).
- Doubtful ocr finding, T10P.12 (duplicate observations for one Instrument in evaluate): left, option (a); no caller can produce one (user, 2026-12-06).
- Doubtful ocr finding, T10P.21 (no check that settlement is not yet due during Friday's session): added, option (a), to tests/integration/d10p/meter-due.test.ts and e2e/d10p/meter-due.spec.ts; both passed on their first run, and a mutation (settlement read from the provisional evaluation) made both fail (user, 2026-12-06).
- Ruling, axe not run on the since-line and Open-order screens: kept under the standing direction (accessibility kept until release).
- Process deviations (ocr beside the suite for three follow-ons, the resumed subagent, code ahead of red in T10P.19 and T10P.22): accepted as recorded (user, 2026-12-06).

## Commits from the review

- `fad09d2c`: item 4, the test name.
- `51bc9c49`: items 6, 7 and 8, the dead code.
- `c94a0d66`: item 9, the acknowledged-unavailable note's date.
- `13875e5f`: T10P.21's ocr finding, the two assertions.

Each ran unit and integration (3,591 and 483 at the last); the note fix and the assertions also ran their browser spec files. The tag `claude-opus-5.5-d10p` stays on `35c720db`, the agent-done gate.

## Kept as tech debt

Items 1 and 2 (nested ternaries), 10 and 11 (the Open row's repeated figure and "close"; tied journal cards' order). Item 5 is kept on purpose, not as debt. Item 3 was already gone.
