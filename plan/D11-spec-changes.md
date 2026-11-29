# D11: proposed spec text changes

**Agreed 2026-11-28 and made in `specs/`** (decision 144, plan revision 134). Choices 1 to 4 were agreed as recommended on 2026-11-28, with the user's decisions that changed items 4, 8, 9, 10, 11, 14 and 15 and added items 16, 17 and 18: Provisional Prices value the Open list and the Trade page, labelled provisional, and they are fetched only when the trader asks; the Replay gets a candles switch (breakdown U5, U6, U11). Drafted 2026-11-28 on `claude-opus-5.5` at `2a3fc568`, with the D11 breakdown draft (`plan/D11-pricing-provider.md`). Each item gives the text as it stands ("Now") and the proposed text ("Proposed"). The agreed text was made in `specs/` with plan revision 134 (decision 144).

## Why there are spec changes

The user's intraday rule (agreed 2026-11-27; the breakdown's U3, narrowed by U5 and U6 on 2026-11-28) has the app fetch prices during the session when the trader asks, show them and the figures worked from them as provisional, and record only final ones. `specs/` has no word for a price during the session:
- Market Data owns "observed closing evidence by exact Instrument and completed U.S. trading date"; `recover` "enumerates completed sessions"; the Pricing Provider port "fetch[es] bounded closing observations".
- Daily Review's `open` resolves a completed session's cutoff.
- The README rules out "intraday valuation replay".
- The glossary defines a Mark as "one saved price observation", so an unsaved price during the session cannot be called a Mark without changing that definition.

**A finding that keeps the change small.** Two existing rules already give most of the user's rule:
- A Manual Mark can't be saved for a session that has not completed: Market Data refuses it with `SessionNotCompleted` (`src/modules/market-data/market-data.ts:447`).
- A session completes 30 minutes after its close (`BUFFER_MINUTES`, `src/domain/session-policy/rules.ts:6`), and the Review opens only for a completed session. So the Review for a session opens at 16:30 ET, or 13:30 on an early close. The Starter plan's option prices are 15 minutes delayed, so they should be in from about 16:15. That leaves a quarter of an hour of margin. This is an inference from the plan's wording; the breakdown's T11.2.5 records it live on a trading day before any adapter work.

So every stored Mark is already for a completed session, and the Review never opens before the close plus 30 minutes. "Final" needs no new stored flag. What the spec lacks is three things:
- the price during the session (a new term, held apart from Marks);
- the rule that a fetched price becomes a Mark only when the provider stamps it at or after the close;
- that a failed or late fetch still opens the Review, with Manual Mark tasks.

**The proposed term is Provisional Price, not "provisional Mark" (Choice 1).** The glossary says a Mark is saved, and the user's rule says a provisional one never enters history. Calling it a Mark would change the glossary's Mark row and every rule built on "one effective Mark per Instrument and date". Screens may still say "provisional" beside the price (word W157).

Four items held a choice, marked **Choice 1**, **Choice 2**, **Choice 3** and **Choice 4**; each was agreed as recommended on 2026-11-28. The rejected options stay named under each.

There are 18 items: Market Data (items 1, 2, 3, 4, 5 and 13), Daily Review (item 6), the overview (item 7), the README (item 8), the UI contract (item 9), the glossary (item 10), the acceptance contract (items 11 and 12), ADR 0007 (item 14), the traceability record (item 15), Trade Analysis (item 16), Trade Views and Reporting (item 17), and the UI contract again (item 18). Items 13, 14 and 15 come from a subagent sweep of the rest of `specs/` (the README, the traceability record, ADR 0007 and the planning protocol). The sweep found that a scope change to frozen product semantics has to be recorded as a decision amendment and a traceability supersession, as revision 106 did for Estimates.

## Market Data (`specs/design/market-data.md`)

### 1. "Contract": the port also returns the price during the session (Choice 2)

Now, after the interface block:

> The Pricing Provider is an external request/response port. Streaming, webhooks, raw provider payloads, durable retrieval attempts, and provider-quality analytics are outside the contract.

Proposed:

> The Pricing Provider is an external request/response port. For a session that has not closed, the same operation may return the provider's latest price, stamped with its observation time; Market Data holds it only as a Provisional Price (see "Provisional prices"). Streaming, webhooks, raw provider payloads, durable retrieval attempts, and provider-quality analytics are outside the contract (plan decision 144).

**Choice 2.** The recommended text keeps the port at one operation: the adapter returns each observation with its time, and Market Data decides whether it is a closing observation or a provisional one.
- *Rejected:* a second port operation, `fetchLatestPrices`. It would change the operation counts in the overview, the README and the plan's adapter boundary, and every adapter would implement two calls where one serves.

### 2. "Observation model": a Provisional Price never fills a slot

Now, the last sentence of the Stale paragraph:

> Fill cost, a Bar close from another date, provider failure, zero, or a carried Mark never fills an exact-date slot.

Proposed:

> Fill cost, a Bar close from another date, provider failure, zero, a carried Mark, or a Provisional Price never fills an exact-date slot.

### 3. "Automatic recovery": only a close-stamped observation is saved

Now, the first paragraph's first sentence:

> `recover` receives a review date/as-of instant and per-Instrument earliest relevance bounds, not a trader-chosen range.

Proposed, one sentence added after it:

> `recover` receives a review date/as-of instant and per-Instrument earliest relevance bounds, not a trader-chosen range. A provider observation is a closing observation for a session only once that session has completed and, when the provider stamps the observation with a time, that stamp is at or after the session's close. An observation that fails either test is never saved as a Mark or a Daily Bar, and its key stays a gap until a closing observation or a Manual Mark arrives (plan decision 144).

### 4. A new section, "Provisional prices", placed after "Automatic recovery" (Choice 3)

Proposed:

> ## Provisional prices
>
> During a regular session that has not closed, when the trader asks, Market Data fetches the provider's latest price for the Instruments asked and holds each as a Provisional Price: the price, its observation time, and its `ProviderId`. Nothing is fetched on a timer. A Provisional Price is held only in memory while the application runs and is replaced by the next fetch. It is never saved, never becomes a Mark revision or a Daily Bar, and never enters a frame's evidence binding or digest, a series, history, a backup section, a session count, or Daily Review progress or completion. Its only use is the provisional valuation of the Open list and Open Trade Detail (Trade Views and Reporting). A Manual Mark can't be saved for a session that has not completed, so no Manual Mark competes with it. Once the session completes, its Provisional Prices are discarded, and only Marks saved under "Automatic recovery" and "Manual writes and precedence" count. With no provider configured, or with the provider failing, there is no Provisional Price; nothing else changes (plan decision 144).

**Choice 3.** The recommended text holds it in memory only.
- *Rejected:* a stored provisional record outside the Mark chains. Every reader of the `observations` store (frames, series, bindings, the backup section, Restore's validation, the rebuild) would need a rule to skip it, which means a second safeguard against a risk that "never stored" already removes. Its only gain is that a reload shows the last price before the next fetch, and a fetch on opening gives that anyway.

### 5. "Provider configuration": where the credential lives

Now, the paragraph's fourth sentence:

> Credential input is protected and write-only. It is never returned, exported, copied into diagnostics, or preserved in raw responses.

Proposed:

> Credential input is protected and write-only. It is held on the device outside every authoritative section, so it survives a migration and never reaches a backup; Restore leaves no credential for the restored configuration. It is never returned, exported, copied into diagnostics, or preserved in raw responses (plan decision 144).

## Daily Review (`specs/design/daily-review.md`)

### 6. "`open`": a late or failed fetch still opens the Review (Choice 4)

Now, the paragraph after the sequence diagram:

> Provider absence/failure yields a Ready view with Manual Mark tasks and safe diagnostics. Empty means no eligible Trades and no other required task; completed Reviews with eligible Trades remain Ready.

Proposed:

> Provider absence/failure, or a closing observation the provider has not yet published, yields a Ready view with Manual Mark tasks and safe diagnostics. The Review Date is a completed session, so every Mark the Review uses is a saved Mark for that session, never a Provisional Price. Empty means no eligible Trades and no other required task; completed Reviews with eligible Trades remain Ready (plan decision 144).

**Choice 4.** Read literally, the user's "the Review for a session opens only once its Marks are final" could mean the Review waits until the provider has answered. The recommended text keeps the spec's existing rules ("provider integration is optional", the offline guarantee): the Review opens once the session is complete, as now, and a Mark the provider has not supplied is a Manual task.
- *Rejected:* holding the Review closed until the provider answers. Offline, without a provider, or with the provider down, the Review would never open, which breaks the delivery contract's offline guarantee and "Provider integration is optional".

## Overview (`specs/design/overview.md`)

### 7. "Approved modules": the Pricing Provider row

Now:

> | Pricing Provider | External port | 1 | Fetch bounded closing observations and optional Daily Bars for Market Data without leaking provider-specific concepts. |

Proposed:

> | Pricing Provider | External port | 1 | Fetch bounded closing observations, optional Daily Bars, and during a session the latest price held as a Provisional Price, for Market Data without leaking provider-specific concepts. |

## README (`specs/README.md`)

### 8. Product boundaries: what is out of scope

Now, the first excluded item:

> - Live or streaming trading, intraday valuation replay, and theoretical option pricing as valuation or projection (ADR 0007 allows labelled Estimates that explain an observed Mark).

Proposed:

> - Live or streaming trading, intraday valuation replay, and theoretical option pricing as valuation or projection (ADR 0007 allows labelled Estimates that explain an observed Mark; during the session, at the trader's request, the Open list and Open Trade Detail may be valued from Provisional Prices, labelled provisional, which are never replayed, recorded, or saved).

## UI contract (`specs/design/ui-contract.md`)

### 9. "Numbers, availability, and graphs": how a Provisional Price shows

Now, the second paragraph's sentence:

> Acknowledged Unavailable is visibly a trader acknowledgment, not a price.

Proposed, one sentence added after it:

> Acknowledged Unavailable is visibly a trader acknowledgment, not a price. A Provisional Price, and every figure worked out from one, is labelled provisional with the prices' observation time and replaces the Mark-based figure rather than standing beside it. Both are gone once the session completes (plan decision 144).

## Glossary (`specs/glossary.md`)

### 10. "Market observations and valuation": a new row after **Stale** (Choice 1)

Proposed (decision 69 allows glossary additions):

> | **Provisional Price** | The provider's latest price for an Instrument during a regular session that has not closed, held only while the application runs. It is fetched only when the trader asks, labelled provisional wherever it shows, and never a Mark. It may value the Open list and Open Trade Detail, labelled provisional; it is never saved, backed up, counted, replayed, or used by the Daily Review or a report. Once the session completes, only that session's Mark counts. Added by plan decision 144. | Intraday Mark, live Mark, provisional Mark |

**Choice 1.**
- *Rejected:* "Provisional Mark". It conflicts with the Mark row ("one saved price observation") and with the invariant "One Instrument and Trading Date have at most one effective Mark".
- *Rejected:* redefining Mark to include unsaved prices. That reaches every rule built on the Mark.

## Acceptance contract (`specs/acceptance/acceptance-contract.md`)

### 11. A new scenario after AC-MARK-006

Proposed:

> ### AC-MARK-007 — a Provisional Price is never recorded
>
> - **Given:** a configured provider, Open Trades, and a regular session in progress.
> - **When:** the screens are opened, the trader asks for the latest prices, one moves past a Stop, the application reloads, the session closes, and the next Review opens; once with the provider's closing observation published, and once with it stamped before the close.
> - **Then:** nothing is fetched until the trader asks. Afterwards the Open list and Open Trade Detail show figures valued from the Provisional Prices, labelled provisional with their time, including the crossed Stop; every Mark, revision, evidence binding, recorded Deviation, Review completion, backup artifact and Journal store is unchanged. After the reload the figures are Mark-based again. After the close, recovery saves the close-stamped observation as the session's Mark; an observation stamped before the close is not saved, and its key is a Manual Mark task.
> - **Evidence:** fetched prices and their times, store dumps before and after, the backup artifact, the frames' bindings, and the Review's Mark tasks.

### 12. AC-MARK-005: the closing-stamp rule

Now, the **Then:** line:

> - **Then:** only valid eligible provider observations are appended; Manual keys are skipped; acknowledgments remain recoverable gaps; current Missing keys become Manual tasks; failures are transient diagnostics and create no Journal/provider-performance facts.

Proposed:

> - **Then:** only valid eligible provider observations that are closing observations (their session completed, and any time stamp at or after its close) are appended; Manual keys are skipped; acknowledgments remain recoverable gaps; current Missing keys become Manual tasks; failures are transient diagnostics and create no Journal/provider-performance facts.

## Added after the sweep of the rest of `specs/`

### 13. Market Data, "Contract": what the module owns

Now, the first sentence:

> Market Data owns observed closing evidence by exact Instrument and completed U.S. trading date: Marks, optional Daily Bars, explicit unavailable acknowledgments, source/revision history, Manual precedence, Expected Mark Date/Status, automatic provider recovery, and provider configuration.

Proposed:

> Market Data owns observed closing evidence by exact Instrument and completed U.S. trading date: Marks, optional Daily Bars, explicit unavailable acknowledgments, source/revision history, Manual precedence, Expected Mark Date/Status, automatic provider recovery, and provider configuration. It also holds, in memory only, the Provisional Prices of a session that has not closed (plan decision 144).

### 14. ADR 0007: an amendment paragraph at the end

Proposed, after the revision 106 amendment:

> Amended by plan revision 134 (2026-11-28). During a regular session that has not closed, at the trader's request, the application may fetch a Provisional Price from the configured provider. It is held only while the application runs and is never a Mark. The Open list and Open Trade Detail may be valued from it by the same rules as from Marks, an Instrument without one keeping its latest Mark: valuation, risk and reward, and condition status, each labelled provisional with the prices' time. A Provisional Price never enters the Plan Call, a recorded Deviation, a report, a replay, a series, Daily Review progress or completion, or a stored fact. Only Marks for completed sessions are valuation evidence.

### 15. Traceability (`specs/evaluation/traceability.md`): one supersession line

Proposed, added to "Known source supersessions":

> - The after-close scope stands. Plan revision 134 adds Provisional Prices fetched during the session at the trader's request, which may value the Open list and Open Trade Detail labelled provisional, and are never a Mark, never saved and never recorded (ADR 0007 amendment). No settled product decision is otherwise reopened.

## Added for the user's decisions of 2026-11-28

### 16. Trade Analysis (`specs/design/trade-analysis.md`), "`evaluate`": a provisional frame

Now:

> Current calculations use only remaining open exposure, effective Management Revisions, and eligible exact-date Marks. A stale observation is context, not valuation evidence.

Proposed:

> Current calculations use only remaining open exposure, effective Management Revisions, and eligible exact-date Marks. A stale observation is context, not valuation evidence. A caller may instead supply a frame of Provisional Prices for the session in progress; the result is a provisional evaluation by the same rules. An Instrument with no Provisional Price takes its latest eligible Mark in that frame, and only an Instrument with neither is Missing. The caller labels the result provisional and never records it (plan decision 144).

### 17. Trade Views and Reporting (`specs/design/trade-views-and-reporting.md`), "`getTradeDetail`": the provisional valuation

Now, the paragraph after the sequence diagram:

> The coordinator derives once and reuses state. Closed/Abandoned detail does not require current Marks. Reads never record a Deviation, settle Debt, or repair disagreement.

Proposed:

> The coordinator derives once and reuses state. Closed/Abandoned detail does not require current Marks. Reads never record a Deviation, settle Debt, or repair disagreement. During a regular session in which the trader has asked for the latest prices, the Open list and Open Trade Detail are valued from Market Data's Provisional Prices instead of Marks, with an Instrument that has none valued from its latest Mark and named as such. Every figure so valued is labelled provisional with the prices' time. The Open list keeps its attention order at the current Expected Mark Date. A provisional valuation is never bound as evidence and never used by the Daily Review, a replay or a report (plan decision 144).

### 18. UI contract, "Numbers, availability, and graphs": the candles switch

Now:

> Replay renders an exact Daily Bar as a candle, a close-only Mark as a point, and absence as a gap.

Proposed:

> Replay renders an exact Daily Bar as a candle, a close-only Mark as a point, and absence as a gap. The trader may turn candles off, and the Replay then draws every session with a Mark as a point; its textual equivalent still lists each Bar (plan decision 144).

## Not changed, and why

- **The Expected Mark Date and AC-MARK-001.** During a session the Expected Mark Date stays the latest completed session and is unchanged by a Provisional Price; a provisional valuation replaces the Mark-based figures on the Open list and Trade page.
- **Market Data's operation count (9) and the port's (1).** Provisional prices are fetched by `recover` with a `Current` context and returned in its result. Current frames carry them outside the binding (breakdown A331), so no operation is added.
- **"Manual writes and precedence".** It already lists the deliberate Manual valuation override, which D11 installs. The refusal of a Manual Mark before its session completes stays, so Manual stickiness never meets a Provisional Price.
- **Trade Analysis's code and inputs.** A provisional frame has the shape of a Mark frame; only item 16's sentence is added.
- **Trade Workflows' "latest Marks" and "the session's Underlying Mark", Performance Analysis's `EvaluationSetBinding`, and the Plan Call.** Each reads saved Marks. A Provisional Price is never one, so nothing else needs changing.
- **The README's "after-close journal".** The scope stays after-close. Item 8 says what is shown during the session, and item 15 records it.
