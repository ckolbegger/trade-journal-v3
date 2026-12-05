# D8aV V1 follow-up — Record entry from the cockpit: critic brief

Independent read-only browser critic. Start the app yourself, drive the production UI, edit nothing. DEV-001 loopback only (`http://localhost:5182`). Authority as in `plan/d8av-v1-critic-brief.md`; no adherence score or composite figures.

## Defect being fixed
The trader created planned trades, opened **Complete detail**, and found no way to add an execution. The cockpit was read-only; the existing `Add execution` form was reachable only by clicking the trade row in the Planned trades list. Prototype `prototypes/trade-detail/index.html` includes `Record entry` / `Record exit` action links in the Identity card.

## What changed
`CompleteDetailView` now renders a `Record entry` action link in the Identity card for Planned trades only. It routes back to the existing plan detail and opens the existing `Add execution` sheet — no new command, no new fact, no write on navigation. `.detail-link` now has a visible link style.

## Flows
1. Onboard Schwab/Main, create a planned Long Call `AAPL 190Call 2026-12-18` (entry 3.00, stop 1.00, target 7.00, qty 2, strike 190, expiration 2026-12-18, multiplier 100). Click the row's **Complete detail** button. Confirm the cockpit shows a visible `Record entry` link in the Identity card.
2. Click `Record entry`. Confirm the cockpit closes, the Planned trade detail appears, and the `Add execution` form is open with empty fields. Record one opening execution through that form and confirm the trade becomes Open with a position — no extra click to find the form.
3. Confirm no store write occurred on merely opening the cockpit or clicking `Record entry` (counts before/after). Check that an Open trade's cockpit does **not** show `Record entry` (no duplicate entry path).
4. Regression: cockpit rail/tabs, narrow 480px layout with no horizontal overflow, and no forbidden adherence text.

For each flow: actions, observed evidence, PASS/FAIL. Any FAIL needs repro, expected vs actual, screenshot. Close browser and stop the server. Report exact browser/OS versions. Edit nothing.
