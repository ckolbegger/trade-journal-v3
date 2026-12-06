# D10 prefactor: pending decisions

Asked one at a time (decision 113 as amended by decision 115); the others are queued here.

## Q1 (T10P.2, T10P.3): the planned tests of an assigned Cash-Secured Put can't be built yet

**Status:** answered 2026-12-04: (a).

**Raised by:** T10P.2's subagent, which stopped before any edit.

**The question.** Four planned tests check what the app says about a Cash-Secured Put after it is assigned: the trader sold 1 MNO Nov 20 $45 Put (O-S), was assigned, and now owns 100 MNO shares and no put. The app can't record an assignment until D20 (decision 10), and no fact, builder or fixture for one exists (`derive.ts:148`: "Later variants add Assignment, Exercise, and cash settlement"; every Execution serves a Planned Leg), so no test can build that Trade. The cases:
- T10P.2: "it should give an assigned O-S's stock Position no Planned Leg id, and its put Position (now 0) the Planned Leg's".
- T10P.3: "it should answer stock yes and option no once O-S is assigned (100 shares, no put)"; "it should give the assigned O-S its put (held earlier) and MNO's stock as both held and an Underlying"; "it should answer both yes for that Trade Closed after the shares are sold".

**Options.**
- (a) **Test the same rules on Trades the app can record today, and leave the assigned cases to D20** (recommended). T10P.2's case becomes: O-S's put Position, back at 0 after its Expiration is recorded, still names the Short Put Planned Leg it served. T10P.3's become: O-S Closed by its Expiration answers option yes, stock no; its watched Instruments are the put (held earlier) and MNO as an Underlying only. The code still states the general rules (a Position lists the Planned Legs its Executions served, none when none; the lifecycle rule), but "a Position serving no Planned Leg" and "an Instrument both held and an Underlying" go untested until D10 or D20 can build such a Trade; D20's breakdown would add them. A plan revision (r142) rewords the four cases.
- (b) **Drop the four cases with no substitute**, D20 adds them. Less coverage now; also a revision.
- (c) **Add Assignment to the app now** so the cases can be built. A new kind of settlement fact: stored data, a spec change and D20's scope; outside this prefactor.

**Recommendation:** (a).

**What waits on it:** only those four cases. T10P.2 runs now with its other seven cases; the answer is carried out as T10P.2-D1 (and in T10P.3, or T10P.3-D1 if T10P.3 has run by then).

**Answer (the user, 2026-12-04):** "(a) - You should always implement based only on trades that the app can handle today." Recorded as decision 149, plan revision 142 (tag `claude-opus-5.5-plan-r142`), the breakdown's A369, with the rule saved as standing direction. T10P.2's case is replaced and added by follow-on T10P.2-D1; T10P.3's three cases are replaced by two (one has no substitute) and run in T10P.3 itself.

## Q2 (raised by the user): ocr reviews run on ChatGPT

**Status:** direction, 2026-12-04.

**The user's direction:** "The ocr code review should be done by ChatGPT, not by Claude models." Every review already passes `--provider chatgpt --model gpt-6.1-sol` (`.claude/agents/ocr-review.md`); the session-start `ocr llm test` had answered from ocr's default provider (Anthropic), which reviews don't use. The ChatGPT route was checked (`ocr llm models`, an `ocr-usage-wait.sh` probe: "ChatGPT review worked"; `provenance.md`), and each review's reported model is checked to be gpt-6.1-sol. No plan change.

## Q3 (T10P.4): a Trade whose saved status disagrees with its trades now shows a summary on the Open list

**Status:** answered 2026-12-05: (a).

**The question.** Since T10P.4, the Trade Summary ("Long 100 shares @ $50.25") comes from `derive`, which reads the lifecycle from the recorded trades. Before, each screen chose by the Trade's saved status. They differ only when the saved status and the trades disagree, the state the Open list marks "Records disagree" (AC-LIFE-003). The app repairs that state at the next commit for the Trade (decision 23) and at Restore, so it is rare. Example: a Trade saved as Open whose 100 XYZ shares, bought at $50.25, were all sold. Before: its Open row and its Review card showed no Trade summary, since nothing is held. Now: they show "Long 100 shares @ $50.25", what it traded, as the Closed list does.

**Options.**
- (a) **Keep the new behaviour** (recommended): one rule, `derive`'s, everywhere; the row names what the Trade traded beside its "Records disagree" badge, which tells the trader more than a blank. No work.
- (b) **Restore today's blank**: the Open row and the Review card show no summary when the trades say the Trade is no longer open. A follow-on T10P.4-D1 makes those two callers drop the summary when the derived lifecycle isn't Open, a "which lifecycle" choice outside `derive`.

**Recommendation:** (a).

**What waits on it:** nothing; T10P.5 goes on. An answer of (b) becomes T10P.4-D1.

**Answer (the user, 2026-12-05):** "a". Recorded as decision 150, plan revision 143 (tag `claude-opus-5.5-plan-r143`), the breakdown's A370. No task.

## Q4 (T10P.7): "to open" / "to close" on a Trade whose records can't be replayed

**Status:** answered 2026-12-05: (a).

**The question.** Since T10P.7, the words "Buy to open" and "Sell to close" come from Lot matching in `derive` (which Lot an Execution opens or closes), not from the Plan's Leg side. A Trade whose recorded facts can't be replayed (the app shows it as incoherent: for example a sale of more contracts than were bought) has no Lot matching, so its option Executions lose the role. Example: a Trade that bought 1 XYZ Nov 20 $55 Call and then recorded a sale of 2. Before: Trade Detail's Executions read "Buy to open 1 XYZ Nov 20 $55 Call" and "Sell to close 2 …". Now: "Buy 1 XYZ Nov 20 $55 Call" and "Sell 2 …". Stock Executions are unaffected (they never carry the role). No existing test pinned the old words.

**Options.**
- (a) **Keep the new words** (recommended): the role is a statement about Lots, which an incoherent Trade can't make; the plain "Buy"/"Sell" is accurate, and the Trade is already flagged for repair. No work.
- (b) **Keep today's words**: `derive` gives incoherent facts an effect by the old rule (a buy on a Long Leg opens, a sell closes, the reverse for Short), inside Trade Analysis. A follow-on T10P.7-D1.

**Recommendation:** (a).

**What waits on it:** nothing; T10P.8 goes on. An answer of (b) becomes T10P.7-D1.

**Answer (the user, 2026-12-05):** "(a)". Recorded as decision 151, plan revision 144 (tag `claude-opus-5.5-plan-r144`), the breakdown's A371. No task.

## Q5 (T10P.12): the "Stale context" line after a contract's expiration

**Status:** answered 2026-12-05: (a).

**The question.** Since T10P.12, `evaluate` reports a price entry only for the Instruments a Trade needs priced; past a contract's expiration it needs none (A354: the settlement decides the outcome). The Today drawer's "Stale context" line came from the old single observation, so it now disappears in one case. Example: O-C (2 XYZ Nov 20 $55 Calls). Thursday Nov 19's call Mark is $1.20; Friday Nov 20's call Mark was never saved. On Monday Nov 23 at 11:00 the trader opens the Trade (Settlement Due, the expiration not yet recorded) and presses Get latest prices: XYZ gets a Provisional Price, the call none. Before: the Today drawer showed "Stale context: $1.20 from Thu Nov 19 close (stale, not used in any current figure)". Now: no such line. Everything else is the same (the Settlement Due panel, the figures shown as Settlement Due, the "Mark missing" link). Group 4 does not touch this line.

**Options.**
- (a) **Drop the line past expiration** (recommended): once the contract has expired, its last price before expiry feeds no figure and the settlement is what's owed; A354 already says nothing is required then. No work.
- (b) **Keep the line**: `evaluate` still reports an entry for a held contract past its expiration, with its older Mark, used by no figure. A follow-on T10P.12-D1.

**Recommendation:** (a).

**What waits on it:** nothing; T10P.13 goes on. An answer of (b) becomes T10P.12-D1.

**Answer (the user, 2026-12-05):** "For Q5 my answer is (a)". Recorded as decision 152, plan revision 145 (tag `claude-opus-5.5-plan-r145`), the breakdown's A372. No task.

## Q6 (T10P.16): Trade Detail's meter needs its own valuation of the Trade

**Status:** answered 2026-12-05: (a). Recorded as decision 153, revision 146 (tag `claude-opus-5.5-plan-r146`), A373. No task: `replayTrade`'s `meterOf` keeps its own `valueTrade`, and T10P.16's grep prints `function meterOf`.

**Raised by:** T10P.16's subagent, which stopped before any edit; its two cases came from a throwaway test of the current code, deleted.

**The question.** Trade Detail values the Trade a second time only to build the meter on the Conditions card. The plan removes that second valuation, believing the Replay already holds what the meter needs. In two cases that happen today it doesn't, and removing it would change the meter:
- **No completed session yet.** A Trade entered Mon Oct 12 at 10:00 and opened at noon. Today the Conditions card shows the dashed "awaiting first Marks" meter, Stop at −$251.00 and Target at +$599.00 (the dashed track is pinned by `conditions.props.test.ts`, "should show the dashed track at the top of the card on an Open Detail awaiting its first Marks"). The Replay has no session yet, so without the valuation there would be no meter.
- **Shares bought after the last completed close.** Shares held at Monday's close, more bought Tuesday morning. Today the meter's Stop and Target cover everything held now (−$472.00 and +$718.00). The Replay's newest session is Monday's, before the purchase, so it would give −$251.00 and +$599.00.

**Options.**
- (a) **Keep that valuation** (recommended). The meter is still built once, by the one meter function; Detail's meter stays exactly as today; no store request is added (the valuation is answered from the cache, as now). Only this one removal is dropped. The plan already expects the call to remain: T10P.21 removes "the `settlement.length > 0` check left by T10P.16", which reads this valuation's result.
- (b) **Have the Replay carry the Trade's evaluation at the Expected Mark Date with today's facts**, so Detail needs no second valuation. Screens unchanged; a larger change to the Replay, needing its own design.
- (c) **Build Detail's meter in `getTradeDetail` instead.** One more store read per Detail page, breaking the pinned request counts, and against A365.

**Recommendation:** (a).

**What waits on it:** only that removal (`replayTrade`'s `valueTrade` in `meterOf`, `trade-views.ts`). T10P.16 runs now with the call kept and the rest of the task done; the grep `grep -nE 'provisionalMeterOf|function meterOf' src/coordinators/trade-views/trade-views.ts` prints `function meterOf` until this is answered. An answer of (b) or (c) becomes T10P.16-D1.

## Q7 (T10P.23): remove the new details no screen reads yet?

**Status:** answered 2026-12-05: (a), with the user's request "Please add a note for the deferred items into D10 and D20's plan sections" (confirmed: "yes, (a), add the notes"). Recorded as decision 154, revision 147 (tag `claude-opus-5.5-plan-r147`), A374; notes added to D10's and D20's sections of `implementation-plan.md`. No task.

**Raised by:** the gate's unused-code audit (recorded in `structural.md` under T10P.23).

**The question.** The prefactor's new answers about a Trade carry some details that no screen shows yet. Take D7's short put Trade: 2 MNO Nov 20 $45 Puts sold at $1.25, Stop MNO $42, Target MNO $50. Its answers now say, among the rest:
- the Planned Leg's role, "Short Put";
- the put Position's own expiration, Fri Nov 20 (the screens read the Trade's nearest expiration instead);
- "holds stock: no" (the screens read "holds option");
- a copy of what is held inside the holdings answer, beside the list the screens already read;
- for the put's Mark used on Fri Nov 13: which session it belongs to, where it came from (typed or fetched) and its revision (the screens read only the price);
- for a Provisional Price: the time it was fetched (the screens read only the price).

Every screen looks the same with or without them. You agreed these details in the design (Q9, Q10 and Q15 of the prefactor's design, and the Planned Leg and Position descriptions), and the breakdown's tests check them. For example, "it should give a Mark's session, source and revision" and "it should give O-S's Planned Leg its id, its role (Short Put) …". But the gate rule says unused code this prefactor added is removed before the gate's full run.

**Options.**
- (a) **Keep them** (recommended). They are the answers you agreed for D10, which shows several contracts at once and will read the role, each Position's expiration and "holds stock". The tests that use a Mark's session and revision to prove which session's Mark valued a figure keep that proof. If they were removed, D10 would add them back. The gate records them as agreed details D10 reads, not as unused code. Cost: about a dozen fields nothing reads until D10.
- (b) **Remove them now** (T10P.23-F1, Full). This follows the gate rule's letter, with about 50 lines of product code, small edits to about 20 test files and 176 lines of six saved snapshots. Screens and stored data are unchanged. The tests lose the check of which session's Mark valued a figure, and D10 adds back what it needs.

**Recommendation:** (a).

**In code:** rows 1 to 7 of the audit. `DerivedHoldings.positions` and `holdsStock` (`derive.ts`); `InstrumentPosition.expiration`; `PlannedLeg.role` (also copied by `replay-series.ts`); the Mark price's `session`, `source`, `revisionId` and `revisionNumber` and the `MarkEvidence.source` type field (`evaluate.ts`); `ProvisionalEvidence.observedAt`.

**What waits on it:** the gate (T10P.23): an answer of (b) adds T10P.23-F1 before the gate's full run.
