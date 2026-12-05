# D11 — Automatic closing prices (Pricing Provider): task breakdown

Definition: `plan/implementation-plan.md`, "D11 — Automatic closing prices (Pricing Provider)" (decisions 13, 14, 15, 24, 38, 124 and 142). Sources: the provider check (`evidence/D11/provider-check.md`, 2026-11-26), the user's settled points in `plan/D11-drafting-handoff.md` (section 4), and the proposed spec changes (`plan/D11-spec-changes.md`). Drafted on `claude-opus-5.5` at `2a3fc568`, after D9.5 closed (tag `claude-opus-5.5-d9.5`) and plan revision 133.

Status: **Agreed 2026-11-28** (decision 144, plan revision 134). Every question in section 11 is answered (U5 through U11), the words W157 through W180 are approved, and the spec text in `plan/D11-spec-changes.md` is made in `specs/`. Numbering continues from D9.5: P180, A329, W157, and decision 144; D11 used P180 through P188, A329 through A347 and W157 through W180.

**Checked against all of `specs/`, 2026-11-28.**
- **Read in full by the drafting session:** Market Data, Daily Review, the overview, the delivery contract, the UI contract, Workspace, Trade Views and Reporting, the glossary, Trade Analysis, ADR 0007, and the acceptance scenarios D11 names.
- **Swept by a subagent** for constraints on this work: the rest of `specs/` (Trade Record, Trade Workflows, the Journal, Performance Analysis, the Reference Catalog, the other ten ADRs, the README, the evaluation folder and the acceptance contract in full). What bears on D11 is cited where it applies.

Three results of the read:
- **The intraday rule is a spec change.** Nothing in `specs/` names a price during the session, and a Mark is "one saved price observation". The proposal (18 items) adds the term Provisional Price: fetched when the trader asks, held in memory only, never a Mark, and used only for figures labelled provisional on the Open list and Trade page. It also adds the rule that a fetched price becomes a Mark only when the provider stamps it at or after the close.
- **"Final" needs no new stored state.** Market Data already refuses a Manual Mark for a session that has not completed (`SessionNotCompleted`, `market-data.ts:447`). A session completes 30 minutes after its close (`BUFFER_MINUTES`, `session-policy/rules.ts:6`), so the Review for a session opens at 16:30 ET (13:30 on an early close). That is 15 minutes after the Starter plan's delayed option prices are in. Every stored Mark is therefore already for a completed session.
- **`DailyReview.open` does not call `recover` today.** It reads frames and gaps through a read session (`daily-review.ts:554-575`); `recover` is wired only into the facade (`app/compose.ts:127`). D11 makes `open` run recovery after it derives the eligible Trades' needs and before it values them, as the spec's sequence diagram orders it. That changes its pinned request counts (section 1.6, R1).

The spec map was retagged when this breakdown was drafted (section 3), and `plan/spec-reading/D11.md` is regenerated from it.

**In the trader's words.**
- **Marks arrive by themselves.** Open the Review after the close and the day's Marks for your stocks and options are already filled in from Marketdata.app, with the day's high and low for stocks. Only what the provider couldn't supply is left to type.
- **Your price always wins.** Type over a fetched Mark and yours stays, even if a later fetch says otherwise. Each price says where it came from.
- **During the day you see where things stand, when you ask.** The Open list and the Trade page show figures from the last Mark. Press "Get latest prices" and they show P&L, risk and Stop and Target status from the latest prices instead, labelled provisional with their time. Nothing is recorded from them: the day's Mark is the price at the close.
- **Your API key stays private.** You enter it once on a Price data page. It never appears again, is never in a backup, and after a Restore you enter it again.
- **The Replay draws real daily ranges** as candles where a Daily Bar exists.

---

## 1. Decisions and assumptions

### 1.1 The user's decisions

Settled by the user before drafting (`plan/D11-drafting-handoff.md`, section 4). Recorded here so agreement carries them into the plan; they are not asked again.

| # | Decision (the user) |
|---|---|
| U1 | **Order and scope** (decision 142, 2026-11-27). D11 runs after D9.5 and before D10. It fetches Marks for stock and single options. D10's legs are single option Instruments, so they get fetched Marks from D10's start. |
| U2 | **The provider** (decisions 13, 14, 15). Marketdata.app, behind a replaceable adapter. Direct browser calls with the token in an `Authorization: Bearer` header work (CORS allows any origin). The Starter plan was bought on 2026-11-26: options 15 minutes delayed, 10,000 requests a day. Status 203 (cached or delayed) counts as success. Integration tests use a disclosed local HTTP emulator, plus an optional live smoke test with the real key. |
| U3 | **Intraday Marks** (agreed 2026-11-27; becomes decision 144; narrowed by U5 and U6: no timer, and a Provisional Price, not a Mark). The session's Mark is the latest price fetched. It is refreshed during the session and is provisional until a quote stamped at the close; then it is final. A provisional Mark is never final: anything entered or fetched during the session is provisional and is overwritten until the session ends. The final Mark is then recorded, from the automatic fetch after the close or from a manual override in the Review. Screens may show provisional Marks. Anything that records history, counts sessions or completes a Review uses final Marks only. The Review for a session opens only once its Marks are final. |
| U4 | **D11 is automated Mark retrieval only.** The D9.5 retrospective's process changes were made beforehand (revision 133), so no process work rides along. |
| U5 | **Provisional figures** (agreed 2026-11-28, Q1). Provisional Prices value the Open list and the Trade page: P&L, risk and reward, and Stop and Target status, labelled provisional with the prices' time. An Instrument with no current price is valued and shown from its latest Mark (the user, 2026-11-28). A Stop or Target crossed at a Provisional Price shows as crossed, labelled provisional, and records nothing. Everything that records history, counts sessions or completes a Review uses final Marks only. The spec choices 1 to 4 are taken as recommended, with Choice 3 (memory only) kept. |
| U6 | **Fetched only on request** (agreed 2026-11-28, Q2). Screens use the last final Mark by default. The trader presses "Get latest prices" when they want a current price: on the Open list it fetches every held Instrument, on a Trade page that Trade's. Nothing refreshes on a timer. |
| U7 | **An option's Mark is the mid** (agreed 2026-11-28, Q3): the provider's `mid` at the close. With no bid or no ask, no Mark is saved and the trader types it. |
| U8 | **A fetched Mark is not slip-checked** (agreed 2026-11-28, Q4). Typed Marks keep D9.5's check. |
| U9 | **Candles** (agreed 2026-11-28, Q5). The Replay draws a candle for each stock session with a Bar. Price History's table shows only the Mark; a Bar session's high and low appear when the trader hovers over it. The Review shows no candles. |
| U10 | **The Price data page** (agreed 2026-11-28, Q6). The key is entered on a "Price data" page, in the wide sidebar and from the About page on narrow screens, as Backup is placed (D8's P106). |
| U11 | **A candles switch on the Replay** (the user, 2026-11-28). The trader can turn candles off, which draws every session as a point on its Mark, and on again. It starts on each time the Replay opens and is not remembered (no preference store exists before D23's Settings). The data table is unchanged. |

How the breakdown carries out U3. Each point is in the agreed spec text.
- **The name.** The provisional price is named a Provisional Price, not a Mark (spec Choice 1), because the glossary's Mark is saved.
- **Where it lives.** It is held in memory only (spec Choice 3).
- **"Refreshed during the session".** U6 narrows this: a price is fetched only when the trader asks, never on a timer.
- **No manual entry during the session.** "Entered during the session" does not arise: a Manual Mark for a session in progress stays refused, as today (question Q1).
- **"Opens only once final".** The Review opens, as today, once the session completes, which is 15 minutes after the delayed closing prices are in. A price the provider has not supplied by then is a Manual task, not a reason to hold the Review closed (spec Choice 4).

### 1.2 Decisions of this breakdown (recorded by decision 144 when agreed)

Each stands unless the user objects. None touches a spec rule or a user decision; those are questions (section 11).

| # | Decision |
|---|---|
| P180 | **Two parts** (section 1.5), each ending in a gate. Part A leaves the schema, the backup version and the credential store in their final shape, so Part B adds no durable change. |
| P181 | **One port operation.** `fetchClosingObservations` returns every observation with its provider time stamp. Market Data decides whether an observation is a closing one (stamped at or after its session's close) or a Provisional Price (spec item 1, Choice 2). |
| P182 | **`DailyReview.open` runs `recover` between deriving and valuing.** Today `assemble` opens its read session first and values each Trade inside `eligibleTrades` (`daily-review.ts:557-570`), so the Instruments are known only after frames are read. T11.13 splits it into three steps:<br>1. select the Trades open at the cutoff and derive their exact observation requirements, through Trade Record and Trade Analysis only;<br>2. run `recover` for those Instruments, in its own commit;<br>3. open the read session and value.<br>This is the order the Daily Review spec's `open` diagram gives (derive, recover, evaluate). The read session then reads what recovery saved, so the Review's binding holds the fetched Marks. With no provider enabled, step 2 is skipped after one configuration read. |
| P183 | **The deliberate Manual override is installed** (`OverrideManualValuation`, today refused as `VariantNotInstalled`, `market-data.ts:1030`). In the Marks grid, typing over a fetched Mark of the Review Date saves an override. A correction with a reason stays `CorrectMark`. AC-MARK-002's "history identifies the override/correction meaning" rests on the two being distinct. |
| P184 | **`SaveReviewMarks` accepts the override as a prepared entry** (`MarketDataPrepareIntention` gains `OverrideManualValuation`), so one Save Marks still commits once (R3). |
| P185 | **A Mark's source is said in one form everywhere it shows:** "Manual · saved Oct 14 5:00 PM" (today's W33) or "Pricing provider · close of Oct 14" (W167). The places are Price History, the Replay's session cards and the Marks grid's cell title. |
| P186 | **AC-BACK-001 and AC-REST-001 stay cumulative.** D11 adds the credential canary and the provider non-contact proof (the D8 breakdown's raised item 3), and Daily Bars and the provider configuration join the round trip. |
| P187 | **Adapters are found at build time** through `import.meta.glob('/src/adapters/pricing/*/index.ts', { eager: true })` in `src/adapters/pricing/registry.ts`. Adding an adapter folder changes nothing else (decision 14). An ESLint `no-restricted-imports` rule in `eslint.deps.config.js` keeps every other folder from importing an adapter folder directly. |
| P188 | **The browser suite reaches the emulator through a faults-build hook only.** A `providerBase` override is read in the faults build and is absent from the production build, where `verify:no-fault-hooks` checks for it. The Node integration suite passes the emulator's address to the adapter factory directly. |

### 1.3 Amendments to other plan sections

Made with revisions 134 and 135.
- **The D11 section:**
  - "Introduces" gains Provisional Prices through `recover` with a `Current` context, and the `OverrideManualValuation` save intention (the plan's raised item 6 for D11, "AC-MARK-002 needs the deliberate Manual valuation override").
  - "Durable representation" names schema 8, backup content version 8, and the separate credential database (A334).
  - The acceptance list gains AC-MARK-007 (full in D11).
  - "AC-BACK-001 — full" becomes "cumulative" (P186), and AC-REST-001 is added as cumulative.
- **Decision 24** ("D11's provider fills Marks when the Review opens") stands. P182 is how it is done.
- **Decision 124's table** (D9.5, "Later deliverables this touches"): the D11 row's "Whether a fetched Mark is slip-checked; candles" gets its answers (Q4, Q5).
- **The deliverable summary row** for D11 names its breakdown file.
- **The acceptance matrix:** the D11 rows (section 12) replace the deliverable-level placeholders.
- **"Parallelism", shared resource 9** (the Pricing Provider port types and adapter descriptor) gets its owner: T11.2.

### 1.4 Working assumptions

Each holds unless a question in section 11 changes it. The question each depends on is named.

| # | Assumption |
|---|---|
| A329 | **An option's closing Mark is the provider's `mid` at the close** (Q3). With no bid or no ask there is no mid: no Mark is saved, the key stays a Manual task, and a `NoQuote` diagnostic names it. The provider's docs call `mid` "the mark price". |
| A330 | **A stock's or Underlying's closing Mark is its Daily Bar's close.** On an empty key the Bar's close seeds the provider Mark; on a provider-sourced key a changed close appends a refresh revision; on a Manual key the Bar is stored and the Mark is untouched (Market Data, "Automatic recovery"). An option has no Daily Bar: the provider's docs list no option candles. |
| A331 | **Provisional Prices are a separate path inside `recover`.** With a `Current` context during a regular session that has not closed, `recover` asks the provider only for the latest price of each Instrument given (U6: only when the trader presses "Get latest prices"). It does no gap recovery, saves nothing, and returns the prices as `provisional`. Because it writes nothing it also runs in a read-only Workspace. The prices are held in a `Map` inside `createMarketData` and carried on `Current` read sessions' frames as `provisional`, outside the evidence binding and the digest (spec item 4). No fetch runs after the close; the held prices are dropped when the session completes, so the figures don't fall back to the previous Mark in the half hour before the Review opens. A reload drops them too. No Market Data operation is added. |
| A332 | **The closing stamp.** An option quote is a closing observation for date D when its `updated` stamp is at or after D's close. A daily candle carries only its date, with no time stamp. It is accepted as D's Daily Bar only once D's session has completed by the clock, because a candle fetched during the session is partial. A Mark seeded from it gets D's close instant as its `observedAt`. A quote stamped before the close is never saved (spec item 3), and a `NotPublished` diagnostic names it. |
| A333 | **The adapter descriptor** carries `providerId` (`marketdata-app`), `label` ("Marketdata.app"), `credentialFields` (one: `apiKey`), `supports` (`Stock`, `Option`), `bounds` (`maxInstrumentsPerRequest`, `maxSessionsPerRequest`, `maxRequestsPerRecovery` 200) and `baseUrl`. The configuration page is drawn from it (decision 14). |
| A334 | **The credential lives in a database of its own**, `tj-credentials` (version 1, one `credentials` store keyed by `providerId`). It is neither the root database nor a Workspace database:<br>- No existing database's version moves; `ROOT_VERSION` and `WORKSPACE_VERSION` stay 1.<br>- No migration candidate copies it (a candidate copies a Workspace database), so the key survives a schema upgrade.<br>- The export never reads it, so the key never reaches a backup.<br>- `applyPreparedRestore` deletes every credential **before** its replacement transaction. A Restore that then fails leaves the Workspace unchanged and Price data in Needs Setup, which fails safe: the key is gone, never stale. After a successful Restore the configuration is Needs Setup (Workspace, "Restore").<br>- The facade never returns the key: `getProviderConfiguration` says only whether one is saved. |
| A335 | **Schema 8:** `ObservationRecord` gains `bars: BarRevision[]` and `effectiveBarId`. `MarkRevision.source` becomes `'Manual' \| { provider: ProviderId }`, and `intention` gains `ProviderInitial`, `ProviderRefresh` and `ManualOverride`. A provider revision's `observedAt` is the provider's stamp. A new authoritative store, `providerConfig`, holds the configuration's revision chain with no secret. The v7 to v8 transform adds empty `bars` and creates the store. The backup content version becomes 8, and Restore reads schemas 3 through 8 (decision 114). |
| A336 | **Recovery's bounds** (the plan's 10,000 a day are credits; the docs charge 1 credit a symbol for a quote and 1 per 1,000 candles). Gaps are compressed into spans of at most `maxSessionsPerRequest` sessions per Instrument. Stocks use one candles call a span; options use one quotes call a span with `from` and `to`. One recovery makes at most `maxRequestsPerRecovery` requests and reports the rest as `Partial`. A routine day costs one request per Instrument. |
| A337 | **Recovery's commit binds each key's revision** (ADR 0011), so a Manual Mark saved meanwhile wins and the provider's observation for that key is dropped. When the Workspace is not Writable, recovery with a `Review` context fetches nothing and reports `NotWritable` (ADR 0008; AC-DEL-006). The Provisional Price path (A331) writes nothing and is not affected. |
| A338 | **The emulator** is `tests/support/marketdata-emulator/`: a Node HTTP server on an operating-system-assigned port (`listen(0)`), never 5175 and never a fixed port. It serves `/v1/stocks/candles/D/{symbol}/` (one symbol a request), `/v1/options/quotes/{optionSymbol}/` (one contract a request, with `date`, `from` and `to`) and `/v1/stocks/quotes/?symbols=` (the bulk stock quote; the docs list no bulk option quote) from scripted state. It returns 200 and 203 bodies, 404 `no_data`, 429 with the docs' body, 401, a dropped connection, and per-request call logs. The browser calls it from another origin with an `Authorization` header, so it answers the CORS preflight (`OPTIONS`) as the provider check recorded: `Access-Control-Allow-Origin: *`, with `authorization` among the allowed headers. It is disclosed test infrastructure (decision 15; planning protocol, Phase 3) and the browser reaches it through P188's hook. |
| A339 | **Diagnostics are transient** and appear only in `recover`'s and `open`'s results: `NotConfigured`, `NeedsSetup`, `NotWritable`, `Unreachable`, `RateLimited`, `Unauthorized`, `Partial`, `Unsupported`, `NotPublished` and `NoQuote`. None is stored (AC-MARK-005). |
| A340 | **A fetched Mark is not slip-checked** (Q4). The slip check catches typing slips. A fetched Mark is shown with its source and can be overridden. |
| A341 | **The "Get latest prices" button** (U6). On the Open list it fetches every held Instrument and the Underlying of every held option; on a Trade page, that Trade's. It is enabled during a regular session with a provider Enabled and the device online, and disabled with its reason otherwise (W174 outside a session, W175 without a provider; offline words recorded in `new-words.md`). It is disabled while a fetch runs. Each press costs about 1 credit an Instrument (one bulk request for the stocks, one request a contract), so most days use only the closing fetch, about 50 credits at 50 held Instruments. |
| A342 | **The configuration lives on a "Price data" page**, in the wide sidebar and from the About page on narrow screens, as Backup does (D8's P106) (Q6). The Settings page stays D23's. |
| A343 | **The live smoke test** is `npm run smoke:provider`. It reads `MARKETDATA_TOKEN` from `.env.local` as the provider check's script does, never prints it, and is skipped without it. It is in no suite and no gate. |
| A344 | **The Review shows no candles** (U9, Q5). The Replay draws a candle for a Bar session. Price History's table is unchanged: a Bar session's high and low join the Mark cell's existing hover text and its screen-reader label (W179). A phone has no hover, so there the Replay's candles show them. |
| A345 | **Provider behaviour inferred, not verified.** The provider check (2026-11-26) and the public docs (read 2026-11-28) do not settle four points:<br>- that `/v1/options/quotes/` with `from` and `to` returns one row a session;<br>- that the session's option quotes are in by 16:30 ET on the Starter plan (16:15 is inferred from "15 minutes delayed");<br>- what `updated` and `mid` show for a contract with no quote at the bell;<br>- how a daily candle fetched during the session looks.<br>T11.2.5 records the real responses before the emulator is written (decision 145: from completed sessions, at once; the second point is dropped and the fourth optional). If a point fails, the affected task's cases change before it starts, and a spec point goes back to the user. |
| A346 | **The provisional valuation** (U5; spec items 16 and 17). `valueTrade` (`src/coordinators/valuation/value-trade.ts`) gains a `provisional` option. It builds the frame from each required Instrument's Provisional Price, dated the as-of exchange date. An Instrument with no Provisional Price (the provider had none, or it was not asked) uses its latest eligible Mark, the Expected Mark Date's, as the Mark-based valuation would, and the screen names it (W178). An Instrument with neither is Missing, its older Mark only Stale context, and that figure is Unavailable with the covered subtotal shown, as today. It then calls `derive` and `evaluate` unchanged. Trade Analysis's code is not changed. **Per Trade:** Trade Views values a Trade (an Open row, or Trade Detail) provisionally when Market Data holds a Provisional Price for at least one of its Instruments, labelled with the oldest of those prices' times; a Trade with none keeps its Mark-based figures and no label. So after a press on one Trade page, the Open list shows that Trade's row provisional and every other row as before. The returned Deviations are never recorded (Trade Views: "Reads never record a Deviation"). |
| A347 | **The Open list keeps its order.** The default Open order stays the attention order at the current Expected Mark Date (Trade Views, `browseTrades`), so rows don't move when prices arrive. A row whose Stop or Target is crossed at a Provisional Price shows it, labelled, where it stands. **Amended by decision 148 (revision 141):** from the D10 prefactor's T10P.20 the Open list's order follows the valuation it shows, Provisional Prices included (decision 147, Q2), so rows can move when prices arrive; the line under "Open Trades" reads "In the Review's order, at the latest prices" while any row is provisional (W186). |

### 1.5 Size check and the split

The task graph has 39 tasks. It holds a schema change that reaches every layer (domain, persistence, coordinators and UI), and section 11 has seven questions. All three pass the limits (25 tasks; every layer; five questions), so a split is proposed (P180).

| Part | Stories | Tasks | Ends with |
|---|---|---|---|
| **A. Closing prices** | 1, 2, 3 | T11.1, T11.2, T11.2.5, T11.3, T11.4, T11.5, T11.6, T11.6.1, T11.6.2, T11.7, T11.8, T11.9, T11.10, T11.11, T11.12, T11.13, T11.14, T11.15, T11.16, T11.17, T11.18, T11.19, T11.20, T11.21, T11.22, T11.23 (26) | A light gate: the cumulative suites and a browser critic. |
| **B. During the day, and candles** | 1 (Provisional Prices), and the Replay's candles | T11.24, T11.25, T11.26, T11.27, T11.28, T11.29, T11.30, T11.31, T11.32, T11.33, T11.34, T11.35, T11.36 (13) | The full gate: fixtures frozen, capacity, benchmark, critic. |

**What Part A leaves unfinished, and why that is acceptable.**
- Closing Marks and Daily Bars arrive when the Review opens, Manual Marks win, the override and the source show, and the key is entered and kept out of every backup.
- During the session the screens show only the last completed session's Marks, as today.
- Daily Bars are stored but drawn as close-only points: the Replay and Price History don't show a range yet.

Nothing recorded in this state is wrong or lost. Part A carries the whole durable change (schema 8, backup version 8, the credential database), so Part B changes no stored shape.

**An exception to the light first gate.** The drafting guide gives a first part no capacity or fixture-freeze task. Two checks in every suite run key on `SCHEMA_VERSION`: `verify:fixtures` wants `workspace-v<SCHEMA_VERSION>` (`tools/verify-fixtures.ts:61`, decision 112), and `verify:capacity` fails at a new schema until the basis is re-measured. So the moment T11.6 moves the schema to 8, both fail until a v8 fixture exists and the basis is measured. As D7S's first part did (T7S.2, T7S.13), Part A runs both straight after T11.6:
- T11.6.1 re-measures the capacity basis;
- T11.6.2 freezes `workspace-v8` and `backup-v8` from the commands that exist then (Manual Marks, acknowledgments).

The provider content (fetched Marks, Bars, an override, a configuration, a credential canary) is frozen once more in Part B's tail as `workspace-v8-provider` and `backup-v8-provider`, as `workspace-v7-seed6` was a second fixture at one schema. The benchmark still runs only at the final gate.

**Rejected.**
- One breakdown with a checkpoint critic: 39 tasks before any gate.
- A split with the schema change in Part B: Part A would then store nothing new, and so could not fetch.

### 1.6 Lookups

Run on `2a3fc568` over `e2e/`, `tests/`, `src/` and `tools/`. Each row is a count of files and matching lines; the commands are in the appendix. Each task reruns its rows at its own commit and changes only the expectations those rows name. Where a pattern is broad the count over-reads; the task narrows it and records the narrowed list.

**Texts** (a screen string that changes).

| ID | Old string | Found | Becomes | Task |
|---|---|---|---|---|
| X1 | "Manual · saved" (Price History's source line, W33) | 3 files, 14 hits (`e2e/d8p/history.spec.ts`, `e2e/d8r/history.spec.ts`, `src/ui/cockpit/drawers/price-history.props.test.tsx`) | unchanged for a Manual Mark; W167 for a fetched one | T11.18 |
| X2 | The Marks step's helper lines (`MarksStep.tsx:33-37`, `:626-633`) | 1 file, 6 strings | unchanged; the diagnostic line W158, W159, W160 or W171 is added above the grid | T11.17 |
| X3 | `expectMark(page, …, 'Manual')` and `checkSavedRow(…, 'Manual')` (`e2e/d4/support.ts:363-451`) | 9 files, 14 hits | unchanged: no provider is configured in those specs | none |

**Shapes** (a type or stored shape whose every reader changes).

| ID | Shape | Found | Change | Task |
|---|---|---|---|---|
| S1 | `source: 'Manual'` as a type or literal (`MarkRevision`, `FrameMark`, `SeriesPoint`, `ReplayMarkResolution`, test builders) | 58 files, 117 hits | the union of A335; a test that builds a Manual Mark keeps `'Manual'` | T11.6, T11.12 |
| S2 | `"source":"Manual"` in frozen fixtures | 14 files, 488 hits (`tests/fixtures/workspace-v3` … `backup-v7-seed6`) | dumps unchanged (a frozen dump is never edited); expected views change only if the view's shape does (A335 keeps `'Manual'` as the string) | T11.6 |
| S3 | `effectiveMarkId`, `effectiveAcknowledgmentId` (every reader of `ObservationRecord`) | 26 files, 164 hits | gains `bars` and `effectiveBarId`; a strict record expectation that fails only because they appear gets exactly those fields | T11.6 |
| S4 | `RecoverDiagnostic`, `NotConfigured` | 4 files, 12 hits | A339's union; `NotConfigured` only when no provider is configured | T11.10 |
| S5 | The capability rows `MarketData.save`, `MarketData.query`, `MarketData.recover` (`src/coordinators/workspace/capabilities.ts:94-97`, `src/app/routes.ts:40-66`) | 2 files, 8 hits | gain D11's variants (`configureProvider`, `getProviderConfiguration`, `OverrideManualValuation`, `Provider`, `Provisional`) and the adapter list | T11.20, T11.31 |

**Reads** (a pinned request count that changes).

| ID | Pin | Today | Change | Task |
|---|---|---|---|---|
| R1 | Full tallies of `open`: `tests/integration/d9/query-count.test.ts`, `d9ar/query-count.test.ts`, `d9r2/query-count.test.ts`, `d95/query-count.test.ts`, `d7/query-count.test.ts`, and the filtered lists in `d4`, `d5`, `d5r`, `d6` and `d7sp/review-query-count.test.ts` | no `recover` call | plus one `providerConfig` read; with a provider configured, recovery's own snapshot (one `observations` range read an Instrument, as `recover.test.ts:69` pins) and one commit | T11.13 |
| R2 | `tests/integration/d7sp/review-query-count.test.ts:45` and `src/modules/market-data/recover.test.ts:69`: `recover`'s reads | one snapshot | plus one `providerConfig` read; no other change with no provider | T11.10 |
| R3 | `d5r/query-count.test.ts`, `d9r2/save-many.test.ts`, `d95/save-marks-page.test.ts`: `SaveReviewMarks` in one snapshot and one commit | holds | must still hold with an override entry | T11.11 |
| R4 | `tests/integration/d2/query-count.test.ts`, `d7/open-list-query-count.test.ts`, `d8r/query-count.test.ts`: `browseTrades` and `getTradeDetail` | hold | unchanged in Part A; in Part B the provisional valuation adds no stored read (the prices are in memory, and the derived state is reused) | T11.25 |
| R5 | `tests/integration/d8p/replay-query-count.test.ts`: `replayTrade` | one series read an Instrument | unchanged: Bars are on the same record | T11.28 |

Every file that calls `countRequests` (37 files, 138 hits) is listed in the appendix. T11.10 and T11.13 run every one of them. A tally may differ only by the reads named above, and each difference is recorded.

**Names** (a name replaced at every use).

| ID | Name | Uses | Change | Task |
|---|---|---|---|---|
| N1 | `SCHEMA_VERSION`, "schemas 3 through 7", `workspace-v7`, `backup-v7` | 62 files, 180 hits (appendix) | `SCHEMA_VERSION` becomes 8; a test naming 7 on purpose (an older fixture) keeps it; tools gain the v8 folders | T11.6, T11.32 |
| N2 | `tj-credentials` (new; A334) | 0 hits | a new name; `ROOT_VERSION`, `tj-root` (48 files, 167 hits) are deliberately untouched | T11.7 |
| N3 | `status.sh`, `tdd.sh`, `full-suite.sh` evidence folders | `.claude/scripts/` | `D11` maps to `evidence/D11` and `e2e/d11` with no rule change (no dot, no hyphen); T11.1 checks it | T11.1 |

### 1.7 Words

New screen words, numbered from W157, approved 2026-11-28 (W180 with the candles switch). No word names a provider (the user, 2026-11-28): screens say "pricing provider", so a second adapter changes no screen. Only the Price data page's provider choice shows an adapter's name, from its descriptor's display name (data, not a screen word). Each task may shorten a word it shows and records the before and after (D9's P137).

| # | Where | Words |
|---|---|---|
| W157 | Open list and Trade page, one line above figures valued from Provisional Prices, and as an Instrument's price | "Prices at 2:15 PM · provisional"; "$57.80 at 2:15 PM · provisional" |
| W158 | Review, provider unreachable | "Couldn't reach the pricing provider. Type the Marks." |
| W159 | Review, some Marks not published yet | "Some Marks aren't published yet. Type them, or reopen later." |
| W160 | Review, daily limit used up | "The pricing provider's daily limit is used up. Type the Marks." |
| W161 | Price data page, title and sidebar entry | "Price data" |
| W162 | Price data, Disabled | "Not connected. Marks are typed by hand." |
| W163 | Price data, Enabled | "Connected · key saved" |
| W164 | Price data, Needs Setup | "Needs your API key again" |
| W165 | Price data, the field and buttons | "API key", "Save key", "Replace key", "Disconnect" |
| W166 | Price data, under the field | "Stays on this device. Never shown again or backed up." |
| W167 | Source of a fetched Mark (the session it closed, from `observedAt`) | "Pricing provider · close of Oct 14" |
| W168 | Restore preview | "Price data needs your API key again after the Restore." |
| W169 | Marks grid, editing a fetched Review Date Mark | "Your price replaces the pricing provider's for this day." |
| W170 | Marks step, the day's Marks all fetched | "All Marks fetched." |
| W171 | Marks step, the key was refused | "The pricing provider refused the API key. Check it on Price data." |
| W172 | Price data, after Disconnect | "Disconnected. Key removed." |
| W173 | Open list and Trade page, the button | "Get latest prices" |
| W174 | The button disabled, outside a regular session or after the close | "Available while the market is open." |
| W175 | The button disabled, no provider or Needs Setup | "Connect Price data first." (a link to Price data) |
| W176 | After a press, the provider could not be reached | "Couldn't get prices. Try again later." |
| W177 | After a press, the day's credits are used up | "Daily limit used up. Resets 9:30 AM." |
| W178 | After a press, beside the price of an Instrument with no current price, in place of W157's price form | "mark as of Nov 27" |
| W179 | Price History, a Bar session's Mark cell, hover text and screen-reader label after the source | "H 58.40 L 56.90" |
| W180 | Replay, the switch for candles | "Candles" |
| W181 | Price data, the setup changed elsewhere (conflict) | "Price data changed elsewhere. This is how it stands now." |
| W182 | Price data, the setup saved but the key not | "The key was not saved." |
| W183 | Price data, the setup changed but the key not removed | "The key was not removed." |
| W184 | Price data, saving with an empty key | "Enter your API key." |
| W185 | Price data, saving for a provider not installed | "This pricing provider is not installed." |

---

## 2. Boundaries

- **In:** the Pricing Provider port and the Marketdata.app adapter; the emulator and the conformance suite; recovery of closing Marks and Daily Bars when the Review opens; Manual precedence and the override; provider provenance; provider configuration with a write-only key; schema 8, backup version 8 and the credential store; Provisional Prices fetched on request, and the Open list and Trade page valued from them, labelled provisional; candles in the Replay, with a switch, and a Bar session's high and low in Price History's hover text.
- **Out:** spreads (D10, whose legs then get fetched Marks: U1); Stop Discipline from Bars (D12, AC-MARK-006's remainder); correcting an earlier Mark with its effect shown (D19); the Settings page (D23); a provisional figure anywhere but the Open list and the Trade page (the Review, the Replay, Price History, reports; spec item 4); a second adapter; a server-side proxy (decision 15).
- **Never:** the key printed, logged, copied, exported or returned; a provider call from Restore; a fixed port other than 5175 for the app; a push.

## 3. Reading

For the implementing session (decision 45): `plan/spec-reading/D11.md`, this breakdown in full, and from the plan the rules, decisions 13, 14, 15, 24, 38, 124, 142, 143 and 144, and the D11 section. From earlier breakdowns:
- **D4:** the session policy and `recover`'s decisions.
- **D8:** the backup sections, I8.3's secrets scan, and Restore's accepted schemas.
- **D9R2 and D9.5:** the Marks grid and the Marks step.
- **D9:** the replay chart.

Read the decisions, boundaries and structural tasks of each, not its behavioral task text.

**Spec map retag** (done with this draft). The retag was checked both ways.
- **Entries that already carried D11** were confirmed against this breakdown: Market Data S121 through S128; Daily Review's contract, `open` and completion (S089, S091, S096); the walkthroughs S143 and S145; `replayTrade` (S190); Restore's `applyPreparedRestore` (S222); the glossary's market observations (S251); ADR 0007 (S085); AC-REV-002, AC-REV-005 and AC-MARK-001 through AC-MARK-006 (S039, S042, S044 through S049). The core entries need no tag: the UI contract, the delivery contract, Workspace's backup, the overview, AC-BACK-001, AC-REST-001 and AC-DEL-001.
- **Untagged entries for the sections each task works in** were searched. Five gain D11: Daily Review's `save` (S094, for P184's override inside the Marks save); the UI contract's "Corrections and destructive actions" (S213, for T11.15's Restore preview); `browseTrades` and `getTradeDetail` (S188, S189, for Part B's provisional valuation); and Trade Analysis's `evaluate` (S167, spec item 16). Trade Analysis's `replay` (S169) stays untagged, because T11.28 does not touch it.

No tag is removed. `plan/spec-reading/D11.md` is regenerated (145 entries, 192,627 characters, after revision 134's spec changes), and no other reading list changed. AC-MARK-007 and the moved line ranges come with revision 134, when the agreed spec text is made.

## 4. Task graph

Levels are decision 122's: Full, Standard, Light. "Outside `src/ui/`" says whether the task changes code a screen does not own. The numbers are the run order. Each part's tasks run one at a time (section 9). A Q in the last column names the question in section 11 whose answer shaped the task; every one is answered.

### Part A. Closing prices (stories 1, 2, 3)

| Task | What | Level | Outside `src/ui/` | Blocked by | Question |
|---|---|---|---|---|---|
| T11.1 | Tooling: `status.sh`, `tdd.sh` and `full-suite.sh` map D11 | Light | yes (scripts) | — | — |
| T11.2 | The Pricing Provider port types, the adapter descriptor, the registry | Full | yes | — | — |
| T11.2.5 | Live recording of the provider's responses on a trading day | Light | yes (`evidence/`) | — | — |
| T11.3 | The Marketdata.app emulator | Standard | yes (`tests/`) | T11.2, T11.2.5 | — |
| T11.4 | The Marketdata.app adapter | Full | yes | T11.2, T11.3 | Q3 |
| T11.5 | The adapter conformance suite | Full | yes (`tests/`) | T11.4 | — |
| T11.6 | Schema 8: Daily Bars, provider provenance, the configuration store | Full | yes | — | — |
| T11.6.1 | Capacity basis re-measured at schema 8 | Standard | yes (`tools/`) | T11.6 | — |
| T11.6.2 | Fixtures frozen for schema 8 (Manual content) | Full | yes (`tests/`, `tools/`) | T11.6.1 | — |
| T11.7 | The credential store (its own database) | Full | yes | — | — |
| T11.8 | Market Data: `configureProvider` and `getProviderConfiguration` | Full | yes | T11.2, T11.6, T11.7 | — |
| T11.9 | Market Data: provider evidence, precedence and the closing stamp | Full | yes | T11.6 | — |
| T11.10 | Market Data: `recover` fetches from the provider | Full | yes | T11.4, T11.8, T11.9 | — |
| T11.11 | Market Data: the deliberate Manual override, in `save` and in a prepared entry | Full | yes | T11.6 | — |
| T11.12 | Frames, series and the replay view carry the source and the Bar | Full | yes | T11.6 | — |
| T11.13 | Daily Review `open` runs recovery first | Full | yes | T11.10, T11.12 | — |
| T11.14 | Backup and Restore: Bars, the configuration, no credential, version 8 | Full | yes | T11.6, T11.7, T11.8 | — |
| T11.15 | The Restore preview says the key is needed again | Standard | no | T11.14 | — |
| T11.16 | The Price data page | Full | no | T11.8 | Q6 |
| T11.17 | The Marks step with fetched Marks: source, override, diagnostics | Full | no | T11.11, T11.13 | Q4 |
| T11.18 | A Mark's source in Price History, the Replay and the grid | Standard | no | T11.12 | — |
| T11.19 | The live smoke test | Light | yes (`tools/`) | T11.4 | — |
| T11.20 | Capability variants and routes, Part A | Standard | yes | T11.8, T11.10, T11.11, T11.13, T11.16 | — |
| T11.21 | Integration suite, Part A | Standard | yes (`tests/`) | T11.14, T11.20 | — |
| T11.22 | Browser suite, Part A, at desktop and 375 wide | Standard | no (`e2e/`) | T11.15, T11.16, T11.17, T11.18, T11.20 | — |
| T11.23 | Part A gate (light) | Gate | — | T11.21, T11.22 | — |

### Part B. During the day, and candles (story 1's Provisional Prices; the Replay)

| Task | What | Level | Outside `src/ui/` | Blocked by | Question |
|---|---|---|---|---|---|
| T11.24 | Market Data: Provisional Prices through `recover` with a `Current` context | Full | yes | T11.23 | — |
| T11.25 | Trade Views: the provisional valuation of the Open list and Trade Detail | Full | yes | T11.24 | — |
| T11.26 | The Open list: "Get latest prices" and provisional figures | Standard | no | T11.25 | — |
| T11.27 | The Trade page: "Get latest prices" and provisional figures | Standard | no | T11.25 | — |
| T11.28 | The replay's sessions carry each Bar | Full | yes | T11.23 | Q5 |
| T11.29 | Candles in the Replay chart | Standard | no | T11.28 | Q5 |
| T11.30 | Price History's hover text gains a Bar's high and low | Standard | no | T11.28 | — |
| T11.31 | Capability variants and routes, Part B | Standard | yes | T11.24, T11.25, T11.28 | — |
| T11.32 | Fixtures frozen with provider content (`workspace-v8-provider`, `backup-v8-provider`) | Full | yes (`tests/`, `tools/`) | T11.31 | — |
| T11.33 | Benchmark generator with provider Marks and Bars | Standard | yes (`tools/`) | T11.32 | — |
| T11.34 | Integration suite, Part B | Standard | yes (`tests/`) | T11.31, T11.32 | — |
| T11.35 | Browser suite, Part B, at desktop and 375 wide | Standard | no (`e2e/`) | T11.26, T11.27, T11.29, T11.30, T11.31 | — |
| T11.36 | Final gate | Gate | — | T11.32, T11.33, T11.34, T11.35 | — |

## 5. Behavioral tasks

Each task lists its files, the cases in order (each adds behavior the earlier ones do not already require), and for a screen task its screen states (section 9's checklist) and the source field of every figure it shows.

### Part A

### T11.2 — The Pricing Provider port types, the adapter descriptor, the registry (Full)

Files: new `src/modules/market-data/provider/port.ts` (`PricingProvider`, `ProviderFetchRequest`, `ProviderObservation`, `ProviderDiagnostic`, `ProviderDescriptor`, `ProviderId`), new `src/adapters/pricing/registry.ts` and `registry.test.ts`; `eslint.deps.config.js` (P187).
1. it should list every adapter folder's descriptor, found at build time, in `providerId` order
2. it should refuse two adapters with the same `providerId`
3. it should create an adapter from its descriptor, a credential reader and a base URL, and never expose the credential on the adapter
4. it should fail the dependency lint when a file outside `src/adapters/pricing/` and the registry imports an adapter folder

### T11.4 — The Marketdata.app adapter (Full; Q3)

Files: new `src/adapters/pricing/marketdata-app/index.ts`, `symbols.ts`, `map.ts`, `adapter.test.ts` (run against the emulator, T11.3).
1. it should ask for a stock's Daily Bars over a span with one candles request, with the key in the `Authorization: Bearer` header and nowhere in the URL
2. it should return each candle as a Daily Bar for its trading date in the exchange's time zone, with open, high, low and close as exact decimals and no time stamp (A332)
3. it should treat 203 exactly as 200
4. it should ask for an option's end-of-day quotes over a span with one quotes request, using the unpadded OCC symbol of the Instrument key (decision 77)
5. it should return each quote's `mid` as the closing observation, stamped with its `updated` time (A329)
6. it should return no observation and a `NoQuote` diagnostic for a quote with no bid or no ask
7. it should map a 404 `no_data` to an `Unsupported` diagnostic for that Instrument, and keep the other Instruments' observations
8. it should map a 429 to `RateLimited`, a 401 or 403 to `Unauthorized`, and a dropped connection or a 5xx to `Unreachable`, with no observation and no exception
9. it should split a request larger than its descriptor's bounds into several, and stop at `maxRequestsPerRecovery` with `Partial`
10. it should put nothing of the key, the URL's query or the raw body into a diagnostic
11. it should ask for the latest stock quotes in one bulk request (`/v1/stocks/quotes/?symbols=`) and each option's latest quote in one request a contract, each with its `updated` stamp, for Provisional Prices (used from T11.24)

### T11.6 — Schema 8: Daily Bars, provider provenance, the configuration store (Full)

Files: `src/persistence/schema.ts` (`SCHEMA_VERSION` 8, `providerConfig` store), new `src/persistence/migrations/v7-to-v8.ts`, new `src/persistence/schema-v8.test.ts`, `src/modules/market-data/records.ts` (A335), `section.ts` (validation), the S3 expectations, the fixtures' expected views (S2) where a shape changes.
1. it should migrate a version-7 Workspace to version 8, every observation record gaining empty `bars` and a null `effectiveBarId`, with every Mark and acknowledgment unchanged
2. it should create the empty `providerConfig` store
3. it should leave a version-7 Workspace intact when the version-8 candidate fails (the migration-failure test)
4. it should validate a provider Mark revision's `source`, `intention` and `observedAt`, and refuse a provider intention with a Manual source
5. it should validate a Bar's OHLC order, finite prices and its date, and refuse a Bar with low above high
6. it should open every frozen `workspace-v1` to `workspace-v7` fixture to equal views at version 8

### T11.7 — The credential store (its own database) (Full)

Files: new `src/persistence/credentials.ts`, `credentials.test.ts` (A334). `tj-root` and the Workspace databases are untouched.
1. it should create the `tj-credentials` database with one empty `credentials` store on first use, and leave `tj-root` at version 1
2. it should save a credential for a `providerId` and read it back only through the adapter's reader
3. it should say only whether a credential is saved for a `providerId`, never its value, to every other caller
4. it should delete one provider's credential, and every credential at once
5. it should keep the credential through a Workspace schema migration's pointer flip
6. it should refuse a write when the session is not Writable, with `RuntimeNotWritable`

### T11.8 — Market Data: `configureProvider` and `getProviderConfiguration` (Full)

Files: `src/modules/market-data/market-data.ts`, new `configure.test.ts`, `src/app/compose.ts` (facade, guarded).
1. it should return Disabled at revision `None` for a new Workspace
2. it should enable the one installed provider with a key, saving the key in the credential store and a nonsecret revision in `providerConfig`, and return Enabled with "key saved" at the new revision
3. it should never return or store the key in the configuration revision or the result
4. it should return Needs Setup for an enabled configuration with no saved key
5. it should replace the key, keeping the configuration revision chain
6. it should disable the provider, deleting its key, and keep earlier revisions
7. it should refuse an unknown `providerId` and an empty key
8. it should return `Conflict` with the current view for a stale expected revision, and write nothing
9. it should return `RuntimeNotWritable` and write nothing outside Writable

### T11.9 — Market Data: provider evidence, precedence and the closing stamp (Full)

Files: new `src/modules/market-data/provider-evidence.ts` (a pure function from a record and observations to the next record), `provider-evidence.test.ts`.
1. it should seed an empty key's provider Mark from a Bar's close, with intention `ProviderInitial` and the session's close instant as `observedAt` (a candle has no stamp: A332)
2. it should seed an empty option key from its closing quote, with the quote's `updated` stamp as `observedAt`
3. it should append nothing for an identical provider price
4. it should append a `ProviderRefresh` revision for a changed provider price on a provider-sourced key
5. it should leave a Manual key's Mark untouched and still store or refresh its Bar (AC-MARK-002)
6. it should store a Bar as its own chain, an unchanged Bar adding nothing and a changed one appending
7. it should save nothing for an observation stamped before its session's close (A332)
8. it should save a provider Mark on an acknowledged key, which then resolves Available with the acknowledgment kept in history (AC-MARK-003)
9. it should refuse a Bar or a price that is negative, not finite or out of OHLC order, as a diagnostic, with nothing saved

### T11.10 — Market Data: `recover` fetches from the provider (Full)

Files: `src/modules/market-data/market-data.ts` (`recover`), `recover.test.ts`; R2.
1. it should fetch nothing and report `NotConfigured` with no provider, reading only the configuration (R2)
2. it should report `NeedsSetup` and fetch nothing for an enabled provider with no key
3. it should ask the provider only for the gaps of completed sessions within each Instrument's earliest relevance, and never for a Manual key (AC-MARK-005)
4. it should save what the provider returns in one commit and return the re-resolved frames, resolutions and gaps
5. it should keep the other keys' observations when the response is partial, and list the rest as gaps and Manual tasks
6. it should drop a key's observation when a Manual Mark was saved meanwhile, and save the others (A337)
7. it should report each provider diagnostic and create no Mark, acknowledgment or Journal fact from it
8. it should fetch nothing and report `NotWritable` outside Writable
9. it should stay within `maxRequestsPerRecovery` across all Instruments

### T11.11 — Market Data: the deliberate Manual override (Full)

Files: `src/modules/market-data/market-data.ts` (`save`, `prepareEffects`), `market-data.test.ts`, `prepare.test.ts`; R3.
1. it should save an override on a provider-sourced key as a Manual revision with intention `ManualOverride` and no correction footprint
2. it should keep the override effective when a later recovery returns a different provider price (AC-MARK-002)
3. it should refuse an override on a key with no Mark, or a Manual one
4. it should accept the override as a prepared entry, committed once with the other entries (R3)

### T11.12 — Frames, series and the replay view carry the source and the Bar (Full)

Files: `market-data.ts` (`FrameMark`, `SeriesPoint`), `records.ts` (`resolve`), `src/coordinators/trade-views/replay-view.ts`, `src/coordinators/replay/assemble-replay.ts`; the S1 expectations.
1. it should give a frame's Mark its source, its `providerId` for a provider Mark, and its `observedAt`
2. it should give a `ResolveFrames` frame and a series point the session's effective Bar, when there is one, beside its Mark (the plan's "Daily Bar handling in `query`")
3. it should leave a close-only session's point without a Bar and a gap a gap (AC-MARK-004)
4. it should carry the source and the Bar into the replay view's Mark resolutions

### T11.13 — Daily Review `open` runs recovery first (Full)

Files: `src/coordinators/daily-review/daily-review.ts` (`assemble`, `eligibleTrades`: P182's three steps), `types.ts` (`diagnostics` on the open result), new `open-recovery.test.ts`; R1.
1. it should derive the eligible Trades' observation requirements before any Market Data read, then run recovery for every walked Instrument's earliest relevance, then value through a read session opened after it, so fetched Marks are in the frames and the binding
2. it should give the open result recovery's diagnostics
3. it should open Ready with Manual Mark tasks when the provider fails, has not published, or is not configured (spec item 6)
4. it should not run recovery on a Marks save's refreshed view or an Action save
5. it should keep every request-count pin within R1's change

### T11.14 — Backup and Restore: Bars, the configuration, no credential, version 8 (Full)

Files: `src/modules/market-data/export.ts`, `restore.ts`, `section.ts`; `src/backup/format/sections.ts` (`providerConfig` in `marketData`); `src/coordinators/workspace/backup.ts`, `restore.ts` (schemas 3 to 8, A335; credentials deleted on apply, A334); their tests.
1. it should export each observation's Bar chain and effective Bar
2. it should export the configuration's nonsecret revisions in the `marketData` section
3. it should leave every credential out of the artifact, and a credential canary saved through `configureProvider` appears in no line (P186)
4. it should write backup content version 8, and restore a version-7 artifact through the v7 to v8 transform
5. it should prepare a Restore with a provider configured and make no provider request (AC-REST-001)
6. it should delete every credential before a Restore's replacement transaction, so a restored enabled configuration reads Needs Setup
7. it should leave the Workspace unchanged and Price data in Needs Setup when the Restore fails after the key was deleted
8. it should list "Needs Setup" for an enabled configuration in the preparation's result
9. it should reject a Bar out of OHLC order or a provider intention with a Manual source in a candidate

### T11.15 — The Restore preview says the key is needed again (Standard)

Files: `src/ui/backup/RestoreFlow.tsx`, its test.
1. it should show W168 when the preparation lists Needs Setup
2. it should show nothing about price data otherwise

Screen states: a save in progress (unchanged, the existing Replace button); a read-only Workspace (unchanged: Restore apply is already refused); a failed re-read and the closing-sale state do not apply (no save, no card); the hour before and after the close does not apply (no Mark shown). Figure sources: none.

### T11.16 — The Price data page (Full; Q6)

Files: new `src/ui/price-data/PriceDataView.tsx`, its test; `src/app/routes.ts`; the sidebar and About link.
1. it should show W162 and the key field for a Disabled configuration, drawn from the descriptor's label and credential fields
2. it should save the key with "Save key", clear the field, and show W163 from the returned view without a read
3. it should never show the key again, after saving or on reopening
4. it should show W164 and the key field for Needs Setup
5. it should replace the key with "Replace key" and disconnect with "Disconnect", showing W172
6. it should keep the buttons still and send nothing twice while a save is in progress
7. it should offer no save in a read-only Workspace
8. it should show the conflict and the current state when the configuration changed meanwhile
9. it should keep the same fields and actions at 375 wide, with focus on the confirmation after each press

Screen states: a save in progress (case 6); a read-only Workspace (case 7); a failed re-read (case 8, the conflict); the closing-sale state does not apply (no Trade); the hour before and after the close does not apply (no Mark). Figure sources: the status line from `MarketData.getProviderConfiguration` and `configureProvider`'s result (`view.state`, `view.keySaved`, `view.label`).

### T11.17 — The Marks step with fetched Marks (Full; Q4)

Files: `src/ui/screens/MarksStep.tsx`, `MarksGrid.tsx`, `marks-grid.ts`, `marks-step.ts`, their tests; the X2 lines.
1. it should show a fetched Review Date Mark as saved, with W167 as its cell's title
2. it should fold the step and open at the Trades when every Mark is fetched, showing W170
3. it should show W158, W159, W160 or W171 above the grid for the diagnostic `open` returned, and leave the missing cells to type
4. it should save a price typed over a fetched Review Date Mark as an override, showing W169 while editing and asking no reason
5. it should not ask the slip question of a fetched Mark, and still ask it of a typed one (A340)
6. it should keep an earlier session's fetched Mark corrected only with a reason, as today
7. it should keep the controls still while Save Marks is in progress, and send the override once
8. it should offer no edit of a fetched Mark in a read-only Workspace
9. it should keep the typed override and say what changed when the re-read after the save fails

Screen states: a save in progress (case 7); a read-only Workspace (case 8); a failed re-read (case 9); after a closing sale, a sold-out card's Instrument needs no Mark, as today (A sold-out card keeps no open-position figure: unchanged, checked by the existing D9.5 case); the hour before the close: the Review shows the previous session, no fetch of today's Marks; the hour after the close: until 16:30 the same, then the new session with its fetched Marks (the browser case sets the clock at 15:30, 16:20 and 16:40). Figure sources: each cell's price and title from `DailyReview.open`'s `marks[].resolution.mark` (`price`, `source`, `providerId`, `observedAt`); the diagnostic line from `DailyReview.open`'s `diagnostics`.

### T11.18 — A Mark's source in Price History, the Replay and the grid (Standard)

Files: `src/ui/cockpit/drawers/price-history*.tsx`, the Replay's session card, `marks-grid.ts`; the X1 expectations.
1. it should say W167 for a fetched Mark and "Manual · saved …" for a typed one, in Price History
2. it should say the same on the Replay's session card for each Instrument's Mark
3. it should say "Overridden" beside a Manual override's source, and "Corrected: <reason>" for a correction, as today

Screen states: a save in progress, a read-only Workspace and a failed re-read do not apply (read-only views); after a closing sale the sold-out Trade's Price History keeps its Marks and shows no open figure (unchanged); the hour before and after the close: the newest session shown is the latest completed one, as today. Figure sources: `SeriesPoint.source`, `providerId`, `observedAt`, `savedAt` from `ReadSeries` and the replay view's `marks[].resolution.mark`.

### Part B

### T11.24 — Market Data: Provisional Prices through `recover` with a `Current` context (Full)

Files: `src/modules/market-data/market-data.ts`, new `provisional.test.ts` (A331: its own path, no gap recovery).
1. it should fetch only the latest price of each Instrument given during a session that has not closed, asking for no gap, and return each as `provisional` with its price, time and `providerId`
2. it should save nothing: no record, revision or Bar changes (AC-MARK-007)
3. it should carry the latest Provisional Price on a `Current` read session's frames, outside the evidence binding and the digest
4. it should replace a Provisional Price with a newer one, keep it after the close, and drop every one once the session completes
5. it should fetch nothing after the close, offline, or with no provider, and report the diagnostic
6. it should fetch in a read-only Workspace, since it writes nothing
7. it should never give a `Review` or `Historical` frame a Provisional Price

### T11.25 — Trade Views: the provisional valuation of the Open list and Trade Detail (Full)

Files: `src/coordinators/valuation/value-trade.ts` (the `provisional` option, A346), `src/coordinators/trade-views/trade-views.ts`, tests; R4.
1. it should value an Open row from the Provisional Prices of every Instrument it needs, dated the as-of exchange date, when Market Data holds them
2. it should value an Instrument with no Provisional Price from its latest eligible Mark (the Expected Mark Date's), name it among the Trade's Mark-valued Instruments, and leave an Instrument with neither Missing, its older Mark only Stale context
3. it should value a Trade provisionally when at least one of its Instruments has a Provisional Price, give its figures the oldest of those prices' times, and keep a Trade with none Mark-based and unlabelled, so a press on one Trade page changes only that Trade's row on the Open list
4. it should give a Stop or Target crossed at a Provisional Price its crossed status, and record no Deviation
5. it should keep the Open list's attention order from the Mark-based valuation (A347)
6. it should give Trade Detail the same provisional valuation
7. it should leave the evidence binding unchanged and add no stored read (R4)
8. it should give the Mark-based figures again once the session completes

### T11.26 — The Open list: "Get latest prices" and provisional figures (Standard)

Files: `src/ui/screens/TradeList.tsx`, a shared `src/ui/useLatestPrices.ts` (calls the facade's `recover` with a `Current` context, then re-reads), their tests.
1. it should fetch every held Instrument and each held option's Underlying on a press of W173, then re-read the list
2. it should show W157's line above the rows and each figure from the provisional valuation, once each
3. it should disable the button with W174 outside a regular session and after the close, and with W175 without a provider or in Needs Setup; while offline it is disabled with words of the task's choosing, recorded in `new-words.md`, and while a fetch runs it is disabled and busy (`aria-busy`), with no extra words
4. it should show W176 or W177 after a press that failed or ran out of credits, and W178 beside each Instrument valued from its last Mark
5. it should show the Mark-based figures again after a reload, and once the session completes

Screen states: a save in progress does not apply (nothing is saved); a failed re-read keeps the last figures and says so; a read-only Workspace can still press (nothing is written); a narrow screen keeps W157's line above the rows; focus stays on the button after a press (`expectFocusOnNamed`). Clock set at 10:00, 15:59, 16:10 and 16:40. Figure sources: `browseTrades`' `rows[]` figures from T11.25's provisional valuation, `rows[].pricesAt`.

### T11.27 — The Trade page: "Get latest prices" and provisional figures (Standard)

Files: `src/ui/screens/TradeDetail.tsx` (the Today drawer and the figures above it), `useLatestPrices.ts` from T11.26, tests.
1. it should fetch that Trade's Instruments and its Underlying on a press of W173, then re-read the page
2. it should show W157's line and each figure, Stop and Target status from the provisional valuation, once each
3. it should show each Instrument's Provisional Price with W157's price form where the page shows its Mark, and W178 beside an Instrument with no current price
4. it should disable and report as T11.26 cases 3 and 4
5. it should show nothing provisional on a Closed or Abandoned Trade's page, which has no held Instrument

Screen states: as T11.26. Figure sources: `getTradeDetail`'s figures from T11.25's provisional valuation, `today.provisional[]` (`price`, `observedAt`), `pricesAt`.

### T11.28 — The replay's sessions carry each Bar (Full; Q5)

Files: `src/coordinators/replay/assemble-replay.ts`, `replay-view.ts` (`replayView` already attaches each session's Mark resolution from the series points; the Bar rides the same path). `src/domain/trade-analysis` is not touched; R5.
1. it should give each replay session the Underlying's or stock's Bar, when one exists
2. it should leave every figure equal with and without Bars
3. it should read nothing more (R5)

### T11.29 — Candles in the Replay chart (Standard; Q5)

Files: the Replay chart and its data table.
1. it should draw a session with a Bar as a candle, a close-only session as a point, and a gap as a gap (AC-MARK-004)
2. it should list each candle's open, high, low and close in the data table
3. it should give each candle an accessible description
4. it should draw every session as a point on its Mark when the trader turns the W180 switch off, and as candles again when it is turned on (U11)
5. it should start with candles on each time the Replay opens, and leave the data table's open, high, low and close unchanged by the switch

Screen states: save, read-only and re-read do not apply (read-only overlay); after a closing sale the last session ends the chart, as today; the hour before and after the close: the newest session is the latest completed one, with no candle for the session in progress. The switch is a labelled toggle (`aria-pressed`), hidden on a Trade with no Bar session; focus stays on it after a press (`expectFocusOnNamed`). Figure sources: the replay view's `sessions[].marks[].bar` (`open`, `high`, `low`, `close`), from T11.28.

### T11.30 — Price History's hover text gains a Bar's high and low (Standard)

Files: `src/ui/cockpit/drawers/price-history.props.ts` (the cell's `provenance` and `label`), its test. The table and `session-grid.tsx` are unchanged.
1. it should add W179 to a Bar session's hover text and screen-reader label, after the source
2. it should add nothing for a close-only session or an option

Screen states: as T11.18; the cell shows only the Mark at every width. Figure sources: `ReadSeries`' `points[].bar.high`, `bar.low`.

## 6. Structural tasks

### T11.1 — Tooling: `status.sh`, `tdd.sh` and `full-suite.sh` map D11 (Light)

Verification: `.claude/scripts/status.sh D11` reads `evidence/D11`; `tdd.sh` maps `T11.` to `evidence/D11`; `full-suite.sh` maps it to `e2e/d11`; the existing `status.test.sh` passes. A change is made only if one of them fails. `T11` must not match `T1.` (D1's prefix): the check runs `tdd.sh` with a `T1.1` and a `T11.1` ID.

### T11.2.5 — Live recording of the provider's responses (Light)

Run by the main session, before T11.3, with a script like the provider check's. It reads `MARKETDATA_TOKEN` from `.env.local` and prints and stores nothing of it. **Amended by decision 145 (revision 136):** it runs at once from completed sessions, not after 16:30 on a trading day, and records, with the token masked:
- a stock's candles over a week;
- an option's quotes with `from` and `to` over a week;
- a thinly traded contract's quote.

The timed fetches (the session's option quote at 16:20 and at 16:35) are dropped: the Review asks again for a missing Mark each time it opens (W159), so when the quotes arrive changes nothing built. A candle fetched during a session is optional: A332 refuses a candle until its session has completed by the clock, whatever it looks like.

Verification: `evidence/D11/provider-check.md` gains a dated section with the responses' shapes and the answer to each of A345's points. Any point that differs from A329, A332 or A345 is a question to the user before T11.3 starts.

### T11.3 — The Marketdata.app emulator (Standard)

Files: new `tests/support/marketdata-emulator/server.ts`, `state.ts`, `server.test.ts`, `README.md` (the disclosure: what it emulates, from the provider check's responses and the public docs, and what it does not).
Verification: `server.test.ts` drives the CORS preflight and each endpoint of A338 and each status: 200, 203, 404 `no_data`, 429 with the docs' body, 401, a dropped connection. It checks that the server listens on an operating-system-assigned port and never on 5175. Each response body matches the shape T11.2.5 recorded (`s`, the column arrays, `updated` as epoch seconds).

### T11.5 — The adapter conformance suite (Full)

Files: new `tests/conformance/pricing-provider.ts` and `tests/conformance/pricing-provider.test.ts`, which runs it for every adapter the registry lists.
Verification: the suite checks the port's contract for an adapter:
- observations only for the Instruments asked;
- exact decimals;
- every observation names its trading date, and a quote also its stamp as an instant;
- diagnostics carry no key or URL;
- partial answers keep what arrived;
- the descriptor's bounds are honoured.

It passes for Marketdata.app against the emulator. A deliberately broken adapter fixture (stamps missing) fails it, which proves the suite can fail. Adding an adapter folder adds it to the run with no other change (decision 14).

### T11.19 — The live smoke test (Light)

Files: new `tools/smoke-provider.ts`, `package.json` (`smoke:provider`).
Verification: without `MARKETDATA_TOKEN` it prints "skipped" and exits 0. With it, it runs the adapter against the real provider for one stock's Daily Bars and one option's closing quote from the latest completed session. It prints only statuses, counts and prices, with the token masked as in the provider check's script. `grep -c` for the token over its output is 0. It is named in no suite.

### T11.20, T11.31 — Capability variants and routes (Standard, one per part)

Files: `src/coordinators/workspace/capabilities.ts`, `src/app/routes.ts`, `tools/verify-capabilities.ts`, `src/app/compose.ts`.
- **Part A:** `MarketData.configureProvider`, `MarketData.getProviderConfiguration`, `OverrideManualValuation` on `save`, `Provider` on `recover`, the adapter list (`marketdata-app`), and the Price data route.
- **Part B:** `Provisional` on `recover` and `query`.

Verification: `npm run verify:capabilities`; I11.8; no route needs a variant that is not installed (AC-CAP-001).

### T11.6.1 — Capacity basis re-measured at schema 8 (Standard)

Files: `tools/capacity/profile.ts`, `tools/capacity/measure-page.ts` and `tools/capacity/measure-basis.ts` as needed: the sample journal follows today's Daily Review rules (decision 146), with the same totals. Verification: `npm run measure:capacity:reset-basis` (decision 18) then `npm run verify:capacity` exits 0 at schema 8. It runs straight after T11.6, as D7S's T7S.2 did, because `verify:capacity` fails at a new schema until re-measured.

### T11.6.2 — Fixtures frozen for schema 8, Manual content (Full)

Files: `tools/fixtures-freeze.ts`, `tools/fixtures-freeze-backup.ts`, `tools/verify-fixtures.ts` (line 64's seed-6 fixture is required only at schema 7, whose own seed was 5; schema 8's own seed is 6), `tools/fixture-schemas.ts`; new `tests/fixtures/workspace-v8/` and `backup-v8/`, made by the app's own commands from `workspace-v7`'s content.
Verification: `npm run verify:fixtures` passes at schema 8 (decision 112), with every older Workspace and backup fixture opening and restoring to equal views.

### T11.32 — Fixtures frozen with provider content (Full)

Files: `tools/fixtures-freeze.ts`, `tools/fixtures-freeze-backup.ts`, `tools/verify-fixtures.ts`; new `tests/fixtures/workspace-v8-provider/` and `backup-v8-provider/`, made by the app's own commands against the emulator. They include fetched Marks, a Manual override, Bars, an acknowledgment, an enabled configuration and a credential canary.
Verification: `npm run verify:fixtures` checks both provider fixtures to equal views; `grep` for the canary over `backup-v8-provider` finds nothing.

### T11.33 — Benchmark generator with provider Marks and Bars (Standard)

Files: `src/app/bench-generator.ts`, `tools/capacity/measure-basis.ts`.
Verification: the generator gives the mature dataset's Marks a realistic share of provider Marks and stock Bars, and its version is bumped. `npm run bench:verify-capacity` passes. The benchmark itself runs once, after the gate (decision 114).

### T11.21, T11.34 — Integration suites; T11.22, T11.35 — Browser suites

Each creates the files section 7 names for its part, by those names. Verification: the suite's files pass; `.claude/scripts/acceptance-commands.sh plan/D11-pricing-provider.md` exits 0 for the rows the part covers.

### T11.23 — Part A gate (light); T11.36 — Final gate

**Amended by decision 148 (revision 141):** T11.36's follow-on T11.36-D11 computed each Instrument's Change while provisional in the UI (`today.props.ts`); the D10 prefactor builds it in Valuation (T10P.17) and measures every Change from the session just before (T10P.19).

Each starts with the unused-code audit (`.claude/docs/implementing.md`, "Unused-code audit"), then the complete cumulative run with the full browser tier, then a fresh browser critic (section 8). T11.36 adds the benchmark after the gate closes and before the tag (decision 114). The browser stage for `e2e/d11` joins `browser-4`, or a `browser-5` stage if a runner reports `browser-4` above 8 minutes.

## 7. Integration and browser tests

### 7.1 Node integration (`tests/integration/d11/`)

Mock-free, through the facade on a seeded Workspace, with the emulator as the provider (disclosed: A338).

| ID | File | Part | What it proves |
|---|---|---|---|
| I11.1 | `recover.test.ts` | A | AC-MARK-005 in full. Bounded requests for real gaps only; Manual keys never asked; an acknowledged key recovered and its acknowledgment kept; an unsupported contract and a partial response leave Manual tasks; a 429 and a dropped connection are diagnostics only. Journal and observation dumps are unchanged by a failure. The emulator's call log is the request-bound evidence. |
| I11.2 | `manual-sticky.test.ts` | A | AC-MARK-002, within D11's scope. A fetched Mark is overridden; a later recovery returns a different close and a changed Bar; the override stays effective, the Bar refreshes, and history names the override and the refresh. *Note (revision 139, the user's D11 review):* through the facade this cannot happen, because `recover` never asks for a key with an effective Mark (I11.1; A330, "Manual keys never asked"). The Bar refresh on a Manual key is proven at unit level in `applyProviderEvidence` (T11.9-B1). |
| I11.3 | `acknowledge.test.ts` | A | AC-MARK-003 in full. A provider error creates no acknowledgment; a fetched Mark on an acknowledged key resolves it Available with the history kept; calculations stay Unavailable before it. |
| I11.4 | `open-recovery.test.ts` | A | The Review opens with fetched Marks in its frames and binding, and with Manual tasks and the diagnostic when the provider fails or has not published. A Bar changed by recovery after a form opened makes the Action save return `ReviewChanged` (AC-REV-005, changed Daily Bars). *Note (revision 139, the user's D11 review):* the Bar change through the facade comes with its Mark, on an acknowledged key that recovery fills; a Bar-only `ReviewChanged` is proven at unit level (T11.12-B1). |
| I11.5 | `closing-stamp.test.ts` | A | A quote stamped before the close is not saved; the same key stamped at the close is, after the session completes (spec item 3). |
| I11.6 | `configure.test.ts` | A | Disabled, Enabled and Needs Setup; the key never returned; Disconnect removes it; a stale revision conflicts; `RuntimeNotWritable` outside Writable (AC-DEL-006). |
| I11.7 | `backup.test.ts` | A | AC-BACK-001 and AC-REST-001, D11's part. Bars and the configuration round-trip to equal views; a credential canary is absent from every line; preparation with a provider configured makes zero emulator requests; after apply the configuration is Needs Setup. |
| I11.8 | `capabilities.test.ts` | A, B | The exact variant lists after each part; no route needs a variant that is not installed (AC-CAP-001). |
| I11.9 | `query-count.test.ts` | A | R1, R2 and R3 as section 1.6 states them. |
| I11.10 | `migration.test.ts` | A | A version-7 Workspace opens at version 8 with every identity and history; a failed candidate leaves version 7 usable. |
| I11.11 | `provisional.test.ts` | B | AC-MARK-007 in full. Prices fetched on request during the session value the Open list and Trade Detail, while store dumps, bindings, the Review and a backup stay unchanged; none after completion; after the close a close-stamped quote is saved and an earlier one is not. |
| I11.12 | `series-bars.test.ts` | B | AC-MARK-004 in full: a gap, a point and a candle in one range; no interpolation; R5. |
| I11.13 | `rebuild.test.ts` | B | After derived state is rebuilt, frames, series and the Review are the same with provider Marks and Bars (AC-REBUILD-001). |
| I11.14 | `restore-v8.test.ts` | B | The frozen `backup-v7` restores at version 8; `backup-v8` and `backup-v8-provider` restore to equal views (AC-BACK-001, AC-REST-001). |

### 7.2 Browser (`e2e/d11/`)

Every spec runs at 1280 and at 375 wide through one helper in `e2e/d11/support.ts`, and asserts the same information, fields and actions at both (AC-UI-002). The emulator runs in the spec's process, and the faults build points the adapter at it (P188). Fixtures are built by commands through the support files.

| ID | File | Part | What it proves |
|---|---|---|---|
| B11.1 | `price-data.spec.ts` | A | The Price data page through Disabled, Enabled, Replace and Disconnect; the key never shown again; read-only; focus after each press. |
| B11.2 | `review-fetched.spec.ts` | A | The Review opens with fetched Marks and the source titles; a day all fetched opens at the Trades; the clock at 15:30, 16:20 and 16:40 (screen states). |
| B11.3 | `review-diagnostics.spec.ts` | A | Each diagnostic line, with the missing cells to type. |
| B11.4 | `override.spec.ts` | A | Typing over a fetched Mark saves an override with no reason; a later Review keeps it; Price History says so. |
| B11.5 | `restore-key.spec.ts` | A | A backup made with a key, restored: the preview's line, then Price data in Needs Setup; the downloaded file holds no key. |
| B11.6 | `offline.spec.ts` | A | The stopped application reopens offline with a provider configured; the Review opens with W158 and every Manual path works (AC-DEL-001). |
| B11.7 | `provisional.spec.ts` | B | Nothing provisional until a press; after W173 the Open list and a Trade page show W157 and provisional figures, a crossed Stop labelled; the button's disabled states; gone after a reload and after completion. |
| B11.8 | `candles.spec.ts` | B | Candles, points and gaps in the Replay and its table; the W180 switch off and on; Price History's hover text and cell label carry a Bar session's high and low (AC-MARK-004). |
| B11.9 | `resize.spec.ts` | B | Resizing between 1280 and 375 keeps a half-typed key and an open Replay (AC-UI-001). |

## 8. Critic flows

| ID | Part | Flow |
|---|---|---|
| C11.1 | A | Connect Marketdata.app on Price data with the emulator, open the Review after the close, and check every fetched Mark and its source. |
| C11.2 | A | Override a fetched Mark, reopen the Review the next day after a recovery, and read Price History. |
| C11.3 | A | Make the provider fail, then answer 429, and complete the Review by hand. |
| C11.4 | A | Back up with a key, restore, and re-enter the key. |
| C11.5 | B | Get latest prices on the Open list and a Trade page during the session, push a price past a Stop in the emulator, then follow the page across the close and into the Review. |
| C11.6 | B | Read a stock's Replay with candles, close-only sessions and a gap, turn candles off and on, and hover a Bar session's Mark in Price History, at 375 wide and with a screen reader. |

## 9. Process

- One task at a time, in the Progress order. No lanes: the shared resources (the schema, the port types, `recover`) sit on Part A's spine.
- Task levels are section 4's. The Standard and Full screen tasks run the `e2e/` specs that use what they changed (decision 143).
- **The screen-state checklist** (`.claude/docs/drafting-breakdowns.md`) is answered in each screen task's "Screen states" line. Each screen task's browser case calls `expectFocusOnNamed` after each press and `expectSignedFiguresWhole` at 320 wide where it shows a signed figure (T11.17's grid, T11.26's rows and T11.27's Trade page).
- **D11's own states**, each covered by the task named:
  - no provider configured (T11.10, T11.13, T11.16);
  - Needs Setup (T11.8, T11.16, T11.14);
  - the provider failing or rate-limited (T11.4, T11.10, T11.17);
  - a partial response (T11.10);
  - Provisional Prices during the session, before and after a press, and the button's disabled states (T11.24, T11.26, T11.27);
  - the minutes between the close and the session's completion (T11.17, T11.26);
  - a Manual override of a fetched Mark (T11.11, T11.17).
- **The key** is never printed by any task or tool. The smoke test masks it. Tests use a canary string, never the real key.
- **Ports.** The app and the browser suite use 5175 only. The emulator takes an operating-system-assigned port. The benchmark keeps 4175.

## 10. Follow-ons and tech debt

None planned.

## 11. Open questions for the user

Asked one at a time on 2026-11-28; every one is answered.

1. **Q1. What a Provisional Price is, and the spec text's four choices.** Agreed 2026-11-28 (U5): Provisional Prices value the Open list and the Trade page, labelled provisional; the four choices as recommended.
2. **Q2. When Provisional Prices are fetched.** Agreed 2026-11-28 (U6): only when the trader presses "Get latest prices".
3. **Q3. An option's Mark: mid or last.** Agreed 2026-11-28 (U7): mid at the close; with no bid or no ask, no Mark is saved and the trader types it.
4. **Q4. Is a fetched Mark slip-checked?** Agreed 2026-11-28 (U8): no; typed Marks keep the check.
5. **Q5. Daily Bars and candles.** Agreed 2026-11-28 (U9): candles in the Replay; Price History's table unchanged, with a Bar session's high and low in the Mark's hover text; no candles in the Review.
6. **Q6. Where the key is entered.** Agreed 2026-11-28 (U10): a "Price data" page, in the wide sidebar and from the About page on narrow screens, as Backup is placed.
7. **Q7. The words W157 through W180.** Approved 2026-11-28 as they stand in section 1.7.

Also for the user, not a question: the emulator listens on an operating-system-assigned port (A338). It never uses 5175 and never a fixed port of its own, and the standing rule says never to invent one. The four provider points in A345 are inferences until T11.2.5 records them on a trading day.

## 12. Acceptance matrix rows

Status values: `planned`, `covered`, `intentionally not advertised`. All are `planned` until the tasks run.

| Scenario | Deliverable | Tasks | Integration / browser | Critic | Command or procedure | Expected | Status |
|---|---|---|---|---|---|---|---|
| AC-MARK-005 (full: recovery is partial and nonbehavioral) | D11 | T11.4, T11.9, T11.10 | I11.1; B11.3 | C11.3 | `npm run test:integration -- d11/recover`<br>`npx playwright test e2e/d11/review-diagnostics.spec.ts` | Only valid eligible observations saved; Manual keys skipped; failures are diagnostics | planned |
| AC-MARK-003 (full: acknowledgment never becomes a price; provider error never creates one) | D11 | T11.9, T11.10 | I11.3; — | — | `npm run test:integration -- d11/acknowledge` | A provider error creates no acknowledgment; history kept | planned |
| AC-MARK-004 (full: series preserve gaps, with candles) | D11 | T11.12, T11.28, T11.29 | I11.12; B11.8 | C11.6 | `npm run test:integration -- d11/series-bars`<br>`npx playwright test e2e/d11/candles.spec.ts` | A gap, a point and a candle; nothing invented | planned |
| AC-MARK-007 (full: a Provisional Price is never recorded) | D11 | T11.24, T11.25, T11.26, T11.27 | I11.11; B11.7 | C11.5 | `npm run test:integration -- d11/provisional`<br>`npx playwright test e2e/d11/provisional.spec.ts` | Shown labelled; nothing stored, bound or counted; only close-stamped quotes saved | planned |
| AC-MARK-002 (partial: Manual stickiness against provider closes and Bars; history inspection in D19) | D11 | T11.9, T11.11, T11.17 | I11.2; B11.4 | C11.2 | `npm run test:integration -- d11/manual-sticky`<br>`npx playwright test e2e/d11/override.spec.ts` | The override stays effective; the Bar refreshes | planned |
| AC-REV-005 (partial: changed Daily Bars; correction in D15) | D11 | T11.13 | I11.4; — | — | `npm run test:integration -- d11/open-recovery` | A changed Bar prevents a stale save | planned |
| AC-MARK-006 (partial: Daily Bar evidence available; completed in D12) | D11 | T11.9, T11.12 | I11.12; — | — | `npm run test:integration -- d11/series-bars` | Same-date Bars are in the frames | planned |
| AC-BACK-001, AC-REST-001 (cumulative: credential excluded; no provider contact; Bars and configuration round-trip) | D11 | T11.6.2, T11.14, T11.32 | I11.7, I11.14; B11.5 | C11.4 | `npm run test:integration -- d11/backup`<br>`npm run test:integration -- d11/restore-v8`<br>`npm run verify:fixtures` | No credential in any line; zero provider requests; Needs Setup after Restore | planned |
| AC-RESP-001 (cumulative) | D11 | T11.8, T11.10, T11.11 | I11.6, I11.1; — | — | `npm run test:integration -- d11/configure` | Each new mutation returns usable state | planned |
| AC-CAP-001 (cumulative) | D11 | T11.20, T11.31 | I11.8; — | — | `npm run test:integration -- d11/capabilities`<br>`npm run verify:capabilities` | The manifest equals what is reachable | planned |
| AC-DEL-001 (cumulative) | D11 | T11.13 | —; B11.6 | C11.3 | `npx playwright test e2e/d11/offline.spec.ts` | Offline, every Manual path works; recovery reports a safe diagnostic | planned |
| AC-DEL-004, AC-DEL-006 (cumulative) | D11 | T11.7, T11.8, T11.10 | I11.6; — | — | `npm run test:integration -- d11/configure` | `RuntimeNotWritable` at both boundaries | planned |
| AC-UI-001, AC-UI-002 (cumulative) | D11 | T11.16, T11.17, T11.29 | —; B11.1, B11.9 | C11.6 | `npx playwright test e2e/d11/price-data.spec.ts e2e/d11/resize.spec.ts` | Same at both widths; resize keeps state | planned |
| AC-REBUILD-001 (cumulative) | D11 | T11.6, T11.12 | I11.13; — | — | `npm run test:integration -- d11/rebuild` | Equal results after a rebuild | planned |
| AC-PERF-001 (cumulative) | D11 | T11.13, T11.33 | I11.9; — | — | `npm run test:integration -- d11/query-count`<br>benchmark (decision 114) | No read per Trade; within budget | planned |
| AC-REV-002 (cumulative: Marks first, once; a fetched day opens at the Trades) | D11 | T11.13, T11.17 | I11.4; B11.2 | C11.1 | `npx playwright test e2e/d11/review-fetched.spec.ts` | Marks first and once | planned |

## 13. Evidence recording

Under `evidence/D11/` (beside `provider-check.md`): `tdd-log.md` and `tdd-log/<task>.md`; `structural.md`, `provenance.md`; `critic-<n>.md`, `suite-runs/`, `ocr/`; `DECISIONS-PENDING.md`, `new-words.md`, `words-changed.md`, `tech-debt.md`; the smoke test's masked output if it is run.

## 14. Progress

Status, not plan: editing this section is not a plan revision (decision 100, amended by decision 111). The main session alone edits it. The rows are in run order.

| Task | Level | Status | Commits |
|---|---|---|---|
| T11.1 | Light | Done | `a99e84ac` (evidence only; no script change needed) |
| T11.2 | Full | Done | `4a15a3f8`; B1 `660b36cf`; B2 `b7e58c0b` |
| T11.2.5 | Light | Done (main session; decision 145) | evidence only |
| T11.3 | Standard | Done | `1f4dee2b`; B1 `3722983a` |
| T11.4 | Full | Done | `ad9f7e6e`; B1 `57ca196f`; B2 `77c2c645`; B3 `61def585`; B4 `0f0ad23f`; B5 `4e002374` |
| T11.5 | Full | Done | `ef853cb1`; B1 `c6d1bf8c`; B2 `2dc617e2`; B3 `9f6b9477` |
| T11.6 | Full | Done | `e30ec6f2`, `9dfc58ac`; B1 `fce0861c`; B2 `9bd17043` |
| T11.6.1 | Standard | Done | `ed17aa1b` |
| T11.6.2 | Full | Done (ahead of T11.6.1, paused on Q3) | `1a5f3d2c` |
| T11.7 | Full | Done | `745ec5dd`; B1 `a62d2204`; B2 `c5933b03` |
| T11.8 | Full | Done | `5998073e`; B1 `10b58428`; B2 `07fdf0e4`; B3 `05871748`; B4 `7c39bb4b`; B5 `0319e712` |
| T11.9 | Full | Done | `45c300b3`; B1 `901030f4` |
| T11.10 | Full | Done | `4fc3e163`; B1 `fef8a3d0`; B2 `c562df0b`; B3 `64841cf3` |
| T11.11 | Full | Done | `1991e370` |
| T11.12 | Full | Done | `b91fe5a3`; B1 `93fea401` |
| T11.13 | Full | Done | `4c606553`; B1 `d9664428`; B2 `da7db2ad` |
| T11.14 | Full | Done | `5828073e`; B1 `a18ac55b`; B2 `bc7dc0c4`; B3 `040f10ae`; B4 `73069c91` |
| T11.15 | Standard | Done | `6566ae59` |
| T11.16 | Full | Done | `4fb0682e`; B1 `3e5d4ca3`; B2 `ab3d09c4`; B3 `26628807`; B4 `5dbbd302`; F1 `7f7319fe`; F2 `61d32e63` |
| T11.17 | Full | Done | `9045be8e`; B1 `edbb8bd0` |
| T11.18 | Standard | Done | `3a93d42d` |
| T11.19 | Light | Done | `553f5905` |
| T11.20 | Standard | Done | `0c37e05a` |
| T11.21 | Standard | Done | `ccd9507a`; B1 `eafce991`; B2 `80d39ceb`; B3 `af5f7bdb` |
| T11.22 | Standard | Done | `bd87d943`; B1 `9705d692`; B2 `f4905ad7`; B3 `240b49c7` |
| T11.23 | Gate | Done | F1 `12cc3d32`; F2 `5e612ddd`; F3 `545e727c`; B1 `890e023c` |
| T11.24 | Full | Done | `64185682` |
| T11.25 | Full | Done | `e4e320b7`; B1 `635bb193` |
| T11.26 | Standard | Done | `ccad2219`; B1 `950e2543`; B2 `4bb49513`; B3 `b94277ab`; B4 `2a330916`; B5 `b7ba5c39` |
| T11.27 | Standard | Done | `18f16656`; B1 `78b7357c` |
| T11.28 | Full | Done | `520c809e` |
| T11.29 | Standard | Done | `7da10cb6`; B1 `5c4d54fc` |
| T11.30 | Standard | Done | `cb8d0fb5` |
| T11.31 | Standard | Done | `8094604b` |
| T11.32 | Full | Done | `b656dd92` |
| T11.33 | Standard | Done | `948c0839`; F1 `20f4d422`; data `10bc7e01` |
| T11.34 | Standard | Done | `e67c446b`; B1 `179f4375`; B2 `c40d925a` |
| T11.35 | Standard | Done | `6a0ef54a` |
| T11.36 | Gate | Done | F1 `22f81dd1`; B1 `6c010093`; B2 `5657aee8`; B3 `e63ada2d`; B4 `f71ef4ea`; B5 `66958455`; B6 `e87ef386`; F2 `c93960a9`; F2-B1 `8f50065c`; F3 `d99ac0c0` |

## Appendix: lookup commands and output

Run on `2a3fc568`.

```text
X1  grep -rnE "Manual · saved" e2e tests src tools            3 files, 14 hits
X2  grep -noE (quoted strings) src/ui/screens/MarksStep.tsx MarksGrid.tsx marks-step.ts marks-grid.ts
X3  grep -rn "Manual" e2e                                      9 files (e2e/d4, d5r, d8p, d8r)
S1  grep -rnE "source: 'Manual'|source: \"Manual\"|'Manual'" e2e tests src tools    58 files, 117 hits
S2  grep -rnE '"source":"Manual"' tests/fixtures tools         14 files, 488 hits
S3  grep -rnE "effectiveMarkId|effectiveAcknowledgmentId" e2e tests src tools        26 files, 164 hits
S4  grep -rnE "RecoverDiagnostic|NotConfigured" e2e tests src tools                  4 files, 12 hits
S5  grep -rn "MarketData\." src/coordinators/workspace/capabilities.ts src/app/routes.ts
R   grep -rnE "countRequests" tests src                        37 files, 138 hits:
    tests/integration/d8p/replay-query-count.test.ts tests/integration/d9/query-count.test.ts tests/integration/d9ar/query-count.test.ts tests/integration/d7/query-count.test.ts tests/integration/d7/open-list-query-count.test.ts tests/integration/d6/query-count.test.ts tests/integration/d6/lifecycle.test.ts tests/integration/d9r2/query-count.test.ts tests/integration/d9r2/save-many.test.ts tests/integration/d8r/query-count.test.ts tests/integration/d7sp/review-query-count.test.ts tests/integration/d4/query-count.test.ts tests/integration/d5/query-count.test.ts tests/integration/d2/query-count.test.ts tests/integration/d5r/query-count.test.ts tests/integration/d95/query-count.test.ts tests/integration/d95/save-marks-page.test.ts tests/integration/d95/replay-actions.test.ts tests/integration/d95/pnl.test.ts tests/integration/d95/plan-terms.test.ts tests/integration/d95/now-box.test.ts tests/support/request-counter.ts src/coordinators/daily-review/replay-strip.test.ts src/coordinators/daily-review/decisions.test.ts src/coordinators/daily-review/order.test.ts src/coordinators/daily-review/save-day.test.ts src/coordinators/trade-views/open-order.test.ts src/coordinators/valuation/value-trade.test.ts src/coordinators/daily-review/daily-review.test.ts src/coordinators/daily-review/meter.test.ts src/coordinators/trade-views/plan-exit-facts.test.ts src/modules/journal/debt-query.test.ts src/modules/journal/action-history.test.ts src/modules/market-data/recover.test.ts src/modules/market-data/query.test.ts src/modules/market-data/read-session.test.ts src/modules/market-data/market-data.test.ts
N1  grep -rnE "SCHEMA_VERSION|schema 7|schemas 3 through 7|backup-v7|workspace-v7" e2e tests src tools   62 files, 180 hits
N2  grep -rnE "ROOT_VERSION|tj-root" e2e tests src tools       48 files, 167 hits
Also: grep -rn '\.recover(' src tests e2e   (only compose.ts:127 outside tests; DailyReview does not call it)
      grep -rn "SessionNotCompleted" src     (market-data.ts:447)
      grep -n "BUFFER" src/domain/session-policy/rules.ts   (BUFFER_MINUTES = 30)
```
