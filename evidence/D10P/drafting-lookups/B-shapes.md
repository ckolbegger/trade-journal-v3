# B-shapes: the "Shapes" lookup for the D10 prefactor breakdown

Worktree: /Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5 (branch claude-opus-5.5, read-only). Date 2026-12-04. Design record read: plan/D10-prefactor-design.md sections 3 (3.1 to 3.9), 4.2, 5 (5.1 to 5.4) and section 8 "Shapes" (lines 430 to 458).
Note: `grep` on this machine is ugrep; commands are as run (from the worktree root).

## 1. Key findings

1. **What the fixture views hold.** `tools/fixtures/workspace-fixture.ts:131-156` `viewsOf` builds each snapshot from: `planned`, `open` (Open list items, schema 2+), `closed` (schema 5+), `details` (`getTradeDetail` of every listed Trade), `review` (DailyReview.open overview, schema 3+), `reviewTrades` (`DailyReview.getTrade(...).trade` = **DailyTradeReview**, :183-197, schema 3+), `debts` (schema 4+). So: **Detail views** = `details[]`; **Review views** = `review` (overview: families' WalkedTrade items, `owed` = OwedReflectionsTrade) and `reviewTrades[]` (DailyTradeReview cards, each with its `replay` = TradeReplayView, only in workspace-v7-seed6, workspace-v8, workspace-v8-provider and their three backup twins; workspace-v7 / backup-v7 cards have no `replay`). workspace-v1 holds planned+details only; workspace-v2 planned+open+details; v3+ add review/reviewTrades.
2. **Detail `plan.legs`**: in all 18 files (every Detail): 5, 8, 8, 8, 12, 16, 17, 21, 17, 17 per workspace-v1..v8-provider; backups as their workspace twin (v3/v4 blocked 8, v5 12, v6 16, v7 17, v7-seed6 21, v8 17, v8-provider 17). Always exactly 1 leg per Detail.
3. **Replay `planColumn.terms.legs`** (ReplayPlanLeg instrument/side/quantity/entryPrice): only 6 files: workspace-v7-seed6 (8), workspace-v8 (7), workspace-v8-provider (7) and their 3 backup twins (8/7/7). 1 leg each. Not in workspace-v7 / backup-v7 (their Review cards carry no `replay`). **This does not match section 3.8**, which says each of the 18 snapshots freezes `planColumn.terms.legs`: only these 6 do (Detail `plan.legs` is in all 18).
4. **OwedTradeSummary (`plan`, `optionSide`) is in NO fixture**: `review.owed[]` items are OwedReflectionsTrade (tradeId, underlying, lifecycle, owed, progress); the OwedReflectionsCard that carries `summary: OwedTradeSummary` is not captured by `viewsOf`. `grep '"optionSide":'` = 0 in all 18.
5. **OwedReflection.legs** (`reviewTrades[].reflections[].legs`, `[{factId, side}]`): 2 per file in 12 files: workspace-v6, v7, v7-seed6, v8, v8-provider and backup-v4, v5, v6, v7, v7-seed6, v8, v8-provider. Note backup-v4/v5-blocked hold it but workspace-v4/v5 do not (inference, not checked: the backup snapshots look to have been frozen by a later release).
6. **DailyTradeReview.expiration** (`reviewTrades[].expiration`, `{date, sessionsLeft?}`): 2 per file (1 with sessionsLeft) in the 6 seed6/v8/v8-provider files only.
7. **Detail `contractExpiration`** (`{status, date, days?}`): workspace-v7 3, v7-seed6 4, v8 3, v8-provider 3; backup-v6-blocked 2 (workspace-v6 has 0; inference, not checked: the backup snapshot was frozen by a later release), backup-v7 3, v7-seed6 4, v8 3, v8-provider 3. Also a **save-result field**: `confirmed.postCommit.contractExpiration` (read at d8p/detail.test.ts:54,55,84,85).
8. **TradeEvaluation.observation / coverage / coveredSubtotal** appear at 5 paths (Detail `current.evaluation`, Detail `current.datedLine.evaluation`, Open row `current.datedLine.evaluation`, Review card `evaluation`, Review card `datedLastClose.evaluation`); `staleContext` at Detail `current.evaluation` and Review card `evaluation` only. 16 files (all but v1/v2). Table 2.
9. **Detail `current.mark` / `underlyingMark` / `underlyingMarkResolution` / one-entry `coverage`**: Table 3. `current.coverage` is in every Detail with `current` (16 files). `underlyingMarkResolution` only in the seed6/v8/v8-provider 6 files.
10. **Provisional (`provisional`, `markValued`, `prices`, `pricesAt`) is in NO fixture** (views are built without Provisional Prices). `current` exists as Open row `current` (OpenCurrentFigures, flattened figures + markResolution + datedLine) and Detail `current`; no Open row or Detail carries a `marks` key beside `current` (a new one would be an added field, which `compareSnapshot` allows). (`"marks"` keys that do exist belong to other views: `reviewTrades[].replay.sessions[].marks` 210 to 215 per file, `review.day.lines[].marks`, `review.families[].earlierMarks[].marks`, `review.day.toGo.marks`, all only in the 6 seed6/v8/v8-provider files; see the appendix.)
11. **Trade Summary shape**: two variants only in every file: `Stock {kind, direction, quantity, price}` and `Option {kind, direction, contracts, expiration, strike, right}` (`src/domain/trade-summary.ts:7-22`). Section 3.7 keeps decision 48's variants and moves the type into Trade Analysis, so the shape stays the same; the snapshots stay equal if each value follows today's rules (Planned: planned quantity at intended entry; Open: open Lots' average; Closed: entered Buys' average, option Closed = entered contracts). Summaries appear at 7 paths (Table 4); workspace-v3/v4 lack the Review-side ones (backup-v3/v4 have them).
12. **tools/ readers of removed fields** (section 3): only command-building reads of `plan.legs`: view reads `tools/capacity/measure-page.ts:313,546,1029` (`detail.view.plan.legs[0]!.factId`) and record reads `tools/capacity/measure-page.ts:801`, `tools/fixtures-freeze.ts:199,355,465`, `tools/fixtures/freeze-seed6.ts:128` (`postCommit.trade.plan.legs[0]!.factId`, the stored record, which stays but section 3.9's lint rule does not exempt `tools/`). None of them run under a `verify:*` script (measure-page is `measure:capacity`; freeze scripts are `fixtures:freeze*`). The verify:* path (`verify-fixtures.ts`, `fixture-views.ts`, `snapshot-compare.ts`, `workspace-fixture.ts`, `fixtures-freeze-backup.ts`) reads **no** removed field by name; it reads Open row `current` figures and `current.markResolution` (verify-fixtures.ts:42-51, pre-schema-3 check) and Detail `plan.stops/targets` (verify-fixtures.ts:46-47, fixture-views.ts:155-156), which stay. `tools/fixture-views.test.ts:56,81-84` builds `plan: { legs: [...] }` test data for the generic Instrument walk (not a field read).
13. **More snapshot consumers than section 3.8 names.** Besides verify:fixtures and the 4 tests it lists, these compare views with `expected-views.json` and fail until the snapshots are regenerated (no edit needed in them): d2/migration.test.ts:75,202 (v1), d4/migration.test.ts:53, d5/migration.test.ts:43, d6/migration.test.ts:49, d7/migration.test.ts:38, d11/migration.test.ts:57,86, d11/restore-v8.test.ts:56,71,87, src/coordinators/workspace/migration.test.ts:116,370,371 (v1, v2), src/persistence/schema-v8.test.ts:196. Section 3.8's four (d7s/migration.test.ts:41, d8/round-trip.test.ts:113, d8r/restore.test.ts:31, d8/blocked.test.ts:60) still match.
14. **Section 3.8's integration-read list still matches line for line** (every listed line verified). Lines NOT in it are listed in section 5 below: mostly reads of the section 4.2 / 5.1 fields (observation, staleContext, current.mark, underlyingMark, provisional), contractExpiration, DailyTradeReview.expiration, plus support doubles that call `evaluate` with `frame`/`underlyingFrame` and import `domain/trade-summary.ts`.

## 2. Fixture tables (computed by walking each expected-views.json)

### Table 1. Legs and expirations

| fixture | top-level views | Detail `plan.legs` (Details holding it / leg items) | Replay `planColumn.terms.legs` (cards / leg items) | `reviewTrades[].reflections[].legs` (OwedReflection.legs) | `reviewTrades[].expiration` (DailyTradeReview.expiration; with sessionsLeft) | `details[].contractExpiration` |
|---|---|---|---|---|---|---|
| backup-v3-blocked | planned, open, details, review, reviewTrades | 8 / 8 | 0 / 0 | 0 | 0 (0) | 0 |
| backup-v4-blocked | planned, open, details, review, reviewTrades, debts | 8 / 8 | 0 / 0 | 2 | 0 (0) | 0 |
| backup-v5-blocked | planned, open, closed, details, review, reviewTrades, debts | 12 / 12 | 0 / 0 | 2 | 0 (0) | 0 |
| backup-v6-blocked | planned, open, closed, details, review, reviewTrades, debts | 16 / 16 | 0 / 0 | 2 | 0 (0) | 2 |
| backup-v7 | planned, open, closed, details, review, reviewTrades, debts | 17 / 17 | 0 / 0 | 2 | 0 (0) | 3 |
| backup-v7-seed6 | planned, open, closed, details, review, reviewTrades, debts | 21 / 21 | 8 / 8 | 2 | 2 (1) | 4 |
| backup-v8 | planned, open, closed, details, review, reviewTrades, debts | 17 / 17 | 7 / 7 | 2 | 2 (1) | 3 |
| backup-v8-provider | planned, open, closed, details, review, reviewTrades, debts | 17 / 17 | 7 / 7 | 2 | 2 (1) | 3 |
| workspace-v1 | planned, details | 5 / 5 | 0 / 0 | 0 | 0 (0) | 0 |
| workspace-v2 | planned, open, details | 8 / 8 | 0 / 0 | 0 | 0 (0) | 0 |
| workspace-v3 | planned, open, details, review, reviewTrades | 8 / 8 | 0 / 0 | 0 | 0 (0) | 0 |
| workspace-v4 | planned, open, details, review, reviewTrades, debts | 8 / 8 | 0 / 0 | 0 | 0 (0) | 0 |
| workspace-v5 | planned, open, closed, details, review, reviewTrades, debts | 12 / 12 | 0 / 0 | 0 | 0 (0) | 0 |
| workspace-v6 | planned, open, closed, details, review, reviewTrades, debts | 16 / 16 | 0 / 0 | 2 | 0 (0) | 0 |
| workspace-v7 | planned, open, closed, details, review, reviewTrades, debts | 17 / 17 | 0 / 0 | 2 | 0 (0) | 3 |
| workspace-v7-seed6 | planned, open, closed, details, review, reviewTrades, debts | 21 / 21 | 8 / 8 | 2 | 2 (1) | 4 |
| workspace-v8 | planned, open, closed, details, review, reviewTrades, debts | 17 / 17 | 7 / 7 | 2 | 2 (1) | 3 |
| workspace-v8-provider | planned, open, closed, details, review, reviewTrades, debts | 17 / 17 | 7 / 7 | 2 | 2 (1) | 3 |

### Table 2. TradeEvaluation fields by path: observation / coverage / staleContext / coveredSubtotal

| fixture | `details[].current.evaluation` obs/cov/stale/subtotal | `details[].current.datedLine.evaluation` obs/cov/stale/subtotal | `open[].current.datedLine.evaluation` obs/cov/stale/subtotal | `reviewTrades[].evaluation` obs/cov/stale/subtotal | `reviewTrades[].datedLastClose.evaluation` obs/cov/stale/subtotal |
|---|---|---|---|---|---|
| backup-v3-blocked | 3/3/0/3 | 0/0/0/0 | 0/0/0/0 | 3/3/0/3 | 0/0/0/0 |
| backup-v4-blocked | 3/3/0/3 | 1/1/0/1 | 1/1/0/1 | 3/3/0/3 | 0/0/0/0 |
| backup-v5-blocked | 7/7/3/7 | 3/3/0/3 | 3/3/0/3 | 5/5/3/5 | 3/3/0/3 |
| backup-v6-blocked | 10/10/3/10 | 3/3/0/3 | 3/3/0/3 | 6/6/3/6 | 3/3/0/3 |
| backup-v7 | 11/11/3/11 | 3/3/0/3 | 3/3/0/3 | 7/7/3/7 | 3/3/0/3 |
| backup-v7-seed6 | 15/15/0/15 | 0/0/0/0 | 0/0/0/0 | 8/8/0/8 | 0/0/0/0 |
| backup-v8 | 11/11/3/11 | 3/3/0/3 | 3/3/0/3 | 7/7/3/7 | 3/3/0/3 |
| backup-v8-provider | 11/11/1/11 | 1/1/0/1 | 1/1/0/1 | 7/7/1/7 | 1/1/0/1 |
| workspace-v1 | 0/0/0/0 | 0/0/0/0 | 0/0/0/0 | 0/0/0/0 | 0/0/0/0 |
| workspace-v2 | 0/0/0/0 | 0/0/0/0 | 0/0/0/0 | 0/0/0/0 | 0/0/0/0 |
| workspace-v3 | 3/3/0/3 | 0/0/0/0 | 0/0/0/0 | 3/3/0/3 | 0/0/0/0 |
| workspace-v4 | 3/3/0/3 | 1/1/0/1 | 1/1/0/1 | 3/3/0/3 | 0/0/0/0 |
| workspace-v5 | 7/7/3/7 | 3/3/0/3 | 3/3/0/3 | 5/5/3/5 | 3/3/0/3 |
| workspace-v6 | 10/10/3/10 | 3/3/0/3 | 3/3/0/3 | 6/6/3/6 | 3/3/0/3 |
| workspace-v7 | 11/11/3/11 | 3/3/0/3 | 3/3/0/3 | 7/7/3/7 | 3/3/0/3 |
| workspace-v7-seed6 | 15/15/0/15 | 0/0/0/0 | 0/0/0/0 | 8/8/0/8 | 0/0/0/0 |
| workspace-v8 | 11/11/3/11 | 3/3/0/3 | 3/3/0/3 | 7/7/3/7 | 3/3/0/3 |
| workspace-v8-provider | 11/11/1/11 | 1/1/0/1 | 1/1/0/1 | 7/7/1/7 | 1/1/0/1 |

### Table 3. Detail current, Open row current, Review frame, provisional

| fixture | `details[].current` | Detail `current.mark` | `current.underlyingMark` | `current.underlyingMarkResolution` | Detail `current.coverage` (one-entry list) | Detail `current.markResolution` | `open[].current` | `open[].current.markResolution` | `reviewTrades[].frame` | `provisional` / `markValued` / `pricesAt` (any path) |
|---|---|---|---|---|---|---|---|---|---|---|
| backup-v3-blocked | 3 | 3 | 0 | 0 | 3 | 3 | 3 | 3 | 3 | 0/0/0 |
| backup-v4-blocked | 3 | 3 | 0 | 0 | 3 | 3 | 3 | 3 | 3 | 0/0/0 |
| backup-v5-blocked | 7 | 0 | 0 | 0 | 7 | 5 | 5 | 5 | 5 | 0/0/0 |
| backup-v6-blocked | 10 | 0 | 0 | 0 | 10 | 6 | 6 | 6 | 6 | 0/0/0 |
| backup-v7 | 11 | 1 | 1 | 0 | 11 | 7 | 7 | 7 | 7 | 0/0/0 |
| backup-v7-seed6 | 15 | 7 | 2 | 2 | 15 | 8 | 8 | 8 | 8 | 0/0/0 |
| backup-v8 | 11 | 1 | 1 | 2 | 11 | 7 | 7 | 7 | 7 | 0/0/0 |
| backup-v8-provider | 11 | 6 | 2 | 2 | 11 | 7 | 7 | 7 | 7 | 0/0/0 |
| workspace-v1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0/0/0 |
| workspace-v2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0/0/0 |
| workspace-v3 | 3 | 3 | 0 | 0 | 3 | 3 | 3 | 3 | 3 | 0/0/0 |
| workspace-v4 | 3 | 3 | 0 | 0 | 3 | 3 | 3 | 3 | 3 | 0/0/0 |
| workspace-v5 | 7 | 0 | 0 | 0 | 7 | 5 | 5 | 5 | 5 | 0/0/0 |
| workspace-v6 | 10 | 0 | 0 | 0 | 10 | 6 | 6 | 6 | 6 | 0/0/0 |
| workspace-v7 | 11 | 1 | 1 | 0 | 11 | 7 | 7 | 7 | 7 | 0/0/0 |
| workspace-v7-seed6 | 15 | 7 | 2 | 2 | 15 | 8 | 8 | 8 | 8 | 0/0/0 |
| workspace-v8 | 11 | 1 | 1 | 2 | 11 | 7 | 7 | 7 | 7 | 0/0/0 |
| workspace-v8-provider | 11 | 6 | 2 | 2 | 11 | 7 | 7 | 7 | 7 | 0/0/0 |

(`details[].current.mark` here counts Detail's MarkProvenance `current.mark`; `markResolution` is Detail's/Open row's Mark resolution, not named for removal in section 4.2 but built from the same single frame.)

### Table 4. Trade Summary occurrences and variants

| fixture | `planned[].summary` | `open[].summary` | `closed[].summary` | `details[].summary` | `reviewTrades[].summary` | `reviewTrades[].attention.summary` | `review.families[].trades[].summary` | summary variants (kind: keys) |
|---|---|---|---|---|---|---|---|---|
| backup-v3-blocked | 5 | 3 | 0 | 8 | 3 | 3 | 3 | Stock:kind,direction,quantity,price |
| backup-v4-blocked | 5 | 3 | 0 | 8 | 3 | 3 | 3 | Stock:kind,direction,quantity,price |
| backup-v5-blocked | 5 | 5 | 2 | 12 | 5 | 5 | 5 | Stock:kind,direction,quantity,price |
| backup-v6-blocked | 6 | 6 | 4 | 16 | 6 | 6 | 6 | Option:kind,direction,contracts,expiration,strike,right; Stock:kind,direction,quantity,price |
| backup-v7 | 6 | 7 | 4 | 17 | 7 | 7 | 7 | Option:kind,direction,contracts,expiration,strike,right; Stock:kind,direction,quantity,price |
| backup-v7-seed6 | 6 | 8 | 7 | 21 | 8 | 8 | 8 | Option:kind,direction,contracts,expiration,strike,right; Stock:kind,direction,quantity,price |
| backup-v8 | 6 | 7 | 4 | 17 | 7 | 7 | 7 | Option:kind,direction,contracts,expiration,strike,right; Stock:kind,direction,quantity,price |
| backup-v8-provider | 6 | 7 | 4 | 17 | 7 | 7 | 7 | Option:kind,direction,contracts,expiration,strike,right; Stock:kind,direction,quantity,price |
| workspace-v1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |  |
| workspace-v2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |  |
| workspace-v3 | 5 | 3 | 0 | 8 | 3 | 0 | 0 | Stock:kind,direction,quantity,price |
| workspace-v4 | 5 | 3 | 0 | 8 | 3 | 0 | 0 | Stock:kind,direction,quantity,price |
| workspace-v5 | 5 | 5 | 2 | 12 | 5 | 5 | 5 | Stock:kind,direction,quantity,price |
| workspace-v6 | 6 | 6 | 4 | 16 | 6 | 6 | 6 | Option:kind,direction,contracts,expiration,strike,right; Stock:kind,direction,quantity,price |
| workspace-v7 | 6 | 7 | 4 | 17 | 7 | 7 | 7 | Option:kind,direction,contracts,expiration,strike,right; Stock:kind,direction,quantity,price |
| workspace-v7-seed6 | 6 | 8 | 7 | 21 | 8 | 8 | 8 | Option:kind,direction,contracts,expiration,strike,right; Stock:kind,direction,quantity,price |
| workspace-v8 | 6 | 7 | 4 | 17 | 7 | 7 | 7 | Option:kind,direction,contracts,expiration,strike,right; Stock:kind,direction,quantity,price |
| workspace-v8-provider | 6 | 7 | 4 | 17 | 7 | 7 | 7 | Option:kind,direction,contracts,expiration,strike,right; Stock:kind,direction,quantity,price |

Sample values (workspace-v8): Planned Option `{"kind":"Option","direction":"Long","contracts":"1/1","expiration":"2026-11-20","strike":"60","right":"Call"}`; Planned Stock `{"kind":"Stock","direction":"Long","quantity":"25/1","price":"1851/4"}`; Closed Option `{"kind":"Option","direction":"Short","contracts":"2/1",...}`.

Example shapes (workspace-v8): Detail `plan.legs` = `[{"factId":"fx-0219","side":"Long","instrument":{"kind":"Option","symbol":"JKL","root":"JKL","expiration":"2026-11-20","strike":"60","right":"Call","multiplier":100},"quantity":"1","intendedEntry":"2"}]`; `planColumn.terms.legs` = `[{"instrument":{"kind":"Stock","symbol":"KO"},"side":"Long","quantity":"100/1","entryPrice":"50/1"}]`; `reflections[].legs` = `[{"factId":"fx-0051","side":"Long"}]`; `reviewTrades[].expiration` = `{"date":"2026-12-18","sessionsLeft":19}`; `contractExpiration` = `{"status":"Expires","date":"2026-12-18","days":28}` / `{"status":"Expired","date":"2026-11-20"}`.

## 3. Raw fixture greps (occurrences of the JSON key, any path)

$ grep -o '"legs":' tests/fixtures/*/expected-views.json | sort | uniq -c
```
8 tests/fixtures/backup-v3-blocked/expected-views.json:"legs":
  10 tests/fixtures/backup-v4-blocked/expected-views.json:"legs":
  14 tests/fixtures/backup-v5-blocked/expected-views.json:"legs":
  18 tests/fixtures/backup-v6-blocked/expected-views.json:"legs":
  31 tests/fixtures/backup-v7-seed6/expected-views.json:"legs":
  19 tests/fixtures/backup-v7/expected-views.json:"legs":
  26 tests/fixtures/backup-v8-provider/expected-views.json:"legs":
  26 tests/fixtures/backup-v8/expected-views.json:"legs":
   5 tests/fixtures/workspace-v1/expected-views.json:"legs":
   8 tests/fixtures/workspace-v2/expected-views.json:"legs":
   8 tests/fixtures/workspace-v3/expected-views.json:"legs":
   8 tests/fixtures/workspace-v4/expected-views.json:"legs":
  12 tests/fixtures/workspace-v5/expected-views.json:"legs":
  18 tests/fixtures/workspace-v6/expected-views.json:"legs":
  31 tests/fixtures/workspace-v7-seed6/expected-views.json:"legs":
  19 tests/fixtures/workspace-v7/expected-views.json:"legs":
  26 tests/fixtures/workspace-v8-provider/expected-views.json:"legs":
  26 tests/fixtures/workspace-v8/expected-views.json:"legs":
```

$ grep -o '"planColumn":' tests/fixtures/*/expected-views.json | sort | uniq -c
```
8 tests/fixtures/backup-v7-seed6/expected-views.json:"planColumn":
   7 tests/fixtures/backup-v8-provider/expected-views.json:"planColumn":
   7 tests/fixtures/backup-v8/expected-views.json:"planColumn":
   8 tests/fixtures/workspace-v7-seed6/expected-views.json:"planColumn":
   7 tests/fixtures/workspace-v8-provider/expected-views.json:"planColumn":
   7 tests/fixtures/workspace-v8/expected-views.json:"planColumn":
```

$ grep -o '"terms":' tests/fixtures/*/expected-views.json | sort | uniq -c
```
8 tests/fixtures/backup-v7-seed6/expected-views.json:"terms":
   7 tests/fixtures/backup-v8-provider/expected-views.json:"terms":
   7 tests/fixtures/backup-v8/expected-views.json:"terms":
   8 tests/fixtures/workspace-v7-seed6/expected-views.json:"terms":
   7 tests/fixtures/workspace-v8-provider/expected-views.json:"terms":
   7 tests/fixtures/workspace-v8/expected-views.json:"terms":
```

$ grep -o '"entryPrice":' tests/fixtures/*/expected-views.json | sort | uniq -c
```
8 tests/fixtures/backup-v7-seed6/expected-views.json:"entryPrice":
   7 tests/fixtures/backup-v8-provider/expected-views.json:"entryPrice":
   7 tests/fixtures/backup-v8/expected-views.json:"entryPrice":
   8 tests/fixtures/workspace-v7-seed6/expected-views.json:"entryPrice":
   7 tests/fixtures/workspace-v8-provider/expected-views.json:"entryPrice":
   7 tests/fixtures/workspace-v8/expected-views.json:"entryPrice":
```

$ grep -o '"intendedEntry":' tests/fixtures/*/expected-views.json | sort | uniq -c
```
8 tests/fixtures/backup-v3-blocked/expected-views.json:"intendedEntry":
   8 tests/fixtures/backup-v4-blocked/expected-views.json:"intendedEntry":
  12 tests/fixtures/backup-v5-blocked/expected-views.json:"intendedEntry":
  16 tests/fixtures/backup-v6-blocked/expected-views.json:"intendedEntry":
  21 tests/fixtures/backup-v7-seed6/expected-views.json:"intendedEntry":
  17 tests/fixtures/backup-v7/expected-views.json:"intendedEntry":
  17 tests/fixtures/backup-v8-provider/expected-views.json:"intendedEntry":
  17 tests/fixtures/backup-v8/expected-views.json:"intendedEntry":
   5 tests/fixtures/workspace-v1/expected-views.json:"intendedEntry":
   8 tests/fixtures/workspace-v2/expected-views.json:"intendedEntry":
   8 tests/fixtures/workspace-v3/expected-views.json:"intendedEntry":
   8 tests/fixtures/workspace-v4/expected-views.json:"intendedEntry":
  12 tests/fixtures/workspace-v5/expected-views.json:"intendedEntry":
  16 tests/fixtures/workspace-v6/expected-views.json:"intendedEntry":
  21 tests/fixtures/workspace-v7-seed6/expected-views.json:"intendedEntry":
  17 tests/fixtures/workspace-v7/expected-views.json:"intendedEntry":
  17 tests/fixtures/workspace-v8-provider/expected-views.json:"intendedEntry":
  17 tests/fixtures/workspace-v8/expected-views.json:"intendedEntry":
```

$ grep -o '"optionSide":' tests/fixtures/*/expected-views.json | sort | uniq -c
```
(no output)
```

$ grep -o '"fills":' tests/fixtures/*/expected-views.json | sort | uniq -c
```
21 tests/fixtures/backup-v7-seed6/expected-views.json:"fills":
  19 tests/fixtures/backup-v8-provider/expected-views.json:"fills":
  19 tests/fixtures/backup-v8/expected-views.json:"fills":
  21 tests/fixtures/workspace-v7-seed6/expected-views.json:"fills":
  19 tests/fixtures/workspace-v8-provider/expected-views.json:"fills":
  19 tests/fixtures/workspace-v8/expected-views.json:"fills":
```

$ grep -o '"sessionsLeft":' tests/fixtures/*/expected-views.json | sort | uniq -c
```
1 tests/fixtures/backup-v7-seed6/expected-views.json:"sessionsLeft":
   1 tests/fixtures/backup-v8-provider/expected-views.json:"sessionsLeft":
   1 tests/fixtures/backup-v8/expected-views.json:"sessionsLeft":
   1 tests/fixtures/workspace-v7-seed6/expected-views.json:"sessionsLeft":
   1 tests/fixtures/workspace-v8-provider/expected-views.json:"sessionsLeft":
   1 tests/fixtures/workspace-v8/expected-views.json:"sessionsLeft":
```

$ grep -o '"contractExpiration":' tests/fixtures/*/expected-views.json | sort | uniq -c
```
2 tests/fixtures/backup-v6-blocked/expected-views.json:"contractExpiration":
   4 tests/fixtures/backup-v7-seed6/expected-views.json:"contractExpiration":
   3 tests/fixtures/backup-v7/expected-views.json:"contractExpiration":
   3 tests/fixtures/backup-v8-provider/expected-views.json:"contractExpiration":
   3 tests/fixtures/backup-v8/expected-views.json:"contractExpiration":
   4 tests/fixtures/workspace-v7-seed6/expected-views.json:"contractExpiration":
   3 tests/fixtures/workspace-v7/expected-views.json:"contractExpiration":
   3 tests/fixtures/workspace-v8-provider/expected-views.json:"contractExpiration":
   3 tests/fixtures/workspace-v8/expected-views.json:"contractExpiration":
```

$ grep -o '"observation":' tests/fixtures/*/expected-views.json | sort | uniq -c
```
6 tests/fixtures/backup-v3-blocked/expected-views.json:"observation":
   8 tests/fixtures/backup-v4-blocked/expected-views.json:"observation":
  21 tests/fixtures/backup-v5-blocked/expected-views.json:"observation":
  25 tests/fixtures/backup-v6-blocked/expected-views.json:"observation":
  23 tests/fixtures/backup-v7-seed6/expected-views.json:"observation":
  27 tests/fixtures/backup-v7/expected-views.json:"observation":
  21 tests/fixtures/backup-v8-provider/expected-views.json:"observation":
  27 tests/fixtures/backup-v8/expected-views.json:"observation":
   6 tests/fixtures/workspace-v3/expected-views.json:"observation":
   8 tests/fixtures/workspace-v4/expected-views.json:"observation":
  21 tests/fixtures/workspace-v5/expected-views.json:"observation":
  25 tests/fixtures/workspace-v6/expected-views.json:"observation":
  23 tests/fixtures/workspace-v7-seed6/expected-views.json:"observation":
  27 tests/fixtures/workspace-v7/expected-views.json:"observation":
  21 tests/fixtures/workspace-v8-provider/expected-views.json:"observation":
  27 tests/fixtures/workspace-v8/expected-views.json:"observation":
```

$ grep -o '"coverage":' tests/fixtures/*/expected-views.json | sort | uniq -c
```
12 tests/fixtures/backup-v3-blocked/expected-views.json:"coverage":
  14 tests/fixtures/backup-v4-blocked/expected-views.json:"coverage":
  35 tests/fixtures/backup-v5-blocked/expected-views.json:"coverage":
  45 tests/fixtures/backup-v6-blocked/expected-views.json:"coverage":
  53 tests/fixtures/backup-v7-seed6/expected-views.json:"coverage":
  49 tests/fixtures/backup-v7/expected-views.json:"coverage":
  43 tests/fixtures/backup-v8-provider/expected-views.json:"coverage":
  49 tests/fixtures/backup-v8/expected-views.json:"coverage":
  12 tests/fixtures/workspace-v3/expected-views.json:"coverage":
  14 tests/fixtures/workspace-v4/expected-views.json:"coverage":
  35 tests/fixtures/workspace-v5/expected-views.json:"coverage":
  45 tests/fixtures/workspace-v6/expected-views.json:"coverage":
  53 tests/fixtures/workspace-v7-seed6/expected-views.json:"coverage":
  49 tests/fixtures/workspace-v7/expected-views.json:"coverage":
  43 tests/fixtures/workspace-v8-provider/expected-views.json:"coverage":
  49 tests/fixtures/workspace-v8/expected-views.json:"coverage":
```

$ grep -o '"staleContext":' tests/fixtures/*/expected-views.json | sort | uniq -c
```
6 tests/fixtures/backup-v5-blocked/expected-views.json:"staleContext":
   6 tests/fixtures/backup-v6-blocked/expected-views.json:"staleContext":
   6 tests/fixtures/backup-v7/expected-views.json:"staleContext":
   2 tests/fixtures/backup-v8-provider/expected-views.json:"staleContext":
   6 tests/fixtures/backup-v8/expected-views.json:"staleContext":
   6 tests/fixtures/workspace-v5/expected-views.json:"staleContext":
   6 tests/fixtures/workspace-v6/expected-views.json:"staleContext":
   6 tests/fixtures/workspace-v7/expected-views.json:"staleContext":
   2 tests/fixtures/workspace-v8-provider/expected-views.json:"staleContext":
   6 tests/fixtures/workspace-v8/expected-views.json:"staleContext":
```

$ grep -o '"coveredSubtotal":' tests/fixtures/*/expected-views.json | sort | uniq -c
```
6 tests/fixtures/backup-v3-blocked/expected-views.json:"coveredSubtotal":
   8 tests/fixtures/backup-v4-blocked/expected-views.json:"coveredSubtotal":
  21 tests/fixtures/backup-v5-blocked/expected-views.json:"coveredSubtotal":
  25 tests/fixtures/backup-v6-blocked/expected-views.json:"coveredSubtotal":
  23 tests/fixtures/backup-v7-seed6/expected-views.json:"coveredSubtotal":
  27 tests/fixtures/backup-v7/expected-views.json:"coveredSubtotal":
  21 tests/fixtures/backup-v8-provider/expected-views.json:"coveredSubtotal":
  27 tests/fixtures/backup-v8/expected-views.json:"coveredSubtotal":
   6 tests/fixtures/workspace-v3/expected-views.json:"coveredSubtotal":
   8 tests/fixtures/workspace-v4/expected-views.json:"coveredSubtotal":
  21 tests/fixtures/workspace-v5/expected-views.json:"coveredSubtotal":
  25 tests/fixtures/workspace-v6/expected-views.json:"coveredSubtotal":
  23 tests/fixtures/workspace-v7-seed6/expected-views.json:"coveredSubtotal":
  27 tests/fixtures/workspace-v7/expected-views.json:"coveredSubtotal":
  21 tests/fixtures/workspace-v8-provider/expected-views.json:"coveredSubtotal":
  27 tests/fixtures/workspace-v8/expected-views.json:"coveredSubtotal":
```

$ grep -o '"mark":' tests/fixtures/*/expected-views.json | sort | uniq -c
```
39 tests/fixtures/backup-v3-blocked/expected-views.json:"mark":
  41 tests/fixtures/backup-v4-blocked/expected-views.json:"mark":
  39 tests/fixtures/backup-v5-blocked/expected-views.json:"mark":
  43 tests/fixtures/backup-v6-blocked/expected-views.json:"mark":
 155 tests/fixtures/backup-v7-seed6/expected-views.json:"mark":
  63 tests/fixtures/backup-v7/expected-views.json:"mark":
 227 tests/fixtures/backup-v8-provider/expected-views.json:"mark":
  82 tests/fixtures/backup-v8/expected-views.json:"mark":
  39 tests/fixtures/workspace-v3/expected-views.json:"mark":
  41 tests/fixtures/workspace-v4/expected-views.json:"mark":
  39 tests/fixtures/workspace-v5/expected-views.json:"mark":
  43 tests/fixtures/workspace-v6/expected-views.json:"mark":
 155 tests/fixtures/workspace-v7-seed6/expected-views.json:"mark":
  63 tests/fixtures/workspace-v7/expected-views.json:"mark":
 227 tests/fixtures/workspace-v8-provider/expected-views.json:"mark":
  82 tests/fixtures/workspace-v8/expected-views.json:"mark":
```

$ grep -o '"underlyingMark":' tests/fixtures/*/expected-views.json | sort | uniq -c
```
2 tests/fixtures/backup-v7-seed6/expected-views.json:"underlyingMark":
   1 tests/fixtures/backup-v7/expected-views.json:"underlyingMark":
   2 tests/fixtures/backup-v8-provider/expected-views.json:"underlyingMark":
   1 tests/fixtures/backup-v8/expected-views.json:"underlyingMark":
   2 tests/fixtures/workspace-v7-seed6/expected-views.json:"underlyingMark":
   1 tests/fixtures/workspace-v7/expected-views.json:"underlyingMark":
   2 tests/fixtures/workspace-v8-provider/expected-views.json:"underlyingMark":
   1 tests/fixtures/workspace-v8/expected-views.json:"underlyingMark":
```

$ grep -o '"underlyingMarkResolution":' tests/fixtures/*/expected-views.json | sort | uniq -c
```
2 tests/fixtures/backup-v7-seed6/expected-views.json:"underlyingMarkResolution":
   2 tests/fixtures/backup-v8-provider/expected-views.json:"underlyingMarkResolution":
   2 tests/fixtures/backup-v8/expected-views.json:"underlyingMarkResolution":
   2 tests/fixtures/workspace-v7-seed6/expected-views.json:"underlyingMarkResolution":
   2 tests/fixtures/workspace-v8-provider/expected-views.json:"underlyingMarkResolution":
   2 tests/fixtures/workspace-v8/expected-views.json:"underlyingMarkResolution":
```

$ grep -o '"markResolution":' tests/fixtures/*/expected-views.json | sort | uniq -c
```
6 tests/fixtures/backup-v3-blocked/expected-views.json:"markResolution":
   6 tests/fixtures/backup-v4-blocked/expected-views.json:"markResolution":
  10 tests/fixtures/backup-v5-blocked/expected-views.json:"markResolution":
  12 tests/fixtures/backup-v6-blocked/expected-views.json:"markResolution":
  16 tests/fixtures/backup-v7-seed6/expected-views.json:"markResolution":
  14 tests/fixtures/backup-v7/expected-views.json:"markResolution":
  14 tests/fixtures/backup-v8-provider/expected-views.json:"markResolution":
  14 tests/fixtures/backup-v8/expected-views.json:"markResolution":
   6 tests/fixtures/workspace-v3/expected-views.json:"markResolution":
   6 tests/fixtures/workspace-v4/expected-views.json:"markResolution":
  10 tests/fixtures/workspace-v5/expected-views.json:"markResolution":
  12 tests/fixtures/workspace-v6/expected-views.json:"markResolution":
  16 tests/fixtures/workspace-v7-seed6/expected-views.json:"markResolution":
  14 tests/fixtures/workspace-v7/expected-views.json:"markResolution":
  14 tests/fixtures/workspace-v8-provider/expected-views.json:"markResolution":
  14 tests/fixtures/workspace-v8/expected-views.json:"markResolution":
```

$ grep -o '"provisional":' tests/fixtures/*/expected-views.json | sort | uniq -c
```
(no output)
```

$ grep -o '"markValued":' tests/fixtures/*/expected-views.json | sort | uniq -c
```
(no output)
```

$ grep -o '"pricesAt":' tests/fixtures/*/expected-views.json | sort | uniq -c
```
(no output)
```

$ grep -o '"prices":' tests/fixtures/*/expected-views.json | sort | uniq -c
```
(no output)
```

$ grep -o '"current":' tests/fixtures/*/expected-views.json | sort | uniq -c
```
17 tests/fixtures/backup-v3-blocked/expected-views.json:"current":
  17 tests/fixtures/backup-v4-blocked/expected-views.json:"current":
  29 tests/fixtures/backup-v5-blocked/expected-views.json:"current":
  38 tests/fixtures/backup-v6-blocked/expected-views.json:"current":
  52 tests/fixtures/backup-v7-seed6/expected-views.json:"current":
  42 tests/fixtures/backup-v7/expected-views.json:"current":
  42 tests/fixtures/backup-v8-provider/expected-views.json:"current":
  42 tests/fixtures/backup-v8/expected-views.json:"current":
   6 tests/fixtures/workspace-v3/expected-views.json:"current":
   6 tests/fixtures/workspace-v4/expected-views.json:"current":
  12 tests/fixtures/workspace-v5/expected-views.json:"current":
  38 tests/fixtures/workspace-v6/expected-views.json:"current":
  52 tests/fixtures/workspace-v7-seed6/expected-views.json:"current":
  42 tests/fixtures/workspace-v7/expected-views.json:"current":
  42 tests/fixtures/workspace-v8-provider/expected-views.json:"current":
  42 tests/fixtures/workspace-v8/expected-views.json:"current":
```

$ grep -o '"summary":' tests/fixtures/*/expected-views.json | sort | uniq -c
```
25 tests/fixtures/backup-v3-blocked/expected-views.json:"summary":
  25 tests/fixtures/backup-v4-blocked/expected-views.json:"summary":
  39 tests/fixtures/backup-v5-blocked/expected-views.json:"summary":
  50 tests/fixtures/backup-v6-blocked/expected-views.json:"summary":
  66 tests/fixtures/backup-v7-seed6/expected-views.json:"summary":
  55 tests/fixtures/backup-v7/expected-views.json:"summary":
  55 tests/fixtures/backup-v8-provider/expected-views.json:"summary":
  55 tests/fixtures/backup-v8/expected-views.json:"summary":
  19 tests/fixtures/workspace-v3/expected-views.json:"summary":
  19 tests/fixtures/workspace-v4/expected-views.json:"summary":
  39 tests/fixtures/workspace-v5/expected-views.json:"summary":
  50 tests/fixtures/workspace-v6/expected-views.json:"summary":
  66 tests/fixtures/workspace-v7-seed6/expected-views.json:"summary":
  55 tests/fixtures/workspace-v7/expected-views.json:"summary":
  55 tests/fixtures/workspace-v8-provider/expected-views.json:"summary":
  55 tests/fixtures/workspace-v8/expected-views.json:"summary":
```

## 4. tools/ greps

verify:* scripts (package.json): verify:hooks (tools/verify-hooks.sh), verify:release, verify:capabilities, verify:releases, verify:no-fault-hooks, verify:capacity (tools/verify-capacity.ts: imports only src/delivery/capacity.ts, src/persistence/schema.ts, tools/capacity/profile.ts), verify:fixtures (tools/verify-fixtures.ts -> fixture-views.ts, fixture-schemas.ts, fixtures/snapshot-compare.ts, fixtures-freeze-backup.ts, fixtures/workspace-fixture.ts), verify:session-policy, verify:wording (eslint).

$ grep -rnE 'legs' tools --include='*.ts' --include='*.js' --include='*.mjs' --include='*.sh'
```
tools/fixture-views.test.ts:56:  const optionDetail = { tradeId: 'T-O', lifecycle: { stored: 'Open' }, payoff: { planned: noAnchor, current: noAnchor }, settlement: [], plan: { legs: [{ instrument: stock }] } };
tools/fixture-views.test.ts:81:    const detail = { ...optionDetail, plan: { legs: [{ instrument: option }, { instrument: { ...stock, multiplier: 100 } }] } };
tools/fixture-views.test.ts:83:      'views.details[0].plan.legs[0].instrument (option Instrument)',
tools/fixture-views.test.ts:84:      'views.details[0].plan.legs[1].instrument (Stock multiplier 100)',
tools/fixtures-freeze.ts:110:      legs: [{ side: 'Long', instrument: { kind: 'Stock', symbol: plan.symbol }, quantity: plan.quantity, intendedEntry: plan.entry }],
tools/fixtures-freeze.ts:177:      legs: [{ side: 'Long', instrument: { kind: 'Stock', symbol: open.symbol }, quantity: '100', intendedEntry: '50.00' }],
tools/fixtures-freeze.ts:199:      intent: { kind: 'ServesPlannedLeg', plannedLegId: trade.plan.legs[0]!.factId },
tools/fixtures-freeze.ts:330:      legs: [{ side: 'Long', instrument: { kind: 'Stock', symbol }, quantity: '100', intendedEntry: '50.00' }],
tools/fixtures-freeze.ts:355:          intent: { kind: 'ServesPlannedLeg', plannedLegId: trade.plan.legs[0]!.factId },
tools/fixtures-freeze.ts:440:      legs: [{ side: options.side, instrument: options.instrument, quantity: options.quantity, intendedEntry: options.intendedEntry }],
tools/fixtures-freeze.ts:465:            intent: { kind: 'ServesPlannedLeg', plannedLegId: trade.plan.legs[0]!.factId },
tools/capacity/measure-page.ts:313:            intent: { kind: 'ServesPlannedLeg' as const, plannedLegId: detail.view.plan.legs[0]!.factId },
tools/capacity/measure-page.ts:461:      legs: [{ side: 'Long', instrument: { kind: 'Stock', symbol }, quantity: String(10 + (i % 90)), intendedEntry: `${entry}.25` }],
tools/capacity/measure-page.ts:546:        planLeg = detail.view.plan.legs[0]!.factId;
tools/capacity/measure-page.ts:776:        legs: [
tools/capacity/measure-page.ts:801:    planned.push({ tradeId: confirmed.receipt.tradeId, kind, instrument, legId: confirmed.postCommit.trade.plan.legs[0]!.factId, n });
tools/capacity/measure-page.ts:1029:        intent: { kind: 'ServesPlannedLeg' as const, plannedLegId: detail.view.plan.legs[0]!.factId },
tools/fixtures/freeze-seed6.ts:104:        legs: [{ side: options.side, instrument: options.instrument, quantity: options.quantity, intendedEntry: options.intendedEntry }],
tools/fixtures/freeze-seed6.ts:128:              intent: { kind: 'ServesPlannedLeg', plannedLegId: planned.plan.legs[0]!.factId },
```

$ grep -rnE 'planColumn' tools --include='*.ts' --include='*.js' --include='*.mjs' --include='*.sh'
```
tools/replay-view-fields.test.ts:2:import { againstPlanOf, planColumnWithTerms } from '../tests/support/replay-view-fields.ts';
tools/replay-view-fields.test.ts:9:    const column = planColumnWithTerms(xyz, 100, 90, 120);
tools/replay-view-fields.test.ts:16:    const column = planColumnWithTerms(xyz, 100.5, 90, 120);
tools/replay-view-fields.test.ts:22:    const column = planColumnWithTerms(xyz, 100.1, 90, 120, 2);
```

$ grep -rnE 'terms' tools --include='*.ts' --include='*.js' --include='*.mjs' --include='*.sh'
```
tools/replay-view-fields.test.ts:26:    const [stop, target] = column.terms?.conditions ?? [];
```

$ grep -rnE 'ReplayPlanLeg' tools --include='*.ts' --include='*.js' --include='*.mjs' --include='*.sh'
```
(no output)
```

$ grep -rnE 'optionSide' tools --include='*.ts' --include='*.js' --include='*.mjs' --include='*.sh'
```
(no output)
```

$ grep -rnE 'OwedTradeSummary' tools --include='*.ts' --include='*.js' --include='*.mjs' --include='*.sh'
```
(no output)
```

$ grep -rnE 'sessionsLeft' tools --include='*.ts' --include='*.js' --include='*.mjs' --include='*.sh'
```
(no output)
```

$ grep -rnE 'contractExpiration' tools --include='*.ts' --include='*.js' --include='*.mjs' --include='*.sh'
```
(no output)
```

$ grep -rnE 'ContractExpiration' tools --include='*.ts' --include='*.js' --include='*.mjs' --include='*.sh'
```
(no output)
```

$ grep -rnE 'observation' tools --include='*.ts' --include='*.js' --include='*.mjs' --include='*.sh'
```
tools/verify-fixtures.ts:60:  const observations = (workspace?.stores['observations']?.records ?? []) as { marks: { source: unknown; intention?: string }[]; bars: unknown[]; acknowledgments: unknown[] }[];
tools/verify-fixtures.ts:61:  const marks = observations.flatMap((o) => o.marks);
tools/verify-fixtures.ts:66:    ['Bars', observations.some((o) => o.bars.length > 0)],
tools/verify-fixtures.ts:67:    ['an acknowledgment', observations.some((o) => o.acknowledgments.length > 0)],
tools/smoke-provider.ts:37:const { observations, diagnostics } = await adapter.fetchClosingObservations({
tools/smoke-provider.ts:41:print(`observations: ${observations.length}, diagnostics: ${diagnostics.length}`);
tools/smoke-provider.ts:42:for (const o of observations) {
tools/smoke-provider.ts:50:const bar = observations.some((o) => o.kind === 'DailyBar' && o.instrumentKey === STOCK && o.tradingDate === date);
tools/smoke-provider.ts:51:const quote = observations.some((o) => o.kind === 'Quote' && o.instrumentKey === OPTION && o.tradingDate === date);
tools/bench-partial.ts:76:      const observations = (await all<{ instrumentKey: string; tradingDate: string; marks: { intention: string }[] }>('observations')).map((o) => ({
tools/bench-partial.ts:84:      return { trades, entries, declines, debts, observations, schemaVersion: schema?.schemaVersion };
tools/bench/compare.test.ts:65:const none: StoredRows = { trades: [], entries: [], declines: [], debts: [], observations: [] };
tools/bench/compare.test.ts:89:      observations: [
tools/bench/compare.test.ts:127:      observations: [marks('2027-02-17', 'OPEN1'), marks('2027-02-16', 'OPEN2'), marks('2027-02-17', 'OTHER')],
tools/bench/compare.test.ts:142:    const rows: StoredRows = { ...none, observations: [marks('2027-02-16'), marks('2027-02-17')], entries: [action('2027-02-16', { momentTime: '2027-02-16T21:00:00Z' }), action('2027-02-17'), action('2027-02-17', { anchorTradeId: 'b' })] };
tools/bench/compare.test.ts:147:    const observations = [marks('2027-02-17')];
tools/bench/compare.test.ts:148:    expect(() => lastSessionOf({ ...none, observations })).toThrow(/no Daily Trade Review Action/);
tools/bench/compare.test.ts:149:    expect(() => lastSessionOf({ ...none, observations, entries: [action('2027-02-17'), action('2027-02-17', { momentTime: '2027-02-17T18:00:00Z' })] })).toThrow(/close/);
tools/bench/compare.test.ts:150:    expect(() => lastSessionOf({ ...none, observations, entries: [action('2027-02-17', { authoredTime: '2027-02-17T21:40:00Z' })] })).toThrow(/authored/);
tools/bench/partial.ts:45:  readonly observations: readonly ObservationRow[];
tools/bench/partial.ts:90:  const reviewDate = rows.observations.map((o) => o.tradingDate).reduce((latest, date) => (date > latest ? date : latest), '');
tools/bench/partial.ts:121:  const marked = new Set(rows.observations.filter((o) => o.tradingDate === last.reviewDate).map((o) => o.instrumentKey));
tools/bench/partial.ts:148:    sessions: new Set(rows.observations.map((o) => o.tradingDate)).size,
tools/bench/partial.ts:149:    marks: sum(rows.observations, (o) => o.marks),
tools/bench/partial.ts:150:    markCorrections: sum(rows.observations, (o) => o.corrections),
tools/capacity/profile.ts:54:  // overhead (usage delta / JSON delta of the whole observation records, the provider Marks included).
tools/capacity/measure-page.ts:152:  const observationsBefore = await storeRecords(workspace, 'observations');
tools/capacity/measure-page.ts:183:  const observationsAfterMarks = await storeRecords(workspace, 'observations');
tools/capacity/measure-page.ts:199:  const observationsAfter = await storeRecords(workspace, 'observations');
tools/capacity/measure-page.ts:231:  const observationsEnd = await storeRecords(workspace, 'observations');
tools/capacity/measure-page.ts:234:  const markRecordBytes = jsonBytes(observationsAfterMarks) - jsonBytes(observationsBefore);
tools/capacity/measure-page.ts:235:  const ackRecordBytes = jsonBytes(observationsAfter) - jsonBytes(observationsAfterMarks);
tools/capacity/measure-page.ts:238:    (usageAfter - usageBefore) / (jsonBytes(observationsEnd) - jsonBytes(observationsBefore) + journalAfter - journalBefore);
tools/capacity/measure-page.ts:905:      const observations: ProviderObservation[] = [];
tools/capacity/measure-page.ts:912:          const n = observations.length + s * 997;
tools/capacity/measure-page.ts:914:          observations.push({
tools/capacity/measure-page.ts:925:      return Promise.resolve({ observations, diagnostics: [] });
tools/capacity/measure-page.ts:939:  const observationsBefore = await storeRecords(workspace, 'observations');
tools/capacity/measure-page.ts:947:  const observationsAfter = (await storeRecords(workspace, 'observations')) as { instrumentKey: string; bars: unknown[]; marks: { source: unknown }[] }[];
tools/capacity/measure-page.ts:949:  const fresh = observationsAfter.filter((r) => BAR_SYMBOLS.includes(r.instrumentKey));
tools/capacity/measure-page.ts:956:  const barOverheadRatio = (usageAfter - usageBefore) / (jsonBytes(observationsAfter) - jsonBytes(observationsBefore));
tools/fixtures/freeze-provider.ts:32:// The stored observation's resolution revision of a key and date, read as the older suites read their dumps.
tools/fixtures/freeze-provider.ts:35:  const records = Object.entries(databases).find(([name]) => name.startsWith('tj-ws-'))![1].stores['observations']!.records as { instrumentKey: string; tradingDate: string; resolutionRevision: number }[];
tools/fixtures/freeze-provider.ts:37:  if (!found) throw new Error(`no observation of ${key} on ${date}`);
```

$ grep -rnE 'coverage' tools --include='*.ts' --include='*.js' --include='*.mjs' --include='*.sh'
```
tools/verify-session-policy.ts:22:const { id, revision, digest, coverage } = nyseSessionPolicy.identity;
tools/verify-session-policy.ts:27:const first = Number(coverage.first.slice(0, 4));
tools/verify-session-policy.ts:28:const last = Number(coverage.last.slice(0, 4));
tools/verify-session-policy.ts:57:      problems.push(`${date}: published year is outside the policy's coverage`);
tools/verify-session-policy.ts:84:console.log(`verify:session-policy OK: ${published.years.length} years (${coverage.first} to ${coverage.last}), ${compared} dates compared, ${id} revision ${revision} digest ${digest}`);
tools/fixtures-freeze.ts:26:// Monday 17:00 (EDT, so 21:00Z), a session date inside the session-policy calendar's coverage, after
```

$ grep -rnE 'staleContext' tools --include='*.ts' --include='*.js' --include='*.mjs' --include='*.sh'
```
(no output)
```

$ grep -rnE 'coveredSubtotal' tools --include='*.ts' --include='*.js' --include='*.mjs' --include='*.sh'
```
(no output)
```

$ grep -rnE 'underlyingMark' tools --include='*.ts' --include='*.js' --include='*.mjs' --include='*.sh'
```
(no output)
```

$ grep -rnE 'markResolution' tools --include='*.ts' --include='*.js' --include='*.mjs' --include='*.sh'
```
tools/verify-fixtures.ts:51:    const resolution = (current['markResolution'] as { kind?: string } | undefined)?.kind === 'Missing' ? [] : [`${row.tradeId}.markResolution`];
```

$ grep -rnE 'provisional' tools --include='*.ts' --include='*.js' --include='*.mjs' --include='*.sh'
```
(no output)
```

$ grep -rnE 'markValued' tools --include='*.ts' --include='*.js' --include='*.mjs' --include='*.sh'
```
(no output)
```

$ grep -rnE 'pricesAt' tools --include='*.ts' --include='*.js' --include='*.mjs' --include='*.sh'
```
(no output)
```

$ grep -rnE '\.current\b' tools --include='*.ts' --include='*.js' --include='*.mjs' --include='*.sh'
```
tools/fixture-views.ts:129:    if (!isNoAnchor(detail.payoff?.current)) out.push(`${detail.tradeId}.payoff.current (${JSON.stringify(detail.payoff?.current) ?? 'missing'})`);
tools/verify-fixtures.ts:42:    const current = row.current;
tools/fixture-views.test.ts:73:      'T-O.payoff.current (missing)',
tools/verify-releases.ts:41:if (schemas.current !== SCHEMA_VERSION) problems.push(`current: reports schema ${schemas.current}, expected ${SCHEMA_VERSION}`);
tools/verify-releases.ts:58:    `d5r2 ${ids.d5r2} schema ${schemas.d5r2}, current ${ids.current} schema ${schemas.current}`,
tools/release-server.ts:107:  const show = () => console.log(`Serving ${harness.current()} at ${harness.url}  (${keys}, q quit)`);
```

$ grep -rnE 'current\[' tools --include='*.ts' --include='*.js' --include='*.mjs' --include='*.sh'
```
tools/verify-fixtures.ts:44:    const bad = CURRENT_FIGURES.filter((name) => !isMarkMissing(current[name])).map((name) => `${row.tradeId}.${name}`);
tools/verify-fixtures.ts:48:    const conditions = (current['conditions'] as { id: string; result: unknown }[] | undefined) ?? [];
tools/verify-fixtures.ts:51:    const resolution = (current['markResolution'] as { kind?: string } | undefined)?.kind === 'Missing' ? [] : [`${row.tradeId}.markResolution`];
```

$ grep -rnE 'summary' tools --include='*.ts' --include='*.js' --include='*.mjs' --include='*.sh'
```
tools/ui-screenshots.ts:62:  { name: '05-new-plan-errors', state: 'New Plan after Confirm Plan with nothing filled (field issues and summary)', reference: 'proto-new-plan-step2' },
tools/bench-run.ts:362:// <contract>, which expired <date>" text, read once the link has opened the card) and open quantity (the card's summary, "Long 20 Nov 20
tools/bench-run.ts:384:    const held = /^(Long|Short) (\d+) /.exec(((await card.locator('.review-card-summary').first().textContent()) ?? '').trim());
tools/bench-run.ts:795:- **Settlement family (T7.29).** The day card's "To do: Settle" lines (and its "N expirations to settle" count) must equal \`asOfReview.settlement\` in \`bench/dataset.json\`, each by its Trade (from the line's link), contract and expiration date (the "Settlement Due for ..." text of the card the link opens) and open quantity (the card's summary); the lines follow the walk's attention order, so they are matched to the dataset's order by Trade: ${settlementComparisons.map((c) => `${c.when} ${c.items} items equal`).join('; ') || 'not compared (the dataset records no settlement family)'}. The Open list's rows, option figures and dated lines included, are the \`bench/expected-open-rows.json\` comparison in the first section; the profile holds ${String((dataset['counts'] as Record<string, number>)['optionTrades'] ?? 0)} option Trades of ${String((dataset['counts'] as Record<string, number>)['trades'])} and ${String((dataset['counts'] as Record<string, number>)['openOptionTrades'] ?? 0)} Open ones.
```

$ grep -rnE 'expiration' tools --include='*.ts' --include='*.js' --include='*.mjs' --include='*.sh'
```
tools/fixture-views.ts:105:    if (record['kind'] === 'Option' && ('strike' in record || 'right' in record || 'expiration' in record)) out.bad.push(`${path} (option Instrument)`);
tools/condition-rules.test.ts:45:  it('keeps the expiration comparison hit beside the condition hit in src/ui', () => {
tools/condition-rules.test.ts:46:    const found = hits('src/ui/X.tsx', ['const a = plan.stops[0];', 'const b = today < t.expiration;'].join('\n'));
tools/condition-rules.test.ts:48:    expect(found[1]?.message).toMatch(/^expiration-comparison:/);
tools/fixtures-freeze.ts:30:// Schema 6 is frozen at the expiration Friday 17:00 (EST, so 22:00Z), an hour after the 16:00 close.
tools/fixtures-freeze.ts:402:const optionContract = (symbol: string, right: 'Call' | 'Put', strike: string, expiration = '2026-11-20') =>
tools/fixtures-freeze.ts:403:  ({ kind: 'Option', symbol, root: symbol, expiration, right, strike, multiplier: 100 }) as const;
tools/wording-rules.test.ts:122:    expect(lines(scanSource('src/ui/B11.tsx', "const label = 'no option expiration';"))).toEqual([1]);
tools/wording-rules.test.ts:127:    expect(lines(scanSource('src/ui/B13.tsx', "const a = 1;\nconst b = ' is dated after the contract’s expiration';"))).toEqual([2]);
tools/wording-rules.test.ts:144:    expect(lines(scanSource('src/ui/B14.tsx', "const b = ' is dated after the contract’s expiration or before an Execution on it';"))).toEqual([1]);
tools/bench-run.ts:23:// before and after the runs, the as-of Review's settlement family (each item's Trade, contract, open quantity and expiration
tools/bench-run.ts:35:import { cardIdentity, closedIdentity, dueCountsOf, expectedSettlementIdentity, expirationsToSettleOf, firstDifference, settlementExpectations, settlementIdentity, tradeIdOfHref, walkedTradesOwingNothing, type ExpectedClosedRow } from './bench/compare.ts';
tools/bench-run.ts:360:// The day card counts the expirations to settle ("4 expirations to settle") and has a line for each, "To do: Settle", linking to the
tools/bench-run.ts:361:// Trade's card (D9.5). The comparison is the items' Trade (from the link), contract and expiration date (the card's "Settlement Due for
tools/bench-run.ts:363:// $115 Call"), with `asOfReview.settlement` in bench/dataset.json. The lines follow the walk's attention order, not the dataset's (expiration
tools/bench-run.ts:376:  const toSettle = expirationsToSettleOf((await day.locator('.day-top p').filter({ hasText: / to go$/ }).allTextContents())[0] ?? '');
tools/bench-run.ts:394:  const difference = (toSettle === expectedItems.length ? undefined : `the day card counts ${toSettle} expirations to settle, ${expectedItems.length} expected`) ?? firstDifference(expectedIdentities, identities);
tools/bench-run.ts:795:- **Settlement family (T7.29).** The day card's "To do: Settle" lines (and its "N expirations to settle" count) must equal \`asOfReview.settlement\` in \`bench/dataset.json\`, each by its Trade (from the line's link), contract and expiration date (the "Settlement Due for ..." text of the card the link opens) and open quantity (the card's summary); the lines follow the walk's attention order, so they are matched to the dataset's order by Trade: ${settlementComparisons.map((c) => `${c.when} ${c.items} items equal`).join('; ') || 'not compared (the dataset records no settlement family)'}. The Open list's rows, option figures and dated lines included, are the \`bench/expected-open-rows.json\` comparison in the first section; the profile holds ${String((dataset['counts'] as Record<string, number>)['optionTrades'] ?? 0)} option Trades of ${String((dataset['counts'] as Record<string, number>)['trades'])} and ${String((dataset['counts'] as Record<string, number>)['openOptionTrades'] ?? 0)} Open ones.
tools/bench/compare.ts:59:  readonly expiration: string;
tools/bench/compare.ts:76:// One identity per settlement item: its Trade, contract, direction and open count, and the expiration date its blocker names.
tools/bench/compare.ts:79:  settlementIdentity(item.tradeId, contractLabel(item.contract), signedContractsText(item.quantity), reviewShortDate(item.expiration));
tools/bench/compare.ts:89:// The due reflections the day card's counts line states, by kind: "200 Trades · 10 Marks, 4 expirations to settle, 99 Close Reviews and
tools/bench/compare.ts:101:// The expirations to settle the same counts line states ("4 expirations to settle"); 0 when the line leaves them out or the card has none.
tools/bench/compare.ts:102:export function expirationsToSettleOf(line: string): number {
tools/bench/compare.ts:103:  const found = /(\d+) expirations? to settle/.exec(line);
tools/bench/compare.test.ts:7:import { closeDate, closedIdentity, contractLabel, dueCountsOf, expirationsToSettleOf, expectedSettlementIdentity, firstDifference, reviewShortDate, settlementExpectations, signedContractsText, tradeIdOfHref, walkedTradesOwingNothing } from './compare.ts';
tools/bench/compare.test.ts:165:  it('should word a contract key, a signed quantity and an expiration date as the Review does', () => {
tools/bench/compare.test.ts:174:    expect(expectedSettlementIdentity({ tradeId: 't1', contract: 'AAPL261120C00105000', expiration: '2026-11-20', quantity: '20' })).toBe('t1 AAPL Nov 20 $105 Call Long 20 contracts expired Fri Nov 20');
tools/bench/compare.test.ts:180:    const call = { kind: 'Option', symbol: 'NVDA', root: 'NVDA', expiration: '2026-11-20', strike: '107', right: 'Call', multiplier: 100 } as const;
tools/bench/compare.test.ts:181:    const put = { kind: 'Option', symbol: 'QAB', root: 'QAB', expiration: '2027-01-04', strike: '92.5', right: 'Put', multiplier: 100 } as const;
tools/bench/compare.test.ts:194:    const items = [{ tradeId: 't1', contract: 'AAPL261120C00105000', expiration: '2026-11-20', quantity: '20' }];
tools/bench/compare.test.ts:222:    expect(dueCountsOf('200 Trades · 10 Marks, 4 expirations to settle, 99 Close Reviews and 388 reflections to go')).toEqual({ closeReviews: 99, reflections: 388 });
tools/bench/compare.test.ts:229:describe('expirations to settle on the day card (T11.36-F2-B1)', () => {
tools/bench/compare.test.ts:231:    expect(expirationsToSettleOf('200 Trades · 10 Marks, 4 expirations to settle, 99 Close Reviews and 388 reflections to go')).toBe(4);
tools/bench/compare.test.ts:232:    expect(expirationsToSettleOf('3 Trades · 1 expiration to settle to go')).toBe(1);
tools/bench/compare.test.ts:233:    expect(expirationsToSettleOf('3 Trades · 5 Marks, 2 Actions to go')).toBe(0);
tools/bench/compare.test.ts:234:    expect(expirationsToSettleOf('3 Trades')).toBe(0);
tools/bench/compare.test.ts:235:    expect(expirationsToSettleOf('')).toBe(0);
tools/bench/views-port.ts:7:// The rows are written once and read in every year: the row function says an option expiration's year only when it is not
tools/bench/restore-checks.ts:69:    readonly expirations: number;
tools/bench/restore-checks.ts:97:      c.expirations * m.bytesPerExpiration +
tools/bench/restore-checks.test.ts:53:      counts: { trades: 100, optionTrades: 30, expirations: 10, institutions: 1, accounts: 2, strategies: 1, positionChanges: 40, executions: 197, marks: 50, actions: 60, bars: 40 },
tools/bench/views-port.test.ts:16:// A row function that says what year the clock reads, as the app's own row function does for an option expiration.
tools/capacity/profile.ts:99:  // overhead; an Expiration's is the settlement fact's JSON scaled by the entry-and-expiration sub-phase's.
tools/capacity/profile.ts:107:  readonly expirations: number;
tools/capacity/profile.ts:135:  expirations: 3_000,
tools/capacity/profile.ts:173:    MEASURED.expirations * m.bytesPerExpiration +
tools/capacity/measure-page.ts:751:      expiration: OPTION_EXPIRATION_DATES[n % OPTION_EXPIRATION_DATES.length]!,
tools/capacity/measure-page.ts:817:  let expirations = 0;
tools/capacity/measure-page.ts:818:  const expirationFactBytes: unknown[] = [];
tools/capacity/measure-page.ts:857:    const expirationDate = (p.instrument as { expiration: string }).expiration;
tools/capacity/measure-page.ts:859:      [{ kind: 'Expiration' as const, tradeId: p.tradeId, instrument: p.instrument, quantity: String(remaining), economicTime: `${expirationDate}T20:00:00Z` }],
tools/capacity/measure-page.ts:863:    expirations++;
tools/capacity/measure-page.ts:868:  expirationFactBytes.push(...trades.flatMap((t) => t.facts.filter((f) => f.kind === 'Expiration')));
tools/capacity/measure-page.ts:869:  if (expirationFactBytes.length !== expirations) throw new Error(`${expirationFactBytes.length} Expiration facts for ${expirations} Expirations`);
tools/capacity/measure-page.ts:870:  const expirationJson = (await storeJsonBytes(workspace, 'trades')).bytes - tradesBefore + (await closeStoresJsonBytes(workspace)) - storesBefore;
tools/capacity/measure-page.ts:871:  const optionExpirationOverheadRatio = (usageAfter - usageBefore) / expirationJson;
tools/capacity/measure-page.ts:873:  const jsonBytesPerExpiration = jsonBytes(expirationFactBytes) / expirations;
tools/capacity/measure-page.ts:882:    expirations,
tools/fixtures/freeze-seed6.ts:3:// sales with and without a Plan Departure Reason, a part sale, an in-the-money expiration with its reason, and a Close Review owed
tools/fixtures/freeze-seed6.ts:17:const EXPIRATION_REASON = 'prompt.position-change-reflection.expiration-reason';
tools/fixtures/freeze-seed6.ts:168:  const put = { kind: 'Option', symbol: 'DEF', root: 'DEF', expiration: '2026-11-20', right: 'Put', strike: '30', multiplier: 100 } as const;
```

Context checked: `tools/fixtures-freeze.ts:190,343,454` and `tools/fixtures/freeze-seed6.ts:117` bind `trade`/`planned` = `confirmed.postCommit.trade` (the stored record). `tools/capacity/measure-page.ts:300,544,1020` bind `detail` = `getTradeDetail` (the view).

## 5. Integration tests and tests/support: reads of removed fields (today's lines)

### plan.legs
$ grep -rnE '\.plan\.legs' tests/integration tests/support
```
tests/integration/d8p/support.ts:33:    plan: { ...base.plan, legs: [{ ...base.plan.legs[0]!, instrument: XYZ_DEC_CALL }], stops: [optionPrice('1.00')], targets: [underlyingPrice('60.00')] },
tests/integration/d7s/support.ts:65:      legs: [{ ...base.plan.legs[0]!, instrument: MNO_DEC_PUT }],
tests/integration/d7s/support.ts:80:      legs: [{ ...base.plan.legs[0]!, instrument: XYZ_DEC_CALL }],
tests/integration/d7/rejections.test.ts:44:    const leg = longCall.plan.legs[0]!;
tests/integration/d7/rejections.test.ts:75:    const leg = longCall.plan.legs[0]!;
tests/integration/d7/query-count.test.ts:28:  const confirmed = await app.TradeWorkflows.confirmPlan({ ...base, plan: { ...base.plan, legs: [{ ...base.plan.legs[0]!, instrument: { ...XYZ_CALL, expiration } }] } });
tests/integration/d7/entry-window.test.ts:49:  const confirmed = await app.TradeWorkflows.confirmPlan({ ...command, plan: { ...command.plan, legs: [{ ...command.plan.legs[0]!, quantity: '3' }] } });
tests/integration/d7/entry-window.test.ts:98:    expect(detail.legFulfillment).toEqual([{ plannedLegId: detail.plan.legs[0]!.factId, fulfillment: 'FilledWithDeviation' }]);
tests/integration/d7/support.ts:213:  const confirmed = await app.TradeWorkflows.confirmPlan({ ...put, plan: { ...put.plan, legs: [{ ...put.plan.legs[0]!, instrument: ABC_DEC_PUT }] } });
tests/integration/d1/confirm-plan.test.ts:29:      legs: postCommit.trade.plan.legs,
tests/integration/d7/lifecycle.test.ts:32:    expect(confirmed.postCommit.trade.plan.legs).toEqual(planned.plan.legs);
tests/integration/d7/lifecycle.test.ts:111:    expect(detail.plan.legs[0]!.instrument).toEqual(XYZ_CALL);
tests/integration/d1/confirm-plan-rejected.test.ts:9:    const leg = base.plan.legs[0]!;
tests/integration/d6/shortfall.test.ts:56:    const leg = detail.plan.legs[0]!;
tests/integration/d6/shortfall.test.ts:119:    expect(detail.legFulfillment).toEqual([{ plannedLegId: detail.plan.legs[0]!.factId, fulfillment: 'FilledWithDeviation' }]);
tests/integration/d4/query-count.test.ts:90:  const leg = detail.view.plan.legs[0]!;
tests/integration/d4/support.ts:131:  const leg = { ...command.plan.legs[0]!, quantity: shares, intendedEntry: entry };
tests/integration/d5/query-count.test.ts:44:  const leg = detail.view.plan.legs[0]!;
tests/integration/d5/query-count.test.ts:94:    const leg = detail.view.plan.legs[0]!;
tests/integration/d2/scale-in.test.ts:39:    expect(view.legFulfillment).toEqual([{ plannedLegId: view.plan.legs[0]!.factId, fulfillment: 'FilledWithDeviation' }]);
tests/integration/d2/scale-in.test.ts:45:            fingerprint: { tradeId, plannedLegId: view.plan.legs[0]!.factId, positionChangeId: pc3 },
tests/integration/d2/query-count.test.ts:19:      plan: { ...command.plan, underlying, legs: [{ ...command.plan.legs[0]!, instrument: { kind: 'Stock', symbol: underlying } }] },
tests/integration/d2/query-count.test.ts:32:  const leg = detail.view.plan.legs[0]!;
tests/integration/d5r/query-count.test.ts:47:  const leg = detail.view.plan.legs[0]!;
tests/integration/d5r/query-count.test.ts:96:    const leg = detail.view.plan.legs[0]!;
tests/integration/d2/support.ts:76:  const leg = { ...command.plan.legs[0]!, quantity };
tests/integration/d2/support.ts:121:  return { factRevision: detail.view.factRevision, leg: detail.view.plan.legs[0]! };
tests/integration/d95/day.test.ts:45:    const confirmed = await first.TradeWorkflows.confirmPlan({ ...base, plan: { ...base.plan, legs: [{ ...base.plan.legs[0]!, instrument: call, quantity: '1' }] } });
tests/integration/d95/expiration-reason.test.ts:30:  const confirmed = await app.TradeWorkflows.confirmPlan({ ...base, plan: { ...base.plan, legs: [{ ...base.plan.legs[0]!, instrument, quantity: '1' }] } });
tests/integration/d95/replay-actions.test.ts:146:    const confirmed = await app.TradeWorkflows.confirmPlan({ ...call, plan: { ...call.plan, legs: [{ ...call.plan.legs[0]!, instrument: { ...XYZ_CALL, expiration: FRIDAY }, quantity: '1' }] } });
tests/integration/d95/support.ts:84:  const confirmed = await app.TradeWorkflows.confirmPlan({ ...call, plan: { ...call.plan, legs: [{ ...call.plan.legs[0]!, instrument: EXPIRED_CALL, quantity: '1' }] } });
tests/integration/d95/settle-later.test.ts:31:  const confirmed = await app.TradeWorkflows.confirmPlan({ ...call, plan: { ...call.plan, legs: [{ ...call.plan.legs[0]!, instrument: EXPIRED_CALL, quantity: '1' }] } });
tests/support/closed-trade-review-fixture.ts:106:      intent: { kind: 'ServesPlannedLeg', plannedLegId: trade.plan.legs[0]!.factId },
tests/support/open-detail-fixtures.ts:73:      legs: record.plan.legs,
tests/support/option-detail-fixtures.ts:101:  const leg = record.plan.legs[0]!;
tests/support/option-detail-fixtures.ts:102:  return { ...planned, summary: optionSummary(contractOf(which), leg.side, magnitude(sum(record.plan.legs.map((l) => decimal(l.quantity))))), journal: [] };
tests/support/option-detail-fixtures.ts:182:  const leg = record.plan.legs[0]!;
tests/support/replay-series-stack.ts:48:  const legId = confirmed.postCommit.trade.plan.legs[0]!.factId;
tests/support/review-fixture.ts:115:      intent: { kind: 'ServesPlannedLeg', plannedLegId: trade.plan.legs[0]!.factId },
```

### planColumn
$ grep -rnE 'planColumn' tests/integration tests/support
```
tests/integration/d9/review.test.ts:30:  return { instruments: view.instruments, sessions, planColumn: view.planColumn };
tests/integration/d9/review.test.ts:44:    expect(before.replay.planColumn).toEqual(through.planColumn);
tests/integration/d9ar/query-count.test.ts:37:    expect(replay.result.view.planColumn?.terms).toBeDefined();
tests/integration/d9ar/query-count.test.ts:38:    expect(replay.result.view.planColumn?.odds).toBeDefined();
tests/integration/d9ar/query-count.test.ts:53:    expect(card.result.trade.replay?.planColumn?.terms).toBeDefined();
tests/integration/d9ar/odds.test.ts:61:      const o = view.planColumn?.odds;
tests/integration/d9ar/final.test.ts:14:  const o = view.planColumn?.odds;
tests/integration/d9ar/final.test.ts:35:    expect(view.planColumn).toEqual((await readyReplay(open.app, open.tradeId)).planColumn);
tests/integration/d9ar/final.test.ts:36:    expect(view.planColumn?.odds?.percent).toBeDefined();
tests/integration/d9ar/final.test.ts:58:    expect(due.planColumn?.odds?.percent).toBeDefined();
tests/integration/d9ar/final.test.ts:59:    expect(expired.planColumn?.odds?.percent).toBeDefined();
tests/integration/d9ar/final.test.ts:61:    expect(expired.planColumn).toEqual(due.planColumn);
tests/integration/d9ar/final.test.ts:62:    expect(expired.planColumn?.terms?.legs).toHaveLength(1);
tests/integration/d9ar/plan-comparison.test.ts:27:    const legs = (view: typeof first.bren) => view.planColumn?.terms?.legs.map((l) => ({ instrument: l.instrument, side: l.side, quantity: frac(l.quantity), entry: price(l.entryPrice) }));
tests/integration/d9ar/plan-comparison.test.ts:28:    const conditions = (view: typeof first.bren) => view.planColumn?.terms?.conditions.map((c) => ({ role: c.role, priceOf: c.priceOf, price: price(c.price), pnlIfHit: frac(c.pnlIfHit) }));
tests/support/replay-view-fields.ts:37:export function planColumnWithTerms(instrument: Instrument, entry: number, stop: number, target: number, quantity = 1): ReplayPlanColumn {
```

### terms.legs
$ grep -rnE 'terms\??\.legs' tests/integration tests/support
```
tests/integration/d9ar/final.test.ts:62:    expect(expired.planColumn?.terms?.legs).toHaveLength(1);
tests/integration/d9ar/plan-comparison.test.ts:27:    const legs = (view: typeof first.bren) => view.planColumn?.terms?.legs.map((l) => ({ instrument: l.instrument, side: l.side, quantity: frac(l.quantity), entry: price(l.entryPrice) }));
```

### optionSide
$ grep -rnE 'optionSide' tests/integration tests/support
```
(no output)
```

### reflection .legs / other .legs
$ grep -rnE '[a-zA-Z_)\]]\??\.legs\b' tests/integration tests/support
```
tests/integration/d8p/support.ts:33:    plan: { ...base.plan, legs: [{ ...base.plan.legs[0]!, instrument: XYZ_DEC_CALL }], stops: [optionPrice('1.00')], targets: [underlyingPrice('60.00')] },
tests/integration/d7s/support.ts:65:      legs: [{ ...base.plan.legs[0]!, instrument: MNO_DEC_PUT }],
tests/integration/d7s/support.ts:80:      legs: [{ ...base.plan.legs[0]!, instrument: XYZ_DEC_CALL }],
tests/integration/d9ar/plan-comparison.test.ts:27:    const legs = (view: typeof first.bren) => view.planColumn?.terms?.legs.map((l) => ({ instrument: l.instrument, side: l.side, quantity: frac(l.quantity), entry: price(l.entryPrice) }));
tests/integration/d9ar/final.test.ts:62:    expect(expired.planColumn?.terms?.legs).toHaveLength(1);
tests/integration/d7/rejections.test.ts:44:    const leg = longCall.plan.legs[0]!;
tests/integration/d7/rejections.test.ts:75:    const leg = longCall.plan.legs[0]!;
tests/integration/d7/query-count.test.ts:28:  const confirmed = await app.TradeWorkflows.confirmPlan({ ...base, plan: { ...base.plan, legs: [{ ...base.plan.legs[0]!, instrument: { ...XYZ_CALL, expiration } }] } });
tests/integration/d7/entry-window.test.ts:49:  const confirmed = await app.TradeWorkflows.confirmPlan({ ...command, plan: { ...command.plan, legs: [{ ...command.plan.legs[0]!, quantity: '3' }] } });
tests/integration/d7/entry-window.test.ts:98:    expect(detail.legFulfillment).toEqual([{ plannedLegId: detail.plan.legs[0]!.factId, fulfillment: 'FilledWithDeviation' }]);
tests/integration/d7/support.ts:213:  const confirmed = await app.TradeWorkflows.confirmPlan({ ...put, plan: { ...put.plan, legs: [{ ...put.plan.legs[0]!, instrument: ABC_DEC_PUT }] } });
tests/integration/d7/lifecycle.test.ts:32:    expect(confirmed.postCommit.trade.plan.legs).toEqual(planned.plan.legs);
tests/integration/d7/lifecycle.test.ts:111:    expect(detail.plan.legs[0]!.instrument).toEqual(XYZ_CALL);
tests/integration/d1/confirm-plan.test.ts:29:      legs: postCommit.trade.plan.legs,
tests/integration/d1/confirm-plan-rejected.test.ts:9:    const leg = base.plan.legs[0]!;
tests/integration/d6/shortfall.test.ts:56:    const leg = detail.plan.legs[0]!;
tests/integration/d6/shortfall.test.ts:119:    expect(detail.legFulfillment).toEqual([{ plannedLegId: detail.plan.legs[0]!.factId, fulfillment: 'FilledWithDeviation' }]);
tests/integration/d4/query-count.test.ts:90:  const leg = detail.view.plan.legs[0]!;
tests/integration/d4/support.ts:131:  const leg = { ...command.plan.legs[0]!, quantity: shares, intendedEntry: entry };
tests/integration/d5/query-count.test.ts:44:  const leg = detail.view.plan.legs[0]!;
tests/integration/d5/query-count.test.ts:94:    const leg = detail.view.plan.legs[0]!;
tests/integration/d2/scale-in.test.ts:39:    expect(view.legFulfillment).toEqual([{ plannedLegId: view.plan.legs[0]!.factId, fulfillment: 'FilledWithDeviation' }]);
tests/integration/d2/scale-in.test.ts:45:            fingerprint: { tradeId, plannedLegId: view.plan.legs[0]!.factId, positionChangeId: pc3 },
tests/integration/d2/query-count.test.ts:19:      plan: { ...command.plan, underlying, legs: [{ ...command.plan.legs[0]!, instrument: { kind: 'Stock', symbol: underlying } }] },
tests/integration/d2/query-count.test.ts:32:  const leg = detail.view.plan.legs[0]!;
tests/integration/d2/support.ts:76:  const leg = { ...command.plan.legs[0]!, quantity };
tests/integration/d2/support.ts:121:  return { factRevision: detail.view.factRevision, leg: detail.view.plan.legs[0]! };
tests/integration/d5r/query-count.test.ts:47:  const leg = detail.view.plan.legs[0]!;
tests/integration/d5r/query-count.test.ts:96:    const leg = detail.view.plan.legs[0]!;
tests/integration/d95/expiration-reason.test.ts:30:  const confirmed = await app.TradeWorkflows.confirmPlan({ ...base, plan: { ...base.plan, legs: [{ ...base.plan.legs[0]!, instrument, quantity: '1' }] } });
tests/integration/d95/day.test.ts:45:    const confirmed = await first.TradeWorkflows.confirmPlan({ ...base, plan: { ...base.plan, legs: [{ ...base.plan.legs[0]!, instrument: call, quantity: '1' }] } });
tests/integration/d95/replay-actions.test.ts:146:    const confirmed = await app.TradeWorkflows.confirmPlan({ ...call, plan: { ...call.plan, legs: [{ ...call.plan.legs[0]!, instrument: { ...XYZ_CALL, expiration: FRIDAY }, quantity: '1' }] } });
tests/integration/d95/support.ts:84:  const confirmed = await app.TradeWorkflows.confirmPlan({ ...call, plan: { ...call.plan, legs: [{ ...call.plan.legs[0]!, instrument: EXPIRED_CALL, quantity: '1' }] } });
tests/integration/d95/settle-later.test.ts:31:  const confirmed = await app.TradeWorkflows.confirmPlan({ ...call, plan: { ...call.plan, legs: [{ ...call.plan.legs[0]!, instrument: EXPIRED_CALL, quantity: '1' }] } });
tests/support/open-detail-fixtures.ts:73:      legs: record.plan.legs,
tests/support/closed-trade-review-fixture.ts:106:      intent: { kind: 'ServesPlannedLeg', plannedLegId: trade.plan.legs[0]!.factId },
tests/support/option-detail-fixtures.ts:85:      legs: plan.legs,
tests/support/option-detail-fixtures.ts:101:  const leg = record.plan.legs[0]!;
tests/support/option-detail-fixtures.ts:102:  return { ...planned, summary: optionSummary(contractOf(which), leg.side, magnitude(sum(record.plan.legs.map((l) => decimal(l.quantity))))), journal: [] };
tests/support/option-detail-fixtures.ts:182:  const leg = record.plan.legs[0]!;
tests/support/replay-series-app.ts:36:  const leg = plan.legs[0]!;
tests/support/replay-series-stack.ts:27:  const leg = plan.legs[0]!;
tests/support/replay-series-stack.ts:48:  const legId = confirmed.postCommit.trade.plan.legs[0]!.factId;
tests/support/review-fixture.ts:115:      intent: { kind: 'ServesPlannedLeg', plannedLegId: trade.plan.legs[0]!.factId },
```

### .expiration (Review cards)
$ grep -rnE '\.expiration\b' tests/integration tests/support
```
tests/integration/d7/query-count.test.ts:61:    expect(new Set(twoTrades.items.map((i) => i.expiration)).size).toBe(1);
tests/integration/d7/query-count.test.ts:63:    expect(new Set(twoDates.items.map((i) => i.expiration)).size).toBe(2);
tests/integration/d7/settlement-due.test.ts:36:    expect(thursdayDetail.current.evaluation.settlement.map((s) => [s.status, s.expiration])).toEqual([['NotYetDue', '2026-11-20']]);
tests/integration/d7/review.test.ts:100:    expect(item3.code === 'SettlementDue' && item3.expiration).toBe(FRIDAY_DATE);
tests/integration/d7/support.ts:42:const EXPIRATION_REASON_PROMPT = 'prompt.position-change-reflection.expiration-reason';
tests/integration/d95/expiration-reason.test.ts:10:const REASON = 'prompt.position-change-reflection.expiration-reason';
tests/integration/d95/now-box.test.ts:29:    expect(card.result.trade.expiration?.date).toBe(BREN_CALL.expiration);
tests/support/option-detail-fixtures.ts:154:    ...(evaluation.settlement.every((item) => item.status !== 'Due') && { contractExpiration: { status: 'Expires' as const, date: contract.expiration } }),
tests/support/option-detail-fixtures.ts:205:      derived.terminalDisposition.value.some(({ mechanism }) => mechanism === 'Expiration') && { contractExpiration: { status: 'Expired' as const, date: contract.expiration } }),
tests/support/review-fixture.ts:66:    form: { ...reflection.form, answers: { ...reflection.form.answers, 'prompt.position-change-reflection.expiration-reason': { kind: 'Text', text: 'Expired out of the money.' } } },
```

### contractExpiration
$ grep -rnE 'contractExpiration' tests/integration tests/support
```
tests/integration/d8p/detail.test.ts:18:    expect('positions' in detail && detail.contractExpiration).toEqual({ status: 'Expires', date: '2026-12-18', days: 66 });
tests/integration/d8p/detail.test.ts:29:    expect(detail.contractExpiration).toEqual({ status: 'Expires', date: '2026-12-18', days: 0 });
tests/integration/d8p/detail.test.ts:43:    expect(detail.contractExpiration).toEqual({ status: 'Expired', date: '2026-11-20' });
tests/integration/d8p/detail.test.ts:54:    expect(confirmed.postCommit.contractExpiration).toEqual({ status: 'Expires', date: '2026-12-18', days: 66 });
tests/integration/d8p/detail.test.ts:55:    expect('contractExpiration' in detail && detail.contractExpiration).toEqual(confirmed.postCommit.contractExpiration);
tests/integration/d8p/detail.test.ts:71:    expect(detail.contractExpiration).toEqual({ status: 'Expires', date: '2026-12-18', days: 66 });
tests/integration/d8p/detail.test.ts:84:    expect(confirmed.postCommit.contractExpiration).toEqual({ status: 'Expires', date: '2026-12-18', days: 67 });
tests/integration/d8p/detail.test.ts:85:    expect('contractExpiration' in detail && detail.contractExpiration).toEqual(confirmed.postCommit.contractExpiration);
tests/integration/d7sp/trade-detail-finished.test.ts:21:    expect('contractExpiration' in detail).toBe(false);
tests/integration/d7sp/trade-detail-finished.test.ts:31:    expect('positions' in detail && detail.contractExpiration).toEqual({ status: 'Expires', date: '2026-11-20', days: 1 });
tests/integration/d7sp/trade-detail-finished.test.ts:41:    expect('contractExpiration' in detail && detail.contractExpiration).toEqual({ status: 'Expires', date: '2026-11-20', days: 1 });
tests/integration/d7sp/trade-detail-finished.test.ts:53:    expect('contractExpiration' in detail).toBe(false);
tests/integration/d7sp/trade-detail-finished.test.ts:67:    expect(detail.contractExpiration).toEqual({ status: 'Expired', date: '2026-11-20' });
tests/integration/d7sp/trade-detail-finished.test.ts:80:    expect('contractExpiration' in detail).toBe(false);
tests/support/option-detail-fixtures.ts:154:    ...(evaluation.settlement.every((item) => item.status !== 'Due') && { contractExpiration: { status: 'Expires' as const, date: contract.expiration } }),
tests/support/option-detail-fixtures.ts:205:      derived.terminalDisposition.value.some(({ mechanism }) => mechanism === 'Expiration') && { contractExpiration: { status: 'Expired' as const, date: contract.expiration } }),
```

### .observation
$ grep -rnE '\.observation\b' tests/integration tests/support
```
tests/integration/d7/missing-mark.test.ts:83:    expect(view.datedLine!.evaluation.observation.mark).toEqual(expect.objectContaining({ price: '2.2' }));
tests/integration/d7/missing-mark.test.ts:91:    expect(item?.evaluation.observation.mark).toEqual(expect.objectContaining({ price: '2.2' }));
tests/integration/d4/expected-mark.test.ts:63:  expect(evaluation.observation.mark).toBeNull();
tests/integration/d7sp/review-valuation.test.ts:38:    expect(line.observation).toEqual(expect.objectContaining({ tradingDate: MONDAY_DATE, mark: expect.objectContaining({ price: '2.2' }) as unknown }));
tests/support/open-detail-fixtures.ts:131:      coverage: [{ instrument: evaluation.observation.instrument, coverage: evaluation.coverage }],
tests/support/option-detail-fixtures.ts:167:      coverage: [{ instrument: evaluation.observation.instrument, coverage: evaluation.coverage }],
tests/support/option-detail-fixtures.ts:206:    current: { coverage: [{ instrument: evaluation.observation.instrument, coverage: evaluation.coverage }], evaluation },
```

### staleContext
$ grep -rnE 'staleContext' tests/integration tests/support
```
tests/integration/d7sp/review-valuation.test.ts:35:    expect(card.evaluation?.staleContext).toEqual(expect.objectContaining({ tradingDate: MONDAY_DATE, price: '2.2' }));
tests/integration/d4/expected-mark.test.ts:64:  const figuresOnly = JSON.stringify({ item: { ...item, markResolution: undefined }, evaluation: { ...evaluation, staleContext: undefined } }, (_k, v: unknown) =>
```

### .coverage
$ grep -rnE '\.coverage\b' tests/integration tests/support
```
tests/integration/d4/policy-revision.test.ts:13:const COVERAGE = nyseSessionPolicy.identity.coverage;
tests/support/open-detail-fixtures.ts:131:      coverage: [{ instrument: evaluation.observation.instrument, coverage: evaluation.coverage }],
tests/support/open-detail-fixtures.ts:144:  return { ...openDetailOf(positionChanges, options), current: { coverage: [{ instrument, coverage: evaluation.coverage }], evaluation } };
tests/support/option-detail-fixtures.ts:167:      coverage: [{ instrument: evaluation.observation.instrument, coverage: evaluation.coverage }],
tests/support/option-detail-fixtures.ts:206:    current: { coverage: [{ instrument: evaluation.observation.instrument, coverage: evaluation.coverage }], evaluation },
tests/support/closed-detail-fixtures.ts:26:    current: { coverage: [{ instrument, coverage: evaluation.coverage }], evaluation },
```

### coveredSubtotal
$ grep -rnE 'coveredSubtotal' tests/integration tests/support
```
(no output)
```

### underlyingMark
$ grep -rnE 'underlyingMark' tests/integration tests/support
```
tests/integration/d7/marks.test.ts:28:    expect(one.underlyingMark).toEqual(expect.objectContaining({ revisionId: stock.revision.revisionId, price: '0' }));
tests/integration/d7/missing-mark.test.ts:36:      expect(current.underlyingMark).toBeUndefined();
tests/support/option-detail-fixtures.ts:110:  readonly underlyingMark?: string;
tests/support/option-detail-fixtures.ts:128:    underlyingFrame: frameOf({ kind: 'Stock', symbol: record.plan.underlying }, frames, frames.underlyingMark),
tests/support/option-detail-fixtures.ts:164:      ...(frames.underlyingMark !== undefined && {
tests/support/option-detail-fixtures.ts:165:        underlyingMark: { source: 'Manual' as const, revisionId: `mark-${record.plan.underlying}`, revisionNumber: 1, price: frames.underlyingMark, savedAt: frames.closeInstant },
```

### markValued
$ grep -rnE 'markValued' tests/integration tests/support
```
tests/integration/d11/provisional.test.ts:108:    expect(stock.current.provisional).toEqual({ pricesAt: STOCK_PRICED_AT, markValued: [], prices: [{ instrumentKey: 'XYZ', price: '47', observedAt: STOCK_PRICED_AT }] });
```

### pricesAt
$ grep -rnE 'pricesAt' tests/integration tests/support
```
tests/integration/d11/provisional.test.ts:108:    expect(stock.current.provisional).toEqual({ pricesAt: STOCK_PRICED_AT, markValued: [], prices: [{ instrumentKey: 'XYZ', price: '47', observedAt: STOCK_PRICED_AT }] });
tests/integration/d11/provisional.test.ts:111:    expect(call.current.provisional?.pricesAt).toBe(STOCK_PRICED_AT);
```

### .provisional
$ grep -rnE '\.provisional\b|provisional:' tests/integration tests/support
```
tests/integration/d11/provisional.test.ts:93:    expect((detailBefore.view as unknown as { current: { provisional?: unknown } }).current.provisional).toBeUndefined();
tests/integration/d11/provisional.test.ts:94:    expect(before.every((i) => i.current.provisional === undefined)).toBe(true);
tests/integration/d11/provisional.test.ts:101:    expect(pressed.provisional).toEqual(expect.arrayContaining([
tests/integration/d11/provisional.test.ts:108:    expect(stock.current.provisional).toEqual({ pricesAt: STOCK_PRICED_AT, markValued: [], prices: [{ instrumentKey: 'XYZ', price: '47', observedAt: STOCK_PRICED_AT }] });
tests/integration/d11/provisional.test.ts:111:    expect(call.current.provisional?.pricesAt).toBe(STOCK_PRICED_AT);
tests/integration/d11/provisional.test.ts:112:    expect(call.current.provisional?.prices.map((p) => [p.instrumentKey, p.price])).toEqual(expect.arrayContaining([[CALL, '2.5'], ['XYZ', '47']]) as unknown);
tests/integration/d11/provisional.test.ts:138:    const detail = (await detailOf(w.app, w.seeded.stock)).view as unknown as { current: { provisional: { meter?: unknown }; evaluation: { conditions: unknown[] } } };
tests/integration/d11/provisional.test.ts:139:    const { meter, ...detailFigures } = detail.current.provisional;
tests/integration/d11/provisional.test.ts:140:    expect(detailFigures).toEqual(stock.current.provisional);
tests/integration/d11/provisional.test.ts:159:    expect(stockOf(await openItems(w.app), w.seeded.stock).current.provisional).toBeDefined();
tests/integration/d11/provisional.test.ts:182:    expect(stockOf(await openItems(w.app), w.seeded.stock).current.provisional).toBeDefined();
tests/integration/d11/provisional.test.ts:188:    expect(after.every((i) => i.current.provisional === undefined)).toBe(true);
tests/integration/d11/provisional.test.ts:206:    expect(stockOf(await openItems(app), stock).current.provisional).toBeDefined();
tests/integration/d11/provisional.test.ts:211:    expect(stockOf(await openItems(app), stock).current.provisional).toBeUndefined();
tests/integration/d11/provisional.test.ts:216:    expect(late.kind === 'Recovered' && late.provisional?.length).toBeFalsy();
tests/integration/d11/provisional.test.ts:217:    expect(stockOf(await openItems(app), stock).current.provisional).toBeUndefined();
```

### .mark (Detail current.mark)
$ grep -rnE 'current\??\.mark\b|view\??\.current\??\.mark' tests/integration tests/support
```
tests/integration/d7/missing-mark.test.ts:35:      expect(current.mark).toEqual(expect.objectContaining({ price: '2.4' }));
tests/integration/d4/expected-mark.test.ts:62:  expect(view.current.mark).toBeUndefined();
```

### evaluate input frame / underlyingFrame
$ grep -rnE 'underlyingFrame|\bframe: \{' tests/integration tests/support
```
tests/support/open-detail-fixtures.ts:105:        frame: { instrument: { kind: 'Stock', symbol: record.plan.underlying }, tradingDate: '2026-10-12', closeInstant: '2026-10-12T20:00:00Z', resolution: { kind: 'Missing' } },
tests/support/open-detail-fixtures.ts:143:  const evaluation = evaluate({ state: derived, frame: { instrument, date } });
tests/support/option-detail-fixtures.ts:128:    underlyingFrame: frameOf({ kind: 'Stock', symbol: record.plan.underlying }, frames, frames.underlyingMark),
tests/support/option-detail-fixtures.ts:181:  const evaluation = evaluate({ state: derived, frame: { instrument: contract, date }, underlyingFrame: { instrument: { kind: 'Stock', symbol: record.plan.underlying }, date } });
tests/support/closed-detail-fixtures.ts:20:  const evaluation = evaluate({ state: derived, frame: { instrument, date: derived.terminalTime.slice(0, 10) } });
```

### Review card .frame
$ grep -rnE '\.frame\b' tests/integration tests/support
```
tests/integration/d11/open-recovery.test.ts:54:    expect(card.trade.frame?.resolution).toMatchObject({ kind: 'Available', mark: { price: '52' } });
tests/integration/d11/open-recovery.test.ts:55:    expect(card.trade.frame?.bar).toMatchObject({ open: '52', high: '53', low: '51', close: '52' });
tests/integration/d11/open-recovery.test.ts:102:    expect(card.trade.frame?.bar).toBeUndefined();
tests/integration/d5r/shared-mark.test.ts:32:      const resolution = card.trade.frame?.resolution;
```

### postCommit save-result fields read
$ grep -rnE 'postCommit\??\.(contractExpiration|summary|trade\.plan)' tests/integration tests/support
```
tests/integration/d8p/detail.test.ts:54:    expect(confirmed.postCommit.contractExpiration).toEqual({ status: 'Expires', date: '2026-12-18', days: 66 });
tests/integration/d8p/detail.test.ts:55:    expect('contractExpiration' in detail && detail.contractExpiration).toEqual(confirmed.postCommit.contractExpiration);
tests/integration/d8p/detail.test.ts:84:    expect(confirmed.postCommit.contractExpiration).toEqual({ status: 'Expires', date: '2026-12-18', days: 67 });
tests/integration/d8p/detail.test.ts:85:    expect('contractExpiration' in detail && detail.contractExpiration).toEqual(confirmed.postCommit.contractExpiration);
tests/integration/d7s/confirm-plan.test.ts:53:    expect(detail.plan.stops).toEqual(result.postCommit.trade.plan.stops);
tests/integration/d7s/confirm-plan.test.ts:54:    expect(detail.plan.targets).toEqual(result.postCommit.trade.plan.targets);
tests/integration/d7/lifecycle.test.ts:32:    expect(confirmed.postCommit.trade.plan.legs).toEqual(planned.plan.legs);
tests/integration/d7/lifecycle.test.ts:33:    expect(confirmed.postCommit.trade.plan.exerciseIntent).toBe('NotAuthorized');
tests/integration/d1/confirm-plan.test.ts:25:      underlying: postCommit.trade.plan.underlying,
tests/integration/d1/confirm-plan.test.ts:26:      planTime: postCommit.trade.plan.economicTime,
tests/integration/d1/confirm-plan.test.ts:27:      thesis: postCommit.trade.plan.thesis,
tests/integration/d1/confirm-plan.test.ts:28:      invalidation: postCommit.trade.plan.invalidation,
tests/integration/d1/confirm-plan.test.ts:29:      legs: postCommit.trade.plan.legs,
tests/integration/d1/confirm-plan.test.ts:30:      stops: postCommit.trade.plan.stops,
tests/integration/d1/confirm-plan.test.ts:31:      targets: postCommit.trade.plan.targets,
tests/support/replay-series-stack.ts:48:  const legId = confirmed.postCommit.trade.plan.legs[0]!.factId;
```

### summary reads
$ grep -rnE '\.summary\b' tests/integration tests/support
```
tests/integration/d7/settlement-due.test.ts:35:    expect(thursdayDetail.summary).toEqual(expect.objectContaining({ kind: 'Option', expiration: '2026-11-20' }));
tests/integration/d8r/detail.test.ts:70:    expect(stockDetail.summary).toMatchObject({ kind: 'Stock', price: stockDetail.openAverage });
```

### 5.1 Grouped by field, against section 3.8's list

**Detail `plan.legs` (view) and record/receipt `plan.legs`** — every line in section 3.8 still matches:
- next-command id/Instrument: d2/query-count.test.ts:32, d2/support.ts:121, d4/query-count.test.ts:90, d5/query-count.test.ts:44,94, d5r/query-count.test.ts:47,96, support/replay-series-stack.ts:48 (postCommit.trade), support/review-fixture.ts:115 (trade = record), support/closed-trade-review-fixture.ts:106 (record).
- expected-value ids: d2/scale-in.test.ts:39,45, d6/shortfall.test.ts:56,119, d7/entry-window.test.ts:98.
- assertions: d1/confirm-plan.test.ts:29 (postCommit.trade), d7/lifecycle.test.ts:32 (postCommit.trade vs command), :111 (view).
- test doubles building a Detail: support/option-detail-fixtures.ts:85 (`legs: plan.legs`), :101, :182, support/open-detail-fixtures.ts:73.
- **Not in 3.8:** support/option-detail-fixtures.ts:102 (second read on the line after :101, same function). Reads of a **command** the test built (`base/command/put/call/longCall.plan.legs`, not a view or record; they stay): d8p/support.ts:33, d7s/support.ts:65,80, d7/rejections.test.ts:44,75, d7/query-count.test.ts:28, d7/entry-window.test.ts:49, d7/support.ts:213, d1/confirm-plan-rejected.test.ts:9, d4/support.ts:131, d2/query-count.test.ts:19, d2/support.ts:76, d95/day.test.ts:45, d95/expiration-reason.test.ts:30, d95/replay-actions.test.ts:146, d95/support.ts:84, d95/settle-later.test.ts:31, support/replay-series-app.ts:36 and support/replay-series-stack.ts:27 (`series.record.plan`, a test series record, not a view).

**Replay `planColumn.terms.legs`**: d9ar/plan-comparison.test.ts:27 and d9ar/final.test.ts:62 (both in 3.8, still match). Other `planColumn` reads (whole column or `.odds`/`.terms` defined/equality, not `.legs`): d9/review.test.ts:30,44, d9ar/query-count.test.ts:37,38,53, d9ar/odds.test.ts:61, d9ar/final.test.ts:14,35,36,58,59,61, d9ar/plan-comparison.test.ts:28 (`terms.conditions`); support/replay-view-fields.ts:37 builds a `ReplayPlanColumn` (`planColumnWithTerms`, used by tools/replay-view-fields.test.ts) — needs the new Planned Leg type if `terms.legs` changes type. None in 3.8.

**`optionSide` / OwedTradeSummary.plan**: no integration or support hit.

**OwedReflection.legs**: no integration/support read.

**DailyTradeReview.expiration**: d95/now-box.test.ts:29 (`card.result.trade.expiration?.date`) — **not in 3.8**. (d7/query-count.test.ts:61,63 and d7/review.test.ts:100 read settlement items' `expiration`, which stays; d7/settlement-due.test.ts:36 reads `evaluation.settlement[].expiration`, stays.)

**Detail `contractExpiration` (and save result `postCommit.contractExpiration`)** — **none in 3.8**: d8p/detail.test.ts:18,29,43,54,55,71,84,85; d7sp/trade-detail-finished.test.ts:21,31,41,53,67,80; doubles support/option-detail-fixtures.ts:154,205.

**TradeEvaluation.observation** — **none in 3.8**: d7/missing-mark.test.ts:83,91; d4/expected-mark.test.ts:63; d7sp/review-valuation.test.ts:38 (`datedLastClose.evaluation.observation`); doubles support/open-detail-fixtures.ts:131, support/option-detail-fixtures.ts:167,206.

**staleContext** — **none in 3.8**: d7sp/review-valuation.test.ts:35; d4/expected-mark.test.ts:64 (spread-out of the field).

**coverage (Detail one-entry list / evaluation)** — **none in 3.8**: doubles support/open-detail-fixtures.ts:131,144, support/option-detail-fixtures.ts:167,206, support/closed-detail-fixtures.ts:26. (d4/policy-revision.test.ts:13 is session-policy coverage, unrelated.)

**coveredSubtotal**: no hit.

**Detail `current.mark` / `underlyingMark` / `underlyingMarkResolution`** — **none in 3.8**: d7/marks.test.ts:27,28; d7/missing-mark.test.ts:35,36; d4/expected-mark.test.ts:62; doubles support/option-detail-fixtures.ts:110,128,164,165.

**provisional / markValued / pricesAt / prices** — **none in 3.8**: d11/provisional.test.ts:93,94,108,111,112,138,139,140,159,182,188,206,211,217 (Open row / Detail `current.provisional`). d11/provisional.test.ts:101,216 read `pressed.provisional` / `late.provisional`, the Get-latest-prices result's own list (not ProvisionalValuation).

**evaluate input `frame` / `underlyingFrame` (section 4.1, TradeEvaluationInput)** — support doubles call `evaluate` directly: support/open-detail-fixtures.ts:143, support/option-detail-fixtures.ts:181 (and :128 builds a valuation's `underlyingFrame`), support/closed-detail-fixtures.ts:20; open-detail-fixtures.ts:105 builds a `frame`.

**Trade Summary builders**: support/closed-detail-fixtures.ts:6 imports `closedLongStockSummary` and support/option-detail-fixtures.ts:9 imports `optionSummary` from `src/domain/trade-summary.ts` (used at :102,134,186), which section 3.7 deletes. Integration reads of `.summary` (shape kept): d7/settlement-due.test.ts:35, d8r/detail.test.ts:70.

**Review card `frame`** (may change with 4.2's "figuresOf choice of frame"): d11/open-recovery.test.ts:54,55,102, d5r/shared-mark.test.ts:32.

### 5.2 Snapshot-comparing tests (fail until expected-views.json is regenerated; no edit)

$ grep -rn 'expected-views\|compareSnapshot\|viewsOf(' tests src --include='*.ts' | grep -v '^tools'
```
tests/integration/d7s/support.ts:23:  return JSON.parse(readFileSync(`tests/fixtures/workspace-v${version}/expected-views.json`, 'utf8'));
tests/integration/d7s/migration.test.ts:5:import { compareSnapshot } from '../../../tools/fixtures/snapshot-compare.ts';
tests/integration/d7s/migration.test.ts:40:      const views = withWalkedReflections(await viewsOf(again, version, fixtureDump(version).asOf));
tests/integration/d7s/migration.test.ts:41:      expect(compareSnapshot(views, fixtureViews(version))).toEqual([]);
tests/integration/d7/migration.test.ts:5:import { compareSnapshot } from '../../../tools/fixtures/snapshot-compare.ts';
tests/integration/d7/migration.test.ts:37:      const views = withWalkedReflections(await viewsOf(again, version, fixtureDump(version).asOf));
tests/integration/d7/migration.test.ts:38:      expect(compareSnapshot(views, fixtureViews(version))).toEqual([]);
tests/integration/d6/migration.test.ts:6:import { compareSnapshot } from '../../../tools/fixtures/snapshot-compare.ts';
tests/integration/d6/migration.test.ts:48:      const views = withWalkedReflections(await viewsOf(again, version, asOf));
tests/integration/d6/migration.test.ts:49:      expect(compareSnapshot(views, fixtureViews(version))).toEqual([]);
tests/integration/d8/round-trip.test.ts:7:import { compareSnapshot } from '../../../tools/fixtures/snapshot-compare.ts';
tests/integration/d8/round-trip.test.ts:111:      const expected = JSON.parse(readFileSync(`${FIXTURES}/${name}/expected-views.json`, 'utf8')) as unknown;
tests/integration/d8/round-trip.test.ts:112:      const views = withWalkedReflections(await viewsOf(app, schema, asOf));
tests/integration/d8/round-trip.test.ts:113:      expect(compareSnapshot(views, expected)).toEqual([]);
tests/integration/d6/support.ts:41:  return JSON.parse(readFileSync(`tests/fixtures/workspace-v${version}/expected-views.json`, 'utf8'));
tests/integration/d8/blocked.test.ts:6:import { compareSnapshot } from '../../../tools/fixtures/snapshot-compare.ts';
tests/integration/d8/blocked.test.ts:59:    const views = withWalkedReflections(await viewsOf(restored, 5, asOf));
tests/integration/d8/blocked.test.ts:60:    expect(compareSnapshot(views, fixtureViews(5))).toEqual([]);
tests/integration/d8/support.ts:185:  return { views: withWalkedReflections(await viewsOf(app, 7, asOf)), marks: JSON.parse(JSON.stringify(resolved, (_k, v: unknown) => (typeof v === 'bigint' ? v.toString() : v))) as unknown };
tests/integration/d8r/restore.test.ts:7:import { compareSnapshot } from '../../../tools/fixtures/snapshot-compare.ts';
tests/integration/d8r/restore.test.ts:28:      const expectedText = readFileSync(`${FIXTURES}/${name}/expected-views.json`, 'utf8');
tests/integration/d8r/restore.test.ts:29:      const views = withWalkedReflections(await viewsOf(app, schema, asOf));
tests/integration/d8r/restore.test.ts:31:      expect(compareSnapshot(views, JSON.parse(expectedText) as unknown)).toEqual([]);
tests/integration/d11/restore-v8.test.ts:10:import { compareSnapshot } from '../../../tools/fixtures/snapshot-compare.ts';
tests/integration/d11/restore-v8.test.ts:19:const expectedOf = (name: string) => JSON.parse(readFileSync(`${FIXTURES}/${name}/expected-views.json`, 'utf8')) as unknown;
tests/integration/d11/restore-v8.test.ts:44:const viewsAt = async (app: Application, asOf: string) => withWalkedReflections(await viewsOf(app, 8, asOf));
tests/integration/d11/restore-v8.test.ts:56:    expect(compareSnapshot(await viewsAt(world.app, world.asOf), expectedOf('backup-v7'))).toEqual([]);
tests/integration/d11/restore-v8.test.ts:71:    expect(compareSnapshot(views, expectedOf('backup-v8'))).toEqual([]);
tests/integration/d11/restore-v8.test.ts:73:    expect(compareSnapshot(views, await viewsAt(source, world.asOf))).toEqual([]);
tests/integration/d11/restore-v8.test.ts:87:    expect(compareSnapshot(withoutDiagnostics(views), withoutDiagnostics(expectedOf('backup-v8-provider')))).toEqual([]);
tests/integration/d11/restore-v8.test.ts:89:    expect(compareSnapshot(withoutDiagnostics(views), withoutDiagnostics(await viewsAt(source, world.asOf)))).toEqual([]);
tests/integration/d11/migration.test.ts:6:import { compareSnapshot } from '../../../tools/fixtures/snapshot-compare.ts';
tests/integration/d11/migration.test.ts:15:const expectedViews = JSON.parse(readFileSync(`${FIXTURE}/expected-views.json`, 'utf8')) as unknown;
tests/integration/d11/migration.test.ts:57:    expect(compareSnapshot(withWalkedReflections(await viewsOf(again, 7, dump.asOf)), expectedViews)).toEqual([]);
tests/integration/d11/migration.test.ts:86:    expect(compareSnapshot(withWalkedReflections(await viewsOf(retry, 7, dump.asOf)), expectedViews)).toEqual([]);
tests/integration/d4/migration.test.ts:6:import { compareSnapshot } from '../../../tools/fixtures/snapshot-compare.ts';
tests/integration/d4/migration.test.ts:52:      const views = await viewsOf(again, version);
tests/integration/d4/migration.test.ts:53:      expect(compareSnapshot(views, fixtureViews(version))).toEqual([]);
tests/integration/d4/support.ts:29:  return JSON.parse(readFileSync(`tests/fixtures/workspace-v${version}/expected-views.json`, 'utf8'));
tests/integration/d5/migration.test.ts:6:import { compareSnapshot } from '../../../tools/fixtures/snapshot-compare.ts';
tests/integration/d5/migration.test.ts:43:      expect(compareSnapshot(await viewsOf(again, version, asOf), fixtureViews(version))).toEqual([]);
tests/integration/d2/snapshot-compare.test.ts:2:import { compareSnapshot } from '../../../tools/fixtures/snapshot-compare.ts';
tests/integration/d2/snapshot-compare.test.ts:8:describe('compareSnapshot', () => {
tests/integration/d2/snapshot-compare.test.ts:11:    expect(compareSnapshot(views, snapshot)).toEqual([]);
tests/integration/d2/snapshot-compare.test.ts:16:    expect(compareSnapshot(views, snapshot)).toEqual(['open[0].averageOpenCost.value']);
tests/integration/d2/snapshot-compare.test.ts:21:    expect(compareSnapshot(views, snapshot)).toEqual(['open[0].averageOpenCost']);
tests/integration/d2/snapshot-compare.test.ts:26:    expect(compareSnapshot(views, snapshot)).toEqual(['open[0].symbol', 'open[0].averageOpenCost', 'open[1].symbol']);
tests/integration/d2/snapshot-compare.test.ts:32:    expect(compareSnapshot(extra, snapshot)).toEqual(['open (length 3, snapshot 2)']);
tests/integration/d2/snapshot-compare.test.ts:33:    expect(compareSnapshot(missing, snapshot)).toEqual(['open (length 1, snapshot 2)']);
tests/integration/d2/migration.test.ts:5:import { compareSnapshot } from '../../../tools/fixtures/snapshot-compare.ts';
tests/integration/d2/migration.test.ts:28:    views: await viewsOf(app, 1),
tests/integration/d2/migration.test.ts:75:    expect(compareSnapshot(await viewsOf(again, 1), V1_VIEWS)).toEqual([]);
tests/integration/d2/migration.test.ts:202:    expect(compareSnapshot(await viewsOf(app, 1), V1_VIEWS)).toEqual([]);
tests/integration/d2/support.ts:185:export const V1_VIEWS: unknown = JSON.parse(readFileSync('tests/fixtures/workspace-v1/expected-views.json', 'utf8'));
src/coordinators/workspace/migration.test.ts:6:import { compareSnapshot } from '../../../tools/fixtures/snapshot-compare.ts';
src/coordinators/workspace/migration.test.ts:19:const V1_VIEWS: unknown = JSON.parse(readFileSync('tests/fixtures/workspace-v1/expected-views.json', 'utf8'));
src/coordinators/workspace/migration.test.ts:38:  return { ...stack, workspace, views: () => viewsOf({ TradeViewsAndReporting: createTradeViews(stack) }, V1_DUMP.schemaVersion) };
src/coordinators/workspace/migration.test.ts:116:    expect(compareSnapshot(await views(), V1_VIEWS)).toEqual([]);
src/coordinators/workspace/migration.test.ts:306:  return { ...stack, workspace, views: () => viewsOf({ TradeViewsAndReporting: createTradeViews(stack) }, V2_DUMP.schemaVersion) };
src/coordinators/workspace/migration.test.ts:369:    const v2Views: unknown = JSON.parse(readFileSync('tests/fixtures/workspace-v2/expected-views.json', 'utf8'));
src/coordinators/workspace/migration.test.ts:370:    expect(compareSnapshot(await v1.views(), V1_VIEWS)).toEqual([]);
src/coordinators/workspace/migration.test.ts:371:    expect(compareSnapshot(await v2.views(), v2Views)).toEqual([]);
src/persistence/schema-v8.test.ts:7:import { compareSnapshot } from '../../tools/fixtures/snapshot-compare.ts';
src/persistence/schema-v8.test.ts:188:      const expected: unknown = JSON.parse(readFileSync(`${FIXTURES_DIR}/${name}/expected-views.json`, 'utf8'));
src/persistence/schema-v8.test.ts:195:      const views = withWalkedReflections(await viewsOf(app, dump.schemaVersion, dump.asOf));
src/persistence/schema-v8.test.ts:196:      expect(compareSnapshot(views, expected), name).toEqual([]);
```

## 6. src unit test FILES reading each removed field (lines per file)

Patterns are name-based and approximate: a count is lines matching, and some hits are a same-named field of another type (noted). Use them to size, not as an exact edit list.

### Detail plan.legs (and any .plan.legs)
$ grep -rcE '\.plan\??\.legs' src --include='*.test.ts' --include='*.test.tsx' | grep -v ':0$'
```
src/ui/cockpit/rail/identity.props.test.tsx:1
src/ui/cockpit/rail/needs-you.props.test.tsx:2
src/ui/screens/PlanForm.test.tsx:1
src/ui/screens/ReviewOwed.test.tsx:1
src/ui/screens/PositionChangeForm.test.tsx:1
src/coordinators/trade-workflows/record-sale-plan-exit.test.ts:5
src/coordinators/trade-workflows/record-position-change-options.test.ts:2
src/coordinators/trade-workflows/record-expiration-reason.test.ts:1
src/coordinators/trade-workflows/confirm-plan-options.test.ts:2
src/coordinators/trade-workflows/record-position-change.test.ts:4
src/coordinators/trade-workflows/counter-conflict.test.ts:1
src/coordinators/daily-review/exit-carry.test.ts:1
src/coordinators/daily-review/decisions.test.ts:1
src/coordinators/daily-review/day.test.ts:1
src/coordinators/daily-review/settlement.test.ts:1
src/coordinators/daily-review/owed-requires.test.ts:1
src/coordinators/daily-review/order.test.ts:1
src/coordinators/daily-review/settle-later.test.ts:1
src/coordinators/daily-review/card-kinds.test.ts:2
src/coordinators/trade-views/columns.test.ts:1
src/coordinators/trade-views/replay-trade.test.ts:2
src/coordinators/trade-views/option-views.test.ts:2
src/coordinators/trade-views/trade-summary.test.ts:1
src/coordinators/trade-views/closed-views.test.ts:3
src/coordinators/trade-views/provisional.test.ts:1
src/coordinators/valuation/meter.test.ts:1
src/coordinators/trade-views/open-views.test.ts:3
src/coordinators/valuation/option-attention.test.ts:1
src/modules/trade-record/option-record.test.ts:1
src/domain/trade-analysis/odds.test.ts:1
src/domain/trade-analysis/trade-analysis.test.ts:1
src/domain/trade-analysis/outcomes.test.ts:1
src/domain/trade-analysis/plan-option.test.ts:2
src/domain/trade-analysis/replay-crossings.test.ts:1
src/domain/trade-analysis/replay-plan.test.ts:1
src/domain/trade-analysis/plan-call.test.ts:2
src/domain/trade-analysis/replay-series.test.ts:1
```

### Replay planColumn / terms.legs / ReplayPlanLeg
$ grep -rcE 'planColumn|terms\??\.legs|ReplayPlanLeg|ReplayPlanTerms' src --include='*.test.ts' --include='*.test.tsx' | grep -v ':0$'
```
src/ui/cockpit/replay/plan-block.props.test.ts:1
src/ui/screens/PlanBox.test.tsx:2
src/ui/screens/ReviewCards.test.tsx:3
src/ui/screens/ActionForm.test.tsx:2
src/coordinators/daily-review/replay-strip.test.ts:1
src/coordinators/trade-views/replay-trade.test.ts:2
```

### OwedTradeSummary.plan (Closed card plan) / OwedTradeSummary
$ grep -rcE 'OwedTradeSummary|ClosedSummary|summary\??\.plan\b|closed\??\.plan\b' src --include='*.test.ts' --include='*.test.tsx' | grep -v ':0$'
```
src/ui/screens/closed-card.test.ts:6
src/ui/screens/ReviewOwed.test.tsx:4
src/coordinators/daily-review/card-kinds.test.ts:1
```

### optionSide
$ grep -rcE 'optionSide' src --include='*.test.ts' --include='*.test.tsx' | grep -v ':0$'
```
src/ui/screens/ReviewOwed.test.tsx:1
```

### OwedReflection.legs
$ grep -rcE '(reflection|owed|card|item)[A-Za-z]*\??\.legs\b|legs: \[\{ factId' src --include='*.test.ts' --include='*.test.tsx' | grep -v ':0$'
```
src/ui/screens/ReviewSettlement.test.tsx:1
src/ui/screens/ReviewExpiration.test.tsx:1
src/ui/screens/confirmed-detail.test.ts:1
src/ui/screens/PlanForm.test.tsx:1
src/coordinators/daily-review/reflections.test.ts:1
src/coordinators/daily-review/card-kinds.test.ts:2
src/modules/trade-record/option-record.test.ts:1
src/modules/trade-record/trade-record.test.ts:1
src/modules/trade-record/position-change.test.ts:1
src/domain/trade-analysis/trade-analysis.test.ts:1
src/domain/trade-analysis/evaluate.test.ts:1
```

### DailyTradeReview.expiration (date/sessionsLeft)
$ grep -rcE 'sessionsLeft|trade\??\.expiration\b|card\??\.expiration\b|review\??\.expiration\b' src --include='*.test.ts' --include='*.test.tsx' | grep -v ':0$'
```
src/ui/screens/NowBox.test.tsx:3
src/ui/screens/DayCard.test.tsx:1
src/coordinators/daily-review/settlement.test.ts:1
src/coordinators/daily-review/day.test.ts:3
```

### contractExpiration / ContractExpiration / expirationLineOf
$ grep -rcE 'contractExpiration|ContractExpiration|expirationLineOf' src --include='*.test.ts' --include='*.test.tsx' | grep -v ':0$'
```
src/ui/cockpit/rail/identity.props.test.tsx:1
src/ui/screens/confirmed-detail.test.ts:3
```

### TradeEvaluation.observation
$ grep -rcE '\.observation\b|observation:' src --include='*.test.ts' --include='*.test.tsx' | grep -v ':0$'
```
src/ui/cockpit/rail/conditions.props.test.ts:1
src/ui/screens/ReviewCardMeter.test.tsx:1
src/ui/screens/MarksStep.test.tsx:1
src/ui/screens/ReviewCard.test.tsx:4
src/ui/screens/NowBox.test.tsx:3
src/ui/screens/ReviewOptionMarks.test.tsx:1
src/ui/screens/ReviewCards.test.tsx:1
src/coordinators/daily-review/settlement.test.ts:1
src/coordinators/valuation/attention.test.ts:1
src/coordinators/trade-views/provisional.test.ts:1
src/domain/trade-analysis/evaluate.test.ts:4
```

### coverage (evaluation / Detail)
$ grep -rcE '\.coverage\b|coverage:' src --include='*.test.ts' --include='*.test.tsx' | grep -v ':0$'
```
src/ui/cockpit/rail/conditions.props.test.ts:1
src/ui/screens/MarksStep.test.tsx:1
src/ui/screens/ReviewCard.test.tsx:2
src/ui/screens/ReviewOptionMarks.test.tsx:1
src/ui/screens/ReviewCards.test.tsx:1
src/coordinators/workspace/migration.test.ts:3
src/coordinators/daily-review/daily-review.test.ts:2
src/coordinators/trade-views/current-evaluation.test.ts:2
src/coordinators/valuation/value-trade.test.ts:1
src/modules/market-data/query.test.ts:5
src/modules/market-data/recover.test.ts:3
src/modules/market-data/read-session.test.ts:1
src/modules/reference-catalog/export.test.ts:1
src/domain/trade-analysis/evaluate.test.ts:4
src/domain/session-policy/session-policy.test.ts:3
```

### staleContext
$ grep -rcE 'staleContext' src --include='*.test.ts' --include='*.test.tsx' | grep -v ':0$'
```
src/ui/cockpit/drawers/today.props.test.ts:1
src/coordinators/daily-review/settlement.test.ts:1
src/coordinators/daily-review/daily-review.test.ts:1
src/domain/trade-analysis/evaluate.test.ts:7
```

### coveredSubtotal
$ grep -rcE 'coveredSubtotal' src --include='*.test.ts' --include='*.test.tsx' | grep -v ':0$'
```
src/domain/trade-analysis/evaluate.test.ts:2
```

### Detail mark / underlyingMark / underlyingMarkResolution
$ grep -rcE 'current\??\.mark\b|underlyingMark|mark: \{ source' src --include='*.test.ts' --include='*.test.tsx' | grep -v ':0$'
```
src/ui/cockpit/rail/pnl.props.test.tsx:3
src/ui/cockpit/rail/identity.props.test.tsx:1
src/ui/cockpit/rail/conditions.props.test.ts:11
src/ui/cockpit/rail/needs-you.props.test.tsx:3
src/ui/cockpit/replay/frame.test.tsx:2
src/ui/cockpit/replay/price-strip.test.tsx:1
src/ui/cockpit/replay/corridor.test.tsx:9
src/ui/cockpit/replay/plot.props.test.ts:2
src/ui/cockpit/drawers/position.props.test.tsx:2
src/ui/cockpit/drawers/payoff.test.tsx:3
src/ui/cockpit/drawers/plan-risk.test.tsx:5
src/ui/cockpit/drawers/today.props.test.ts:11
src/ui/screens/NowBox.test.tsx:2
src/ui/screens/TradeDetail.test.tsx:1
src/ui/screens/trade-detail/Placed.test.tsx:2
src/ui/screens/trade-detail/Cockpit.test.tsx:1
src/ui/screens/trade-detail/Payoff.test.tsx:2
src/ui/screens/trade-detail/SettlementDue.test.tsx:2
src/coordinators/trade-views/option-views.test.ts:3
src/coordinators/trade-views/closed-views.test.ts:1
src/coordinators/trade-views/current-evaluation.test.ts:1
src/coordinators/replay/assemble-replay.test.ts:2
src/coordinators/valuation/option-attention.test.ts:2
src/modules/market-data/market-data.test.ts:1
src/domain/trade-analysis/expiration-standing.test.ts:2
```

### provisional (ProvisionalValuation/ProvisionalFigures/markValued/prices/pricesAt)
$ grep -rcE 'ProvisionalValuation|ProvisionalFigures|markValued|pricesAt|\.provisional\b|provisional:' src --include='*.test.ts' --include='*.test.tsx' | grep -v ':0$'
```
src/ui/cockpit/rail/conditions.props.test.ts:1
src/ui/cockpit/rail/needs-you.props.test.tsx:3
src/ui/screens/TradeDetailLatestPrices.test.tsx:3
src/ui/screens/TradeListLatestPrices.test.tsx:3
src/ui/screens/TradeDetail.test.tsx:1
src/coordinators/trade-views/provisional.test.ts:10
src/modules/market-data/provisional.test.ts:10
```

### evaluate input frame / underlyingFrame (section 4.1)
$ grep -rcE 'underlyingFrame|\bframe: \{' src --include='*.test.ts' --include='*.test.tsx' | grep -v ':0$'
```
src/coordinators/valuation/value-trade.test.ts:1
src/coordinators/valuation/meter.test.ts:1
src/domain/trade-analysis/odds.test.ts:1
src/domain/trade-analysis/outcomes.test.ts:2
src/domain/trade-analysis/evaluate.test.ts:4
src/domain/trade-analysis/evaluate-option.test.ts:20
src/domain/trade-analysis/evaluate-conditions.test.ts:6
src/domain/trade-analysis/evaluate-trigger.test.ts:1
src/domain/trade-analysis/replay-series.test.ts:2
src/domain/trade-analysis/evaluate-status.test.ts:2
src/domain/trade-analysis/plan-call.test.ts:1
```

### Trade Summary builders (domain/trade-summary.ts, plannedSummaryOf, closedSummaryOf)
$ grep -rcE 'trade-summary|plannedLongStockSummary|plannedTradeSummary|closedLongStockSummary|openTradeSummary|openLongStockSummary|plannedSummaryOf|closedSummaryOf' src --include='*.test.ts' --include='*.test.tsx' | grep -v ':0$'
```
(no output)
```

Refinements:

### underlyingMark / underlyingMarkResolution only
$ grep -rcE "underlyingMark" src --include='*.test.ts' --include='*.test.tsx' | grep -v ':0$'
```
src/ui/cockpit/rail/pnl.props.test.tsx:3
src/ui/cockpit/rail/conditions.props.test.ts:11
src/ui/cockpit/rail/needs-you.props.test.tsx:3
src/ui/cockpit/rail/identity.props.test.tsx:1
src/ui/cockpit/replay/frame.test.tsx:2
src/ui/cockpit/replay/price-strip.test.tsx:1
src/ui/cockpit/replay/corridor.test.tsx:9
src/ui/cockpit/replay/plot.props.test.ts:2
src/ui/cockpit/drawers/payoff.test.tsx:3
src/ui/cockpit/drawers/position.props.test.tsx:2
src/ui/cockpit/drawers/plan-risk.test.tsx:4
src/ui/cockpit/drawers/today.props.test.ts:10
src/ui/screens/NowBox.test.tsx:2
src/ui/screens/TradeDetail.test.tsx:1
src/ui/screens/trade-detail/Placed.test.tsx:2
src/ui/screens/trade-detail/Payoff.test.tsx:2
src/ui/screens/trade-detail/Cockpit.test.tsx:1
src/ui/screens/trade-detail/SettlementDue.test.tsx:2
src/coordinators/trade-views/option-views.test.ts:2
src/coordinators/valuation/option-attention.test.ts:2
src/domain/trade-analysis/expiration-standing.test.ts:2
```

### current.mark only
$ grep -rcE "current\??\.mark\b" src --include='*.test.ts' --include='*.test.tsx' | grep -v ':0$'
```
src/coordinators/trade-views/option-views.test.ts:1
src/coordinators/trade-views/closed-views.test.ts:1
```

### evaluation coverage only
$ grep -rcE "evaluation\??\.coverage|current\??\.coverage|coverage: \[\{ instrument|coverage: \{ kind: .(Available|Missing|AcknowledgedUnavailable|NotCovered)" src --include='*.test.ts' --include='*.test.tsx' | grep -v ':0$'
```
src/ui/cockpit/rail/conditions.props.test.ts:1
src/ui/screens/MarksStep.test.tsx:1
src/ui/screens/ReviewCard.test.tsx:2
src/ui/screens/ReviewOptionMarks.test.tsx:1
src/ui/screens/ReviewCards.test.tsx:1
src/coordinators/trade-views/current-evaluation.test.ts:2
src/coordinators/valuation/value-trade.test.ts:1
src/domain/trade-analysis/evaluate.test.ts:2
```

Notes on the unit counts:
- `.plan.legs` hits include tests that build commands from a Plan (`base.plan.legs[0]`); domain/trade-analysis and modules/trade-record files are allowed readers under section 3.9 and read the stored record.
- The broad "coverage" pattern also hits session-policy / market-data / reference-catalog / migration tests (session-policy coverage); the refined pattern keeps the evaluation coverage only (8 files).
- `underlyingMark` in src/ui/cockpit/replay/* and several cockpit tests may be the Replay or props' own field of that name, not Detail's; check per file.
- No src unit test imports `domain/trade-summary.ts` or its builders by name (`src/coordinators/trade-views/trade-summary.test.ts` exists; it reads `.plan.legs` once but none of the builder names). Non-test importers of `domain/trade-summary.ts`: src/ui/screens/confirmed-detail.ts:1, src/coordinators/daily-review/types.ts:6, daily-review.ts:4, src/coordinators/workspace/restore.ts:9, backup-types.ts:5, src/coordinators/trade-views/trade-views.ts:28.

## 7. Appendix (added after review)

### 7.1 Section 3.8 mismatch, stated
- Section 3.8 says "Each of the 18 `tests/fixtures/*/expected-views.json` freezes every Detail's `plan.legs` and the Replay's `planColumn.terms.legs`". True for `plan.legs` (18 of 18). **False for `planColumn.terms.legs`: 6 of 18** (workspace-v7-seed6, workspace-v8, workspace-v8-provider, backup-v7-seed6, backup-v8, backup-v8-provider).
- Section 3.8 names 4 snapshot-comparing tests; there are more (finding 13).
- Section 3.8's integration-read list covers the Legs only. Reads of contractExpiration, DailyTradeReview.expiration, observation, staleContext, current.mark, underlyingMark, coverage and provisional are all outside it (section 5.1).

### 7.2 Expected-shape literals and test doubles (keys written, not read)
Command: `grep -rnE '\b(legs|observation|coverage|expiration|sessionsLeft|mark|underlyingMark|staleContext|contractExpiration|provisional)\s*:' tests/integration tests/support` (full output in 7.4). Of its 101 lines, these build or expect a **removed view/result field** and are not already listed in 5.1:
- tests/support/views-fixtures.ts:26: `plannedDetail.plan.legs: [{ factId: 'f-2', ... }]`, a hand-built Detail view double.
- tests/support/position-change-form-facade.ts:33: `plannedDetail.plan.legs: [{ factId: 'leg-1', ... }]`, a hand-built Detail view double.
- tests/support/replay-view-fields.ts:45: `terms.legs: [{ instrument, side: 'Long', quantity, entryPrice }]` (ReplayPlanLeg literal in `planColumnWithTerms`).
- tests/support/open-detail-fixtures.ts:102: Detail `current.coverage: [{ instrument, coverage: { kind: 'Missing' } }]` literal.
- tests/support/option-detail-fixtures.ts:162 (`mark: {...}`), :165 (`underlyingMark: {...}`): Detail `current.mark`/`underlyingMark` literals.
The rest are command building (`legs: [...]` in a Plan command: d1/support.ts:83, d7/support.ts:59,66,73, d4/support.ts:132, d2/support.ts:77, d1/confirm-plan-rejected.test.ts:13, d7/rejections.test.ts:55,56,57,78, support/payoff-fixtures.ts:30,38,46,55,62, support/replay-series-stack.ts:36, support/replay-series-app.ts:45, support/review-fixture.ts:89), Instrument constants (`expiration:`), Mark resolutions (`resolution: { kind: 'Available', mark: ... }`, a MarkResolution, which stays), session-policy `coverage:`, settlement-item `expiration`, and d95/day.test.ts:68 (`due.expirations[]` with `sessionsLeft`, the day card's own list, not DailyTradeReview.expiration).

### 7.3 legFulfillment (section 3.2 folds it into the Planned Legs)
Section 3.2 folds `legFulfillment` (and `contractStatuses`) into the two lists; the design does not say whether Detail's `legFulfillment` view field goes. Per fixture (order: backup-v3-blocked, backup-v4-blocked, backup-v5-blocked, backup-v6-blocked, backup-v7, backup-v7-seed6, backup-v8, backup-v8-provider, workspace-v1, workspace-v2, workspace-v3, workspace-v4, workspace-v5, workspace-v6, workspace-v7, workspace-v7-seed6, workspace-v8, workspace-v8-provider):

| path | counts |
|---|---|
| `details[].legFulfillment` | 3 / 3 / 7 / 10 / 11 / 15 / 11 / 11 / 0 / 3 / 3 / 3 / 7 / 10 / 11 / 15 / 11 / 11 |
| `review.families[].earlierMarks[].marks` | 0 / 0 / 0 / 0 / 0 / 9 / 8 / 8 / 0 / 0 / 0 / 0 / 0 / 0 / 0 / 9 / 8 / 8 |
| `review.day.toGo.marks` | 0 / 0 / 0 / 0 / 0 / 1 / 1 / 1 / 0 / 0 / 0 / 0 / 0 / 0 / 0 / 1 / 1 / 1 |
| `review.day.lines[].marks` | 0 / 0 / 0 / 0 / 0 / 9 / 8 / 8 / 0 / 0 / 0 / 0 / 0 / 0 / 0 / 9 / 8 / 8 |
| `reviewTrades[].replay.sessions[].marks` | 0 / 0 / 0 / 0 / 0 / 215 / 210 / 210 / 0 / 0 / 0 / 0 / 0 / 0 / 0 / 215 / 210 / 210 |

Integration reads of Detail `legFulfillment`: d2/scale-in.test.ts:39, d6/shortfall.test.ts:119, d7/entry-window.test.ts:98 (all three in 3.8 for their `plan.legs` read).

### 7.4 Commands behind the findings not shown above

$ grep -n '"verify' package.json
```
11:    "verify:hooks": "sh tools/verify-hooks.sh",
18:    "verify:release": "node tools/verify-release.ts",
20:    "verify:capabilities": "node tools/verify-capabilities.ts",
23:    "verify:releases": "node tools/verify-releases.ts",
26:    "verify:no-fault-hooks": "node tools/verify-no-fault-hooks.ts",
37:    "verify:capacity": "node tools/verify-capacity.ts",
51:    "verify:fixtures": "node tools/verify-fixtures.ts",
52:    "verify:session-policy": "node tools/verify-session-policy.ts",
53:    "verify:wording": "eslint --no-config-lookup --pass-on-unpruned-suppressions -c eslint.wording.config.js src/ui",
```

$ grep -n 'tools/' package.json
```
10:    "prepare": "sh tools/install-hooks.sh",
11:    "verify:hooks": "sh tools/verify-hooks.sh",
18:    "verify:release": "node tools/verify-release.ts",
19:    "lint:deps": "node tools/lint-deps.ts",
20:    "verify:capabilities": "node tools/verify-capabilities.ts",
21:    "build:releases": "node tools/build-releases.ts",
23:    "verify:releases": "node tools/verify-releases.ts",
24:    "serve:releases": "node tools/release-server.ts",
26:    "verify:no-fault-hooks": "node tools/verify-no-fault-hooks.ts",
28:    "bench:generate": "node tools/bench-generate.ts",
29:    "bench:setup": "node tools/bench-setup.ts",
30:    "bench:run": "node tools/bench-run.ts",
31:    "bench:partial": "node tools/bench-partial.ts",
32:    "bench:expected": "node tools/bench-expected-rows.ts",
34:    "measure:capacity": "node tools/measure-capacity.ts",
35:    "measure:capacity:reset-basis": "node tools/reset-capacity-basis.ts",
36:    "measure:capacity:reset-baseline": "node tools/reset-capacity-baseline.ts",
37:    "verify:capacity": "node tools/verify-capacity.ts",
38:    "smoke:provider": "node --env-file-if-exists=.env.local tools/smoke-provider.ts",
39:    "bench:verify-capacity": "node tools/bench-verify-capacity.ts",
49:    "fixtures:freeze": "node tools/fixtures-freeze.ts",
50:    "fixtures:freeze-backup": "node tools/fixtures-freeze-backup.ts",
51:    "verify:fixtures": "node tools/verify-fixtures.ts",
52:    "verify:session-policy": "node tools/verify-session-policy.ts",
54:    "ui:screenshots": "node tools/ui-screenshots.ts"
```

$ grep -n 'import' tools/verify-capacity.ts tools/verify-fixtures.ts tools/fixtures-freeze-backup.ts | head -40
```
tools/verify-capacity.ts:5:import { readFile } from 'node:fs/promises';
tools/verify-capacity.ts:6:import { CAPACITY_REQUIREMENT } from '../src/delivery/capacity.ts';
tools/verify-capacity.ts:7:import { SCHEMA_VERSION } from '../src/persistence/schema.ts';
tools/verify-capacity.ts:8:import { BASIS_FILE, largestProjection, type EngineMeasurement } from './capacity/profile.ts';
tools/verify-fixtures.ts:8:import { readdir, readFile } from 'node:fs/promises';
tools/verify-fixtures.ts:9:import path from 'node:path';
tools/verify-fixtures.ts:10:import { SCHEMA_VERSION } from '../src/persistence/schema.ts';
tools/verify-fixtures.ts:11:import { sequentialIds } from '../tests/support/workspace.ts';
tools/verify-fixtures.ts:12:import { closeViolations, debtViolations, openStructureValueCount, optionViolations, seed6ContentViolations, withWalkedReflections } from './fixture-views.ts';
tools/verify-fixtures.ts:13:import { missingFixtureSchemas, PROVIDER_FIXTURE, workspaceFixtureName } from './fixture-schemas.ts';
tools/verify-fixtures.ts:14:import { compareSnapshot } from './fixtures/snapshot-compare.ts';
tools/verify-fixtures.ts:15:import { BACKUP_FIXTURES, restoredViews } from './fixtures-freeze-backup.ts';
tools/verify-fixtures.ts:16:import { closedViewsOf, debtViewsOf, FIXTURES_DIR, launchOn, loadDump, viewsOf, type WorkspaceDump } from './fixtures/workspace-fixture.ts';
tools/fixtures-freeze-backup.ts:11:import { existsSync } from 'node:fs';
tools/fixtures-freeze-backup.ts:12:import { mkdir, readFile, writeFile } from 'node:fs/promises';
tools/fixtures-freeze-backup.ts:13:import path from 'node:path';
tools/fixtures-freeze-backup.ts:14:import { IDBFactory } from 'fake-indexeddb';
tools/fixtures-freeze-backup.ts:15:import { testStack } from '../tests/support/stack.ts';
tools/fixtures-freeze-backup.ts:16:import { sequentialIds } from '../tests/support/workspace.ts';
tools/fixtures-freeze-backup.ts:17:import { workspaceOf } from '../src/coordinators/workspace/restore-test-support.ts';
tools/fixtures-freeze-backup.ts:18:import { withWalkedReflections } from './fixture-views.ts';
tools/fixtures-freeze-backup.ts:19:import { PROVIDER_FIXTURE, workspaceFixtureName } from './fixture-schemas.ts';
tools/fixtures-freeze-backup.ts:20:import { FIXTURES_DIR, launchOn, loadDump, viewsOf, type WorkspaceDump } from './fixtures/workspace-fixture.ts';
tools/fixtures-freeze-backup.ts:89:if (import.meta.main) {
```

$ grep -rn 'OwedTradeSummary\b' src | head -30
```
src/ui/screens/closed-card.test.ts:2:import type { OwedTradeSummary } from '../../app/types.ts';
src/ui/screens/closed-card.test.ts:26:} as unknown as Extract<OwedTradeSummary, { readonly kind: 'Closed' }>);
src/ui/screens/ReviewOwedCard.tsx:5:import type { OwedReflectionsCard, OwedReflectionsTrade, OwedTradeSummary, PostSaveReview } from '../../app/types.ts';
src/ui/screens/ReviewOwedCard.tsx:76:  const summary: OwedTradeSummary | undefined = card.summary;
src/ui/screens/closed-card.ts:1:import type { OwedTradeSummary, ReplayStripFigures } from '../../app/types.ts';
src/ui/screens/closed-card.ts:7:export type ClosedSummary = Extract<OwedTradeSummary, { readonly kind: 'Closed' }>;
src/ui/screens/ReviewOwed.test.tsx:14:import type { DailyTradeReview, OpenDailyReviewResult, OwedReflection, OwedReflectionsCard, OwedReflectionsTrade, OwedTradeSummary, ReviewBinding, WalkedTrade } from '../../app/types.ts';
src/ui/screens/ReviewOwed.test.tsx:197:    const closed = CLOSED_CARD.summary as Extract<OwedTradeSummary, { kind: 'Closed' }>;
src/ui/screens/ReviewOwed.test.tsx:280:  const closedSummary = CLOSED_CARD.summary as Extract<OwedTradeSummary, { kind: 'Closed' }>;
src/coordinators/daily-review/types.ts:443:export type OwedTradeSummary =
src/coordinators/daily-review/types.ts:482:  readonly summary?: OwedTradeSummary;
src/coordinators/daily-review/daily-review.ts:36:  OwedTradeSummary,
src/coordinators/daily-review/daily-review.ts:346:function owedSummary(lifecycle: LifecycleState, state: DerivedTradeState, analysis: TradeAnalysisRecord, closeReason?: { id: string; label: string }, closeReviewOutcome?: ObligationOutcome): OwedTradeSummary {
src/coordinators/daily-review/index.ts:2:export type { ActionForm, DailyTradeReview, GetDailyTradeReviewRequest, GetDailyTradeReviewResult, TradeSaveBinding, OpenDailyReviewRequest, IncompleteReason, MarkRow, OpenDailyReviewResult, ReviewBinding, ReviewCompletion, ReviewFamily, ReviewTradeItem, ActionChoice, PostSaveReview, RefreshedEvidence, ReviewNextStep, ReviewProgress, ReflectionSaveBinding, CardProgress, DaySummary, PanelProgress, OwedReflection, MeterReading, Pressure, PressureResult, SliderFigures, WalkedTrade, ResolveReviewDebtRequest, OwedReflectionItem, OwedReflectionsTrade, OwedReflectionsCard, OwedTradeSummary, ReplayStripFigures, ReplayStripRole, SaveDailyReviewRequest, SaveDailyReviewResult, SaveReviewMarksRequest, SaveReviewMarksResult, SavedMark, PostMarksReview, SaveTradeActionRequest, SettleLaterRequest, SettlementItem, ReviewSettlementItem, UnavailableDisclosure } from './types.ts';
src/app/types.ts:216:  OwedTradeSummary,
```

$ grep -rln 'interface DailyTradeReview\b' src
```
src/coordinators/daily-review/types.ts
```

$ grep -rn 'ProvisionalValuation\|markValued\|pricesAt' src | grep -v '\.test\.' | head -40
```
src/ui/useLatestPrices.ts:34:export const pricesAtLine = (pricesAt: string, timeZone: string | undefined): string => `Prices ${provisionalAt(pricesAt, timeZone)}`;
src/ui/cockpit/drawers/today.props.ts:106:  return provisional.markValued.includes(key) && mark && expectedMarkDate ? `${format(instrument, mark.price)} · ${markAsOf(expectedMarkDate)}` : undefined;
src/ui/screens/TradeDetail.tsx:13:import { pricesAtLine, useLatestPrices } from '../useLatestPrices.ts';
src/ui/screens/TradeDetail.tsx:238:            {provisionalOf(state.view) && <p className="provisional-line">{pricesAtLine(provisionalOf(state.view)!.pricesAt, timeZone)}</p>}
src/ui/screens/TradeList.tsx:15:import { markAsOf, pricesAtLine, useLatestPrices } from '../useLatestPrices.ts';
src/ui/screens/TradeList.tsx:242:  const pricesAt = items.flatMap((item) => ('current' in item && item.current.provisional ? [item.current.provisional.pricesAt] : [])).sort().at(-1);
src/ui/screens/TradeList.tsx:258:      {pricesAt && <p className="provisional-line">{pricesAtLine(pricesAt, timeZone)}</p>}
src/ui/screens/TradeList.tsx:350:const markNote = (current: Current): string => (current.provisional?.markValued.length && current.expectedMarkDate ? ` · ${markAsOf(current.expectedMarkDate)}` : '');
src/coordinators/trade-views/trade-views.ts:40:import { attentionOf, byAttention, holdsBefore, meterReadingOf, planExitFactsOf, valueTrade, type Attention, type DatedLine, type PlanExitFacts, type MeterReading, type ProvisionalValuation, type SettlementItem } from '../valuation/index.ts';
src/coordinators/trade-views/trade-views.ts:108:  readonly markValued: readonly string[];
src/coordinators/trade-views/trade-views.ts:111:  readonly pricesAt: string;
src/coordinators/trade-views/trade-views.ts:601:const provisionalMeterOf = (provisional: ProvisionalValuation, tradingDate: string, markBased: TradeEvaluation): MeterReading | undefined =>
src/coordinators/trade-views/trade-views.ts:604:const provisionalFiguresOf = ({ markValued, prices, pricesAt }: ProvisionalValuation): ProvisionalFigures => ({ markValued, prices, pricesAt });
src/coordinators/valuation/value-trade.ts:21:export interface ProvisionalValuation {
src/coordinators/valuation/value-trade.ts:24:  readonly markValued: readonly string[];
src/coordinators/valuation/value-trade.ts:27:  readonly pricesAt: string;
src/coordinators/valuation/value-trade.ts:48:      readonly provisional?: ProvisionalValuation;
src/coordinators/valuation/value-trade.ts:87:function provisionalOf(session: MarketDataReadSession, analysis: TradeAnalysisRecord, read: NonNullable<Observations['read']>, asOf: Instant): ProvisionalValuation | undefined {
src/coordinators/valuation/value-trade.ts:100:  const pricesAt = prices.map((p) => p.observedAt).reduce((oldest, at) => (Temporal.Instant.compare(at, oldest) < 0 ? at : oldest));
src/coordinators/valuation/value-trade.ts:101:  return { evaluation, markValued: frames.filter((f) => !f.provisional).map((f) => f.instrumentKey), prices, pricesAt };
src/coordinators/valuation/index.ts:2:export { valueTrade, type ProvisionalValuation, type TradeValuation, type ValuationOptions } from './value-trade.ts';
```

$ grep -rn 'contractExpiration\|ContractExpiration' src -l
```
src/ui/cockpit/rail/identity.props.test.tsx
src/ui/cockpit/rail/identity.props.ts
src/ui/screens/confirmed-detail.ts
src/ui/screens/confirmed-detail.test.ts
src/coordinators/trade-workflows/trade-workflows.ts
src/coordinators/trade-views/trade-views.ts
src/coordinators/trade-views/index.ts
```

$ grep -n 'contractExpiration\|ContractExpiration\|underlyingMark\|readonly mark\b\|readonly mark?\|readonly coverage\|provisional\|ProvisionalFigures\|readonly current\|readonly legs\|interface TradeDetailView\|readonly plan\b\|readonly plan:\|readonly summary' src/coordinators/trade-views/trade-views.ts | head -60
```
73:  readonly summary: TradeSummary;
87:  readonly currentMarkedPnl: CalculationResult<Rational>;
88:  readonly currentMarkedPnlInPlanR: CalculationResult<Rational>;
103:  readonly provisional?: ProvisionalFigures;
106:// What labels a provisional valuation: the Instruments it valued from their latest Mark instead of a price (W178).
107:export interface ProvisionalFigures {
130:  readonly summary?: TradeSummary;
140:  readonly current: OpenCurrentFigures;
182:  readonly summary?: TradeSummary;
227:export interface ContractExpiration {
238:  readonly plan: {
245:    readonly legs: TradeAnalysisRecord['plan']['legs'];
255:  readonly summary?: TradeSummary;
257:  readonly contractExpiration?: ContractExpiration;
280:  readonly mark?: MarkProvenance;
282:  readonly underlyingMark?: MarkProvenance;
284:  readonly underlyingMarkResolution?: MarkResolution;
286:  readonly coverage: readonly { readonly instrument: TradeEvaluation['observation']['instrument']; readonly coverage: TradeEvaluation['coverage'] }[];
290:  readonly provisional?: ProvisionalFigures;
347:  readonly current: OpenCurrentEvaluation;
366:  readonly mark?: never;
376:  readonly current: ClosedCurrentEvaluation;
479:export const expirationLineOf = (analysis: TradeAnalysisRecord, status: ContractExpiration['status'], viewMoment?: Instant): ContractExpiration | undefined => {
554:function openItem(summary: RecordSummary, analysis: TradeAnalysisRecord, derived: DerivedTradeState, labels: Labels, expected: ExpectedMark, evaluation: TradeEvaluation, settlement: readonly SettlementItem[], datedLine: DatedLine | undefined, provisional?: ProvisionalFigures): Omit<OpenTradeItem, 'attention' | 'meter'> {
588:      ...optional('provisional', provisional),
601:const provisionalMeterOf = (provisional: ProvisionalValuation, tradingDate: string, markBased: TradeEvaluation): MeterReading | undefined =>
602:  provisional.evaluation.outcomes && provisional.evaluation.standing ? meterReadingOf(provisional.evaluation, { tradingDate, evaluation: markBased }) : undefined;
604:const provisionalFiguresOf = ({ markValued, prices, pricesAt }: ProvisionalValuation): ProvisionalFigures => ({ markValued, prices, pricesAt });
717:    ...optional('contractExpiration', closedByExpiration(derived) ? expirationLineOf(analysis, 'Expired') : undefined),
853:        const valuation = await valueTrade(session, analysis, { provisional: { asOf } });
897:          const view: TradeDetailView = { ...planned, summary: plannedSummaryOf(analysis), ...optional('contractExpiration', expirationLineOf(analysis, 'Expires', asOf)), journal: narrative.flatMap((item) => (item.kind === 'Entry' ? [withoutKind(item)] : [])) };
920:          ...optional('underlyingMark', markProvenance(underlyingFrame)),
921:          ...optional('underlyingMarkResolution', underlyingFrame && 'resolution' in underlyingFrame ? underlyingFrame.resolution : undefined),
923:          // The figures are the provisional valuation's when Market Data holds a price for the Trade; the Mark, its coverage and the rest stay Mark-based.
924:          evaluation: valuation.provisional?.evaluation ?? evaluation,
925:          ...optional('provisional', valuation.provisional && { ...provisionalFiguresOf(valuation.provisional), ...optional('meter', provisionalMeterOf(valuation.provisional, session.tradingDate, evaluation)) }),
928:          ...optional('firstMarksDue', valuation.provisional ? undefined : firstMarksDueOf(session, evaluation, datedLine, settlement)),
943:        const view: OpenTradeDetail = { ...detailWithoutValuation(planned, analysis, derived, withDueStatus(narrative, closes), lastActivity, settlement), planExit, ...optional('contractExpiration', expiration), ...optional('marksColumns', columns), ...optional('settlementUnderlying', settlementUnderlying), ...optional('openAverage', openAverage), current };
1003:        const valuations = session ? await Promise.all(records.map(({ analysis }) => valueTrade(session, analysis, { provisional: { asOf } }))) : [];
1019:            // A provisional row's meter reads the price, with the last close (the Expected Mark Date's Mark-based result) as its earlier reading.
1020:            const meter = valuation.provisional ? meterReadingOf(valuation.provisional.evaluation, { tradingDate: session.tradingDate, evaluation: valuation.evaluation }) : meterReadingOf(valuation.evaluation, before);
1022:              ...openItem(summary, analysis, valuation.state, labelsOf(summary), expectedMarkOf(session, valuation.frame), valuation.provisional?.evaluation ?? valuation.evaluation, valuation.settlement, valuation.datedLine, valuation.provisional && provisionalFiguresOf(valuation.provisional)),
```

$ grep -n 'observation\|coverage\|staleContext\|coveredSubtotal' src/domain/trade-analysis/evaluate.ts | head -40
```
29:// The as-of date lies outside session-policy coverage, so there is no Expected Mark Date or frame:
157:  readonly coverage:
161:    // The as-of date is outside session-policy coverage, so no Mark could apply.
182:  // The observation the figures were computed from; mark is null when no exact Mark valued them.
183:  readonly observation: {
204:  readonly coveredSubtotal: null;
208:  readonly staleContext?: StaleContext;
274:  // Outside coverage there is no frame, so no Mark can value anything.
343:  const coverageOf = (): TradeEvaluation['coverage'] => {
573:    coverage: coverageOf(),
604:    observation: { instrument: frame.instrument, tradingDate: date, mark: usableMark },
606:    coveredSubtotal: null,
611:    ...(!foreign && covered && covered.resolution.kind !== 'Available' && covered.resolution.stale && { staleContext: covered.resolution.stale }),
```

$ grep -rn 'trade-summary' src | head
```
src/ui/screens/confirmed-detail.ts:1:import { plannedTradeSummary } from '../../domain/trade-summary.ts';
src/coordinators/workspace/restore.ts:9:import { plannedTradeSummary } from '../../domain/trade-summary.ts';
src/coordinators/daily-review/types.ts:6:import type { TradeSummary } from '../../domain/trade-summary.ts';
src/coordinators/workspace/backup-types.ts:5:import type { TradeSummary } from '../../domain/trade-summary.ts';
src/coordinators/daily-review/daily-review.ts:4:import { openTradeSummary } from '../../domain/trade-summary.ts';
src/coordinators/trade-views/trade-views.ts:28:import { closedLongStockSummary, openTradeSummary, optionSummary, plannedTradeSummary, type TradeSummary } from '../../domain/trade-summary.ts';
```

$ grep -rn 'trade-summary\|optionSummary\|stockSummary' tests | head -20
```
tests/support/closed-detail-fixtures.ts:6:import { closedLongStockSummary } from '../../src/domain/trade-summary.ts';
tests/support/option-detail-fixtures.ts:9:import { optionSummary } from '../../src/domain/trade-summary.ts';
tests/support/option-detail-fixtures.ts:102:  return { ...planned, summary: optionSummary(contractOf(which), leg.side, magnitude(sum(record.plan.legs.map((l) => decimal(l.quantity))))), journal: [] };
tests/support/option-detail-fixtures.ts:134:    summary: held.compare(Rational.of(0n)) === 0 ? undefined : optionSummary(contract, held.compare(Rational.of(0n)) < 0 ? 'Short' : 'Long', magnitude(held)),
tests/support/option-detail-fixtures.ts:186:    summary: optionSummary(contract, leg.side, entered),
```

$ grep -rnE '\b(legs|observation|coverage|expiration|sessionsLeft|mark|underlyingMark|staleContext|contractExpiration|provisional)\s*:' tests/integration tests/support
```
tests/integration/d8p/support.ts:33:    plan: { ...base.plan, legs: [{ ...base.plan.legs[0]!, instrument: XYZ_DEC_CALL }], stops: [optionPrice('1.00')], targets: [underlyingPrice('60.00')] },
tests/integration/d7s/support.ts:42:export const MNO_DEC_PUT = { ...MNO_PUT, expiration: '2026-12-18' } as const;
tests/integration/d7s/support.ts:43:export const XYZ_DEC_CALL = { ...XYZ_CALL, expiration: '2026-12-18' } as const;
tests/integration/d7s/support.ts:65:      legs: [{ ...base.plan.legs[0]!, instrument: MNO_DEC_PUT }],
tests/integration/d7s/support.ts:80:      legs: [{ ...base.plan.legs[0]!, instrument: XYZ_DEC_CALL }],
tests/integration/d9/estimates.test.ts:53:  return { mark: option.price, underlying: stock.price, strike: Number(option.instrument.strike), right: option.instrument.right };
tests/integration/d9/lifetime.test.ts:63:    expect(view.settlement).toEqual([expect.objectContaining({ expiration: '2026-11-20' })]);
tests/integration/d7/query-count.test.ts:28:  const confirmed = await app.TradeWorkflows.confirmPlan({ ...base, plan: { ...base.plan, legs: [{ ...base.plan.legs[0]!, instrument: { ...XYZ_CALL, expiration } }] } });
tests/integration/d7/query-count.test.ts:126:    await saveMark(app, instrumentKey({ ...XYZ_CALL, expiration: EARLY_EXPIRATION }), EARLY_EXPIRATION, '0.05');
tests/integration/d7/query-count.test.ts:127:    await saveMark(app, instrumentKey({ ...XYZ_CALL, expiration: NOT_DUE_EXPIRATION }), '2026-11-23', '1.20');
tests/integration/d7/rejections.test.ts:55:      ['StrategyShapeMismatch', withPlan(longCall, { legs: [{ ...leg, instrument: { ...XYZ_CALL, right: 'Put' } }] })],
tests/integration/d7/rejections.test.ts:56:      ['ContractQuantityNotWhole', withPlan(longCall, { legs: [{ ...leg, quantity: '1.5' }] })],
tests/integration/d7/rejections.test.ts:57:      ['ContractAlreadyExpired', withPlan(longCall, { legs: [{ ...leg, instrument: { ...XYZ_CALL, expiration: '2026-10-11' } }] })],
tests/integration/d7/rejections.test.ts:78:      plan: { ...longCall.plan, underlying: symbol || longCall.plan.underlying, legs: [{ ...leg, instrument: { ...XYZ_CALL, symbol, root: symbol, ...contract } }] },
tests/integration/d7/rejections.test.ts:93:      ['InvalidExpiration', withContract('XYZ', { expiration: '2026-13-45' })],
tests/integration/d7/entry-window.test.ts:49:  const confirmed = await app.TradeWorkflows.confirmPlan({ ...command, plan: { ...command.plan, legs: [{ ...command.plan.legs[0]!, quantity: '3' }] } });
tests/integration/d7/settlement-due.test.ts:12:const SETTLEMENT = { quantity: dec('-2'), expiration: '2026-11-20', settlementTime: { kind: 'Value', value: FRIDAY_1600 } };
tests/integration/d7/settlement-due.test.ts:35:    expect(thursdayDetail.summary).toEqual(expect.objectContaining({ kind: 'Option', expiration: '2026-11-20' }));
tests/integration/d7/open-list-query-count.test.ts:13:const XYZ_CALL = { kind: 'Option', symbol: 'XYZ', root: 'XYZ', expiration: '2026-11-20', right: 'Call', strike: '55', multiplier: 100 } as const;
tests/integration/d7/marks.test.ts:21:      expect(saved.resolution).toEqual({ kind: 'Available', mark: expect.objectContaining({ price: '0', source: 'Manual' }) as unknown });
tests/integration/d1/confirm-plan.test.ts:29:      legs: postCommit.trade.plan.legs,
tests/integration/d7/support.ts:30:export const XYZ_CALL = { kind: 'Option', symbol: 'XYZ', root: 'XYZ', expiration: '2026-11-20', right: 'Call', strike: '55', multiplier: 100 } as const;
tests/integration/d7/support.ts:31:export const ABC_PUT = { kind: 'Option', symbol: 'ABC', root: 'ABC', expiration: '2026-11-20', right: 'Put', strike: '50', multiplier: 100 } as const;
tests/integration/d7/support.ts:32:export const MNO_PUT = { kind: 'Option', symbol: 'MNO', root: 'MNO', expiration: '2026-11-20', right: 'Put', strike: '45', multiplier: 100 } as const;
tests/integration/d7/support.ts:59:    legs: [{ side: 'Long', instrument: XYZ_CALL, quantity: '2', intendedEntry: '2.00' }],
tests/integration/d7/support.ts:66:    legs: [{ side: 'Long', instrument: ABC_PUT, quantity: '1', intendedEntry: '1.50' }],
tests/integration/d7/support.ts:73:    legs: [{ side: 'Short', instrument: MNO_PUT, quantity: '-2', intendedEntry: '1.20' }],
tests/integration/d7/support.ts:187:export const ABC_DEC_PUT = { ...ABC_PUT, expiration: '2026-12-18' } as const;
tests/integration/d7/support.ts:213:  const confirmed = await app.TradeWorkflows.confirmPlan({ ...put, plan: { ...put.plan, legs: [{ ...put.plan.legs[0]!, instrument: ABC_DEC_PUT }] } });
tests/integration/d1/support.ts:83:      legs: [{ side: 'Long', instrument: { kind: 'Stock', symbol }, quantity: '100', intendedEntry: '50.00' }],
tests/integration/d1/confirm-plan-rejected.test.ts:13:      plan: { ...base.plan, legs: [leg, leg], stops: [{ kind: 'UnderlyingPrice', price: '52.00' }] },
tests/integration/d9r2/open.test.ts:32:    expect(byKey('CORV')?.marks['2026-11-10']).toEqual({ resolution: { kind: 'Available', mark: expect.objectContaining({ price: '76.2', revisionNumber: 1 }) as unknown }, resolutionRevision: 1 });
tests/integration/d11/acknowledge.test.ts:74:    expect(marks.today).toMatchObject([{ instrumentKey: 'XYZ', resolution: { kind: 'Available', mark: { price: '52', source: { provider: 'marketdata-app' } } } }]);
tests/integration/d11/manual-sticky.test.ts:31:    expect(overridden).toMatchObject({ kind: 'Saved', classification: 'ManualOverride', resolution: { kind: 'Available', mark: { price: '15', source: 'Manual', overridden: true } } });
tests/integration/d11/manual-sticky.test.ts:52:    expect(frames.frames[0]!.resolution).toMatchObject({ kind: 'Available', mark: { price: '15', source: 'Manual', overridden: true } });
tests/integration/d11/closing-stamp.test.ts:38:    expect(stamped.resolutions).toMatchObject([{ instrumentKey: CALL, resolution: { kind: 'Available', mark: { price: '2.13', source: { provider: 'marketdata-app' }, observedAt: '2026-10-12T20:00:00.000Z' } } }]);
tests/integration/d11/closing-stamp.test.ts:50:    expect(result.resolutions).toMatchObject([{ resolution: { kind: 'Available', mark: { price: '2.13', observedAt: '2026-10-12T20:00:01.000Z' } } }]);
tests/integration/d11/closing-stamp.test.ts:73:    expect(result.resolutions).toMatchObject([{ resolution: { kind: 'Available', mark: { price: '2.13' } } }]);
tests/integration/d11/series-bars.test.ts:93:    expect(family.today).toMatchObject([{ instrumentKey: 'MNO', tradingDate: REVIEW_DATE, task: null, resolution: { kind: 'Available', mark: { price: '13' } } }]);
tests/integration/d11/provisional.test.ts:135:    expect(stockOf(before, w.seeded.stock).current.markResolution).toMatchObject({ kind: 'Available', mark: { price: '52' } });
tests/integration/d11/provisional.test.ts:136:    expect(stockOf(before, w.seeded.call).current.markResolution).toMatchObject({ kind: 'Available', mark: { price: '2.1' } });
tests/integration/d11/provisional.test.ts:138:    const detail = (await detailOf(w.app, w.seeded.stock)).view as unknown as { current: { provisional: { meter?: unknown }; evaluation: { conditions: unknown[] } } };
tests/integration/d11/provisional.test.ts:235:    expect(rows.find((r) => r.instrumentKey === 'XYZ')).toMatchObject({ task: null, resolution: { kind: 'Available', mark: { price: '48.2', source: { provider: 'marketdata-app' } } } });
tests/integration/d11/provisional.test.ts:256:    expect(marksOf(opened).find((r) => r.instrumentKey === CALL)).toMatchObject({ task: null, resolution: { kind: 'Available', mark: { price: '2.5', observedAt: '2026-10-13T20:00:00.000Z', source: { provider: 'marketdata-app' } } } });
tests/integration/d7sp/review-valuation.test.ts:38:    expect(line.observation).toEqual(expect.objectContaining({ tradingDate: MONDAY_DATE, mark: expect.objectContaining({ price: '2.2' }) as unknown }));
tests/integration/d11/open-recovery.test.ts:42:    expect(marksRow(opened)).toMatchObject({ instrumentKey: 'XYZ', tradingDate: REVIEW_DATE, task: null, resolution: { kind: 'Available', mark: { price: '52', source: { provider: 'marketdata-app' } } } });
tests/integration/d11/open-recovery.test.ts:50:    expect(frames.frames[0]!.resolution).toMatchObject({ kind: 'Available', mark: { price: '52' } });
tests/integration/d11/open-recovery.test.ts:54:    expect(card.trade.frame?.resolution).toMatchObject({ kind: 'Available', mark: { price: '52' } });
tests/integration/d11/open-recovery.test.ts:112:    expect(saved).toMatchObject({ kind: 'ReviewChanged', evidence: { frames: [{ instrumentKey: 'XYZ', bar: { close: '52' }, resolution: { kind: 'Available', mark: { price: '52' } } }] } });
tests/integration/d4/policy-revision.test.ts:16:const revision2 = createSessionPolicy({ id: 'nyse', revision: 2, coverage: { first: COVERAGE.first, last: '2030-12-31' }, table: NYSE_TABLE });
tests/integration/d4/policy-revision.test.ts:17:const revision3 = createSessionPolicy({ id: 'nyse', revision: 3, coverage: { first: COVERAGE.first, last: '2030-12-31' }, table: [...NYSE_TABLE, CLOSURE] });
tests/integration/d4/policy-revision.test.ts:31:    // Revision 2 extends coverage: nothing is found, and the stored identity moves.
tests/integration/d4/policy-revision.test.ts:39:    expect(await storedPolicy(d.factory)).toMatchObject({ revision: 2, coverage: { last: '2030-12-31' } });
tests/integration/d4/policy-revision.test.ts:55:    expect(current.markResolution).toEqual({ kind: 'Available', mark: expect.objectContaining({ price: '52' }) as unknown });
tests/integration/d4/expected-mark.test.ts:64:  const figuresOnly = JSON.stringify({ item: { ...item, markResolution: undefined }, evaluation: { ...evaluation, staleContext: undefined } }, (_k, v: unknown) =>
tests/integration/d4/support.ts:132:  const plan = { ...command.plan, legs: [leg], stops: [{ kind: 'UnderlyingPrice' as const, price: stop }], targets: [{ kind: 'UnderlyingPrice' as const, price: target }] };
tests/integration/d4/responses.test.ts:58:    expect(view.markResolution).toEqual({ kind: 'Available', mark: expect.objectContaining({ price: '51.5', revisionNumber: 2, correctionReason: 'Misread the quote.' }) as unknown });
tests/integration/d2/query-count.test.ts:19:      plan: { ...command.plan, underlying, legs: [{ ...command.plan.legs[0]!, instrument: { kind: 'Stock', symbol: underlying } }] },
tests/integration/d2/support.ts:77:  const result = await app.TradeWorkflows.confirmPlan({ ...command, plan: { ...command.plan, legs: [leg] } });
tests/integration/d95/day.test.ts:43:    const call = { ...XYZ_CALL, expiration: '2026-10-16' } as const;
tests/integration/d95/day.test.ts:45:    const confirmed = await first.TradeWorkflows.confirmPlan({ ...base, plan: { ...base.plan, legs: [{ ...base.plan.legs[0]!, instrument: call, quantity: '1' }] } });
tests/integration/d95/day.test.ts:68:    expect(day?.finished?.due.expirations).toEqual([{ expiration: '2026-10-16', sessionsLeft: 4, contracts: [{ tradeId: later, instrument: call }] }]);
tests/integration/d95/save-marks-page.test.ts:43:    expect(frames.kind === 'Frames' && frames.frames[0]!.resolution).toMatchObject({ kind: 'Available', mark: { price: '20.6', correctionReason: 'Fixed in the same Review' } });
tests/integration/d95/expiration-reason.test.ts:13:  'O-C': { instrument: { ...XYZ_CALL, expiration: FRIDAY }, underlying: 'XYZ' },
tests/integration/d95/expiration-reason.test.ts:15:  'O-P': { instrument: { ...ABC_PUT, expiration: FRIDAY }, underlying: 'ABC' },
tests/integration/d95/expiration-reason.test.ts:30:  const confirmed = await app.TradeWorkflows.confirmPlan({ ...base, plan: { ...base.plan, legs: [{ ...base.plan.legs[0]!, instrument, quantity: '1' }] } });
tests/integration/d95/replay-actions.test.ts:146:    const confirmed = await app.TradeWorkflows.confirmPlan({ ...call, plan: { ...call.plan, legs: [{ ...call.plan.legs[0]!, instrument: { ...XYZ_CALL, expiration: FRIDAY }, quantity: '1' }] } });
tests/integration/d95/support.ts:17:const EXPIRED_CALL = { ...XYZ_CALL, expiration: FRIDAY } as const;
tests/integration/d95/support.ts:84:  const confirmed = await app.TradeWorkflows.confirmPlan({ ...call, plan: { ...call.plan, legs: [{ ...call.plan.legs[0]!, instrument: EXPIRED_CALL, quantity: '1' }] } });
tests/integration/d95/settle-later.test.ts:13:const EXPIRED_CALL = { ...XYZ_CALL, expiration: FRIDAY } as const;
tests/integration/d95/settle-later.test.ts:31:  const confirmed = await app.TradeWorkflows.confirmPlan({ ...call, plan: { ...call.plan, legs: [{ ...call.plan.legs[0]!, instrument: EXPIRED_CALL, quantity: '1' }] } });
tests/support/replay-series-stack.ts:36:      legs: [{ side: leg.side, instrument: leg.instrument, quantity: leg.quantity, intendedEntry: leg.intendedEntry }],
tests/support/replay-view-fields.ts:45:    legs: [{ instrument, side: 'Long', quantity: quantityX, entryPrice: entryX }],
tests/support/replay-series-app.ts:45:      legs: [{ side: leg.side, instrument: leg.instrument, quantity: leg.quantity, intendedEntry: leg.intendedEntry }],
tests/support/payoff-fixtures.ts:18:  ({ kind: 'Option', symbol, root: symbol, expiration: '2026-11-20', strike, right, multiplier: 100 }) as const satisfies OptionInstrument;
tests/support/payoff-fixtures.ts:30:  legs: [{ side: 'Long', instrument: OC_CONTRACT, quantity: '2', intendedEntry: '2.00' }],
tests/support/payoff-fixtures.ts:38:  legs: [{ side: 'Long', instrument: contract('ABC', '50', 'Put'), quantity: '1', intendedEntry: '1.50' }],
tests/support/payoff-fixtures.ts:46:  legs: [{ side: 'Long', instrument: contract('DEF', '5', 'Put'), quantity: '1', intendedEntry: '5.00' }],
tests/support/payoff-fixtures.ts:55:  legs: [{ side: 'Short', instrument: MNO_PUT, quantity: '-2', intendedEntry: '1.20' }],
tests/support/payoff-fixtures.ts:62:  legs: [{ side: 'Long', instrument: { kind: 'Stock', symbol: 'XYZ' }, quantity: '100', intendedEntry: '50.00' }],
tests/support/open-detail-fixtures.ts:73:      legs: record.plan.legs,
tests/support/open-detail-fixtures.ts:102:      coverage: [{ instrument: { kind: 'Stock', symbol: record.plan.underlying }, coverage: { kind: 'Missing' } }],
tests/support/open-detail-fixtures.ts:131:      coverage: [{ instrument: evaluation.observation.instrument, coverage: evaluation.coverage }],
tests/support/open-detail-fixtures.ts:138:// The Open Detail when the as-of date lies outside session-policy coverage: no Expected Mark Date, no frame (decision 54).
tests/support/open-detail-fixtures.ts:144:  return { ...openDetailOf(positionChanges, options), current: { coverage: [{ instrument, coverage: evaluation.coverage }], evaluation } };
tests/support/position-change-form-facade.ts:33:    legs: [{ factId: 'leg-1', side: 'Long', instrument: { kind: 'Stock', symbol: 'XYZ' }, quantity: '100', intendedEntry: '50' }],
tests/support/review-fixture.ts:89:        legs: [{ side: 'Long', instrument: { kind: 'Stock', symbol: plan.symbol }, quantity: plan.shares, intendedEntry: plan.entry }],
tests/support/closed-detail-fixtures.ts:26:    current: { coverage: [{ instrument, coverage: evaluation.coverage }], evaluation },
tests/support/views-fixtures.ts:26:    legs: [{ factId: 'f-2', side: 'Long', instrument: { kind: 'Stock', symbol: 'XYZ' }, quantity: '100', intendedEntry: '50' }],
tests/support/views-fixtures.ts:31:  // Long Stock has no option expiration: both payoff views are NotApplicable (AC-CALC-004).
tests/support/option-detail-fixtures.ts:17:function settlementTimeOf(expiration: string): { readonly kind: 'Value'; readonly value: string } {
tests/support/option-detail-fixtures.ts:85:      legs: plan.legs,
tests/support/option-detail-fixtures.ts:117:  resolution: price === undefined ? ({ kind: 'Missing' } as const) : ({ kind: 'Available', mark: { revisionId: `mark-${instrument.symbol}`, revisionNumber: 1, price } } as const),
tests/support/option-detail-fixtures.ts:154:    ...(evaluation.settlement.every((item) => item.status !== 'Due') && { contractExpiration: { status: 'Expires' as const, date: contract.expiration } }),
tests/support/option-detail-fixtures.ts:160:          : { kind: 'Available', mark: { source: 'Manual', revisionId: `mark-${contract.symbol}`, revisionNumber: 1, price: frames.contractMark, observedAt: frames.closeInstant, savedAt: frames.closeInstant } },
tests/support/option-detail-fixtures.ts:162:        mark: { source: 'Manual' as const, revisionId: `mark-${contract.symbol}`, revisionNumber: 1, price: frames.contractMark, savedAt: frames.closeInstant },
tests/support/option-detail-fixtures.ts:165:        underlyingMark: { source: 'Manual' as const, revisionId: `mark-${record.plan.underlying}`, revisionNumber: 1, price: frames.underlyingMark, savedAt: frames.closeInstant },
tests/support/option-detail-fixtures.ts:167:      coverage: [{ instrument: evaluation.observation.instrument, coverage: evaluation.coverage }],
tests/support/option-detail-fixtures.ts:205:      derived.terminalDisposition.value.some(({ mechanism }) => mechanism === 'Expiration') && { contractExpiration: { status: 'Expired' as const, date: contract.expiration } }),
tests/support/option-detail-fixtures.ts:206:    current: { coverage: [{ instrument: evaluation.observation.instrument, coverage: evaluation.coverage }], evaluation },
tests/support/session-policy.ts:7:  coverage: { first: '2024-01-01', last: '2028-12-31' },
```

$ grep -rcE '\blegs:' src --include='*.test.ts' --include='*.test.tsx' | grep -v ':0$'
```
src/ui/cockpit/rail/identity.props.test.tsx:2
src/ui/cockpit/replay/plan-block.props.test.ts:4
src/ui/screens/PositionChangeFormOptions.test.tsx:1
src/ui/screens/PlanBox.test.tsx:3
src/ui/screens/ReviewSettlement.test.tsx:1
src/ui/screens/ExpirationForm.test.tsx:1
src/ui/screens/ReviewExpiration.test.tsx:1
src/ui/screens/PlanForm.test.tsx:6
src/ui/screens/confirmed-detail.test.ts:2
src/ui/screens/ReviewOwed.test.tsx:1
src/ui/screens/ActionForm.test.tsx:2
src/ui/screens/ReviewCards.test.tsx:3
src/ui/screens/PositionChangeForm.test.tsx:1
src/coordinators/trade-workflows/confirm-plan-options.test.ts:2
src/coordinators/trade-workflows/record-position-change-options.test.ts:2
src/coordinators/trade-workflows/trade-workflows.test.ts:2
src/coordinators/trade-workflows/record-expiration-reason.test.ts:1
src/coordinators/trade-workflows/counter-conflict.test.ts:1
src/coordinators/trade-workflows/record-position-change.test.ts:1
src/coordinators/daily-review/day.test.ts:2
src/coordinators/daily-review/reflections.test.ts:1
src/coordinators/daily-review/decisions.test.ts:1
src/coordinators/daily-review/order.test.ts:2
src/coordinators/daily-review/replay-strip.test.ts:1
src/coordinators/daily-review/settlement.test.ts:8
src/coordinators/daily-review/settle-later.test.ts:3
src/coordinators/trade-views/option-views.test.ts:5
src/coordinators/trade-views/trade-views.test.ts:2
src/coordinators/trade-views/closed-views.test.ts:1
src/coordinators/daily-review/card-kinds.test.ts:2
src/coordinators/trade-views/replay-trade.test.ts:3
src/coordinators/trade-views/columns.test.ts:1
src/coordinators/trade-views/trade-summary.test.ts:1
src/coordinators/trade-views/provisional.test.ts:2
src/coordinators/trade-views/open-views.test.ts:1
src/coordinators/valuation/option-attention.test.ts:5
src/persistence/schema-v7.test.ts:1
src/modules/trade-record/trade-record.test.ts:4
src/modules/trade-record/option-record.test.ts:3
src/modules/trade-record/position-change.test.ts:1
src/domain/trade-analysis/key-moments.test.ts:2
src/domain/trade-analysis/evaluate.test.ts:1
src/domain/trade-analysis/trade-analysis.test.ts:6
src/domain/trade-analysis/plan-option.test.ts:12
src/domain/trade-analysis/payoff.test.ts:5
```

Notes on the last command (unit tests that **build** `legs:`): it counts command/record/view builders alike; the trade-record and domain/trade-analysis hits build stored Plans (allowed under section 3.9). The "OwedReflection.legs" row in section 6 likewise includes stored-Plan hits in modules/trade-record and domain/trade-analysis.

### 7.5 The walker behind Tables 1 to 4
```
// Run in a JS context with J[f] = JSON.parse(expected-views.json) for each of the 18 folders in tests/fixtures.
// Counts each generalized path (array indices as []) whose last key is in KEYS; Tables 1 to 4 read these counts.
const KEYS = new Set(['legs','planColumn','terms','optionSide','expiration','contractExpiration','observation','coverage','staleContext','coveredSubtotal','mark','underlyingMark','underlyingMarkResolution','provisional','current','markValued','prices','pricesAt','evaluation','summary','plan','sessionsLeft','markResolution','frame','underlyingFrame']);
const counts = {}; // path -> fixture -> n
for (const f of fixtures) {
  const walk = (o, p) => {
    if (Array.isArray(o)) o.forEach((x) => walk(x, p + '[]'));
    else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) {
      const np = p + '.' + k;
      if (KEYS.has(k)) { (counts[np] ??= {})[f] = (counts[np][f] ?? 0) + 1; }
      walk(v, np);
    }
  };
  walk(J[f], '');
}
// Table 1 leg items: details[].plan.legs.length summed; reviewTrades[].replay.planColumn.terms.legs.length summed;
// reviewTrades[].reflections[] with a legs key counted. Table 3's provisional column: JSON.stringify(J[f]).split('"provisional":').length - 1 (same for markValued, pricesAt).
// Table 4's variants: every object under a key "summary" with a "kind", as kind:keys.
```
