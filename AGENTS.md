# Karpathy Guidelines

Behavioral guidelines to reduce common LLM coding mistakes, derived from [Andrej Karpathy's observations](https://x.com/karpathy/status/2015883857489522876) on LLM coding pitfalls.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

## 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

## 5. Surface Better Alternatives

I'm always open to ideas on better ways to do things. Please don't hesitate to suggest a better way, or one that has long lasting impact over a tactical change.

---

# Project Workflow Rules (Trade Journal V3)

1. **Prototypes Are the Authoritative Visual & UX Spec:**
   - Before building or modifying any screen, read the corresponding reference file in `prototypes/` (`prototypes/trade-detail/index.html`, `prototypes/review-coach-mockup/index.html`, `prototypes/replay/round-2.html`).
   - Match the prototype's warm paper/ink tokens (`#f7f3ea` ground, `#ffffff` cards, `#1c1b19` ink, `#55524b` muted, `#d9d3c5` hairline borders), pill controls, tabular numerals, and layout structure. Never modify prototypes to match the app.
2. **Browser-Critic Prototype Diff Gate:**
   - Every deliverable's independent browser critic must explicitly verify visual, layout, and token parity against the matching `prototypes/` screen on both desktop and mobile viewports, alongside live upgrade/migration and zero console/page errors.
3. **OCR Artifacts Inside Repo Only:**
   - Store all OpenCodeReview (`ocr`) background and JSON output files under `.ocr/<tag>/` (gitignored and excluded by `.agents/ocr-rule.json`). Never write OCR artifacts to `/tmp`.
4. **Scoped Playwright Locators:**
   - Mounted tabs stay in the DOM via `hidden` to preserve unsaved edits across tab switches. Scope Playwright assertions to visible regions, rails, or tables rather than unscoped `page.getByText(...)`.
5. **Autonomous 5-Bucket Test Matrix & Assertion Rigor:**
   - Before coding each deliverable, draft its 5-bucket Test Matrix (worked examples, lifecycle/availability states, exact boundaries & precision, anomalies/gaps/failure/rollback paths, property-based/universal invariants) grouped by seam and proceed autonomously through vertical TDD slices (pause only on genuine spec/prototype ambiguity or if a planned case must be dropped).
   - Enforce the 5 assertion rules: (a) one contract per `it()` or `it.each` (no multi-scenario mega-tests); (b) reuse `tests/helpers/` builders/harnesses instead of copy-pasting setup; (c) assert exact rejection `field`/reason code, never just `!ok`/`Rejected`; (d) prove non-mutation across all stores via `snapshotAllStores` before vs. after; (e) assert exact `Rational` values alongside display strings and ensure guard tests supply non-vacuous inputs.
   - Keep SVG/chart geometry pure TypeScript tested in Vitest; add `// @vitest-environment jsdom` component tests for stateful interactive UI; use `fast-check` for pure engine invariants; run branch coverage (`vitest run --coverage`) as a gap finder on touched files; include the Test Matrix + assertion rules in `.ocr/<tag>/background.md`.
6. **Vertical Red-Green TDD & Pre-Commit OCR Gate:**
   - Work in strict vertical **Red → Green** TDD slices on every behavioral change or bug fix: write a failing test first, run it to observe red, implement the minimal fix to reach green, and prune/refactor only after green.
   - Before every commit that touches source or test files, run a pre-commit OCR review (`ocr delegate` + `claude -p` per `.agents/skills/ocr-review/SKILL.md`) in a fresh, read-only subagent on the uncommitted working tree, triage every finding, fix all Valid/Doubtful real defects (`high`/`medium` bugs or test gaps) test-first, and run at most **1 verification pass** (**hard cap: 2 passes max per commit**; treat `low`/style nits as non-blocking unless trivial).
   - Create clean local checkpoint commits after each verified task (`tsc --noEmit`, `eslint . --max-warnings=0`, `vitest run`, plus Playwright at milestone boundaries), complete the independent browser-critic gate per deliverable/wave, and tag and push only once signed off.
7. **User-Story-Oriented Vertical Breakdowns:**
   - Organize deliverable task breakdowns vertically around the deliverable's User Stories from `docs/implementation-plan.md` — a minimal Foundation slice first (schema, seeds, and capability manifest only when needed), then complete vertical User Story slices end-to-end through UI so each User Story is runnable and verifiable before moving to the next, followed by Deliverable Gates (integration, E2E, coverage, Browser Critic). Do not group deliverable work into horizontal layer-by-layer phases (e.g., all backend before all UI).
