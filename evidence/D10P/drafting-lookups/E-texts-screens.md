# E. Texts and screen groundwork for the D10 prefactor's group 4 (four changes on screen)

Worktree: claude-opus-5.5 at HEAD on top of tag claude-opus-5.5-d11 (acc25e5c). Read-only lookup. Design record read: plan/D10-prefactor-design.md sections 2 (lines 18 to 30), 5.2 (130 to 142), 5.3 (144 to 154), 5.4 (156 to 162), 7 (177 to 216).

Legend for the "changes?" column: **CHANGES** = this expectation's value changes under the settled rules; **new case** = the rule needs a case that does not exist; **stays** = still true under the settled rules (keep and run); **check** = depends on a detail the breakdown must fix.

---

## 1. The P&L card's since line, and every Change measured from the session just before (Q1, Q19; Full)

### 1a. Strings rendered today, with source

| String (example) | Built at | Approved row |
|---|---|---|
| "+$169.35 since Mon Oct 12" (the P&L card's `.pnl-line`) | src/ui/cockpit/rail/pnl.props.ts:60: `line: \`${signed(money)(change.dollars)} since ${shortDate(change.since)}\``, with `change = replay?.sessions.at(-1)?.change` (:49). Shown only when `pnl.kind === 'Value'` and `change` is set. | **W3**, plan/D08P-trade-detail-cockpit.md:166 ('Line "+$169.35 since Mon Oct 12" … With an unavailable Trade P&L, the reason at the `figure` length and no change line.') (plan/D07S-option-price-stops-and-targets.md:113 is an unrelated older W3, a field error.) |
| "Trade P&L once the Mon Oct 12 session ends" | pnl.props.ts:52 (`firstMarksDue`) | W3 (revision 91); unchanged by Q1/Q19 (design 2.1) |
| "Settlement Due: MNO Nov 20 $45 Put" / "Trade P&L once the expiration is recorded" | pnl.props.ts:55 | **W4**, plan/D08P-trade-detail-cockpit.md:167 |
| "+$340.00 at the Tue Nov 10 Marks" (dated line, when today's figure is unavailable) | pnl.props.ts:39-45 | **W22**, plan/D08R-trade-detail-refactor.md:144 |
| Marks table headings "Today, Thu Oct 15" / "Yesterday, Wed Oct 14" / "Change"; a cell with no Mark "—" | src/ui/cockpit/drawers/today.props.ts:92 (headings), :110 (`todayHeadingOf`), :77-90 (`change`) | **W29**, plan/D08R-trade-detail-refactor.md:151; W8 (columns incl. "Change"), plan/D08P-trade-detail-cockpit.md:171 |
| Change cell "+0.50" (Underlying on an option Trade, no "$") / "+$0.30" (contract, or stock) | today.props.ts:78 (format), :87-89 (Marks alone: `markOf(today, instrument)?.change`, "—" unless `against.since === columns.yesterday`), :80-85 (while provisional: Provisional Price minus the Yesterday Mark, **subtracted in UI props**) | W29 |
| Settlement Due Underlying row's Change | today.props.ts:135 from `view.settlementUnderlying.change` (trade-views.ts:522, `settlementUnderlyingOf`; :937) | W25/W29 |
| Provisional Today cell "$57.80 at 2:15 PM · provisional"; Mark-valued "… · mark as of Nov 27" | today.props.ts:98-107 (`provisionalCellOf`), src/ui/useLatestPrices.ts:22-23 (`provisionalAt`) | **W157**, plan/D11-pricing-provider.md:184; **W178**, plan/D11-pricing-provider.md:205 |
| Meter hover/name "… Up from +$850.00 on Thu Nov 12." / "Down from" / "Level with"; "Session before {P&L} on {date}." when now is unavailable or has no direction | src/ui/cockpit/meter/meter.tsx:27 (`DIRECTION_WORDS`), :39-42 (`nameOf`; :40 picks "Session before" when `now.kind === 'Unavailable' \|\| !previous.direction`); tick drawn at meter.tsx:68 (`data-testid="meter-previous"`) | **W51**, plan/D09-trade-replay.md:184 ("Up from +$850.00 on Thu Nov 12."). The "Session before" lead has **no approved row**: `git grep "Session before" -- plan specs` prints nothing. |
| Meter props (date label, direction) | src/ui/cockpit/meter/meter.props.ts:33 (`previous` → `dateLabel: shortDate(previous.tradingDate)`, `direction`) | W51 |

Not part of this task (they also print "since", but read the Replay's own per-session change, `ReplaySession.change` / `ReplayMark.change`, which design 5.3 does not list): the Replay readout ("up $261.00 since Mon Nov 9", W48 since line "Since Fri Nov 13: Trade P&L −$150.00.", src/ui/cockpit/replay/since-line.props.ts:43), the journal cards ("−$120.00 since Tue Nov 10"), the Review card's "Now" Marks line (src/ui/screens/now-box.props.ts:189-196). **If the task changed `replay-series.ts:204` itself (the skip over a session with no figure), every hit marked "Replay" below would change too.** The design moves the four figures to Valuation's "before" instead (5.3), so those stay.

### 1b. Expectations that hold the old strings, and whether they change

| Hit (file:line) | Case title | Changes? |
|---|---|---|
| e2e/d8p/cockpit.spec.ts:57 | (B8P cockpit at Thursday) `detail.pnlLine` "+$30.00 since Wed Oct 14" | stays (Marks alone, no gap) |
| e2e/d8r/rail.spec.ts:32 | rail spec, "+$30.00 since Wed Oct 14" | stays |
| e2e/d8p/history.spec.ts:70, :74 | journal cards "+$30.00 since Wed Oct 14", "+$169.35 since Mon Oct 12" (Replay change) | stays (Replay) |
| src/ui/cockpit/rail/pnl.props.test.tsx:47-50 | 'should show O-C3's Trade P&L $188.05 with "+$169.35 since Mon Oct 12" and "1 of 2 contracts open"' (fixture `change` at :34) | stays in value; **its input changes shape** (the card will read Valuation's before, not `PnlReplay.sessions.at(-1).change`) |
| src/ui/cockpit/rail/pnl.props.test.tsx:60 | 'should show the reason at the figure length and no change line when the current Trade P&L is unavailable' | stays |
| (none) | the since line **while provisional** ("+$100.00 since Wed Oct 14" in design 2.1's example) | **new case** (Q1) |
| src/ui/screens/TradeDetail.test.tsx:167, :201, :226, :883 (fixture `replay()` :65-84: Mon 10-12 $50, **Tue 10-13 and Wed 10-14 with no Mark** (:77-78, `tradePnl` Unavailable), Thu 10-15 $250 with `change: { since: '2026-10-12', dollars: 200 }` :79) | 'should read replayTrade with the Detail…' (it L162), 'should read both again when replayTrade answers ChangedDuringAssembly' (L190), 'should show the rest of the cockpit while the replay is pending' (L208; :217 asserts the line absent while pending), 'should keep the tab chosen while the replay was loading…' (L878): all find "+$200.00 since Mon Oct 12" | **CHANGES** under Q19 case 1: the session just before Thu (Wed 10-14) has no figure, so no since line. These four cases use the line only as "the replay arrived" signal; the task either re-points them at another replay-only text or gives the fixture a Wed figure, and records the reason. |
| (none) | no since line when the session just before has no Trade P&L (design 5.3 worked example: "$500.00", no line, today "+$300.00 since Tue Oct 13") | **new case** (Q19 case 1) at the card's new input |
| e2e/d9/gaps.spec.ts:18-19 | Replay readout " up $261.00 since Mon Nov 9" after a gap | stays (Replay) |
| tests/integration/d9/gaps.test.ts:41, :56 | `wednesday.change` = since 2026-11-09, $261 | stays (Replay) |
| tests/integration/d8p/replay.test.ts:55, :59 | Replay sessions' `change` | stays (Replay) |
| src/domain/trade-analysis/replay-series.test.ts:70-73; src/coordinators/trade-views/replay-trade.test.ts:165-168 | Replay marks' `change` | stays (Replay) |
| src/ui/cockpit/replay/*.test.ts(x), src/ui/cockpit/journal-cards.props.test.tsx:83, :87 | Replay readout, since line W48, journal cards | stays (Replay) |
| e2e/d8r/today.spec.ts:16-17 | Marks table Thu: `['57.90','57.40','+0.50']`, `['$3.20','$2.90','+$0.30']` | stays |
| e2e/d8r/today.spec.ts:30-31, :39-40, :54-55; e2e/d4/expected-mark.spec.ts:38; e2e/d8p/states.spec.ts:52, :83, :156; e2e/d8r/states.spec.ts:52-53 | Change "—" (session not ended / Saturday / no Marks / Settlement Due / Closed) | stays |
| src/ui/cockpit/drawers/today.props.test.ts:127 | 'should show a change only against the compared session when an Instrument had no Mark then' | stays in value (Marks table already gives "—" in case 1, design 5.3); input moves to Valuation |
| today.props.test.ts:195, :209, :223, :237, :360, :375, :438 | Marks table cases (W29, Settlement Due, Closed) | stays in value; inputs move |
| (none) | Marks table Change while provisional (Provisional Price minus Yesterday's Mark), today computed in today.props.ts:80-85 | stays in value; covered by e2e/d11 only indirectly. A case at the new interface is needed before today.props.ts's subtraction is deleted (design 7.1). |
| e2e/d9/open-list.spec.ts:10-13 | 'should list the Open Trades in the Review's order …' meter names "Up from +$982.00 on Thu Nov 12." etc. | stays (Marks alone; the session before has a figure) |
| e2e/d9/meter-detail.spec.ts:8, :18-19 | 'should show the meter at the top of the Conditions card …' "Down from +$1,138.00 on Fri Nov 13." | stays |
| e2e/d9/meter-detail.spec.ts:43 | 'should show the dashed track on a day with a missing Mark …' "Session before +$988.00 on Mon Nov 16." (newest session Tue 11-17 has no Mark; the session just before, Mon 11-16, has one) | stays (Q19 picks Mon 11-16 too) |
| src/ui/cockpit/meter/meter.test.tsx:137, :146 | meter words, "Up from", "Session before" (props-level) | stays |
| src/ui/cockpit/rail/conditions.props.test.ts:270, :305, :308 | Conditions card meter words (props-level, reading given) | stays |
| src/ui/screens/ReviewCardMeter.test.tsx:126, :136; src/ui/screens/TradeList.test.tsx:868, :881 | meter names "Up from +$850.00 on Fri Oct 9." (props-level) | stays |
| src/coordinators/valuation/meter.test.ts:68 | 'should give no earlier result when the session before has no figure' | stays (already Q19's rule) |
| src/coordinators/trade-views/replay-trade.test.ts:447-461 | "should carry the meter reading on an Open Trade's replay, with the session before's result taken from the replay …" (`previous` = `sessions.at(-2).tradePnl`) | stays in value; the reading moves to Valuation |
| src/coordinators/trade-views/open-order.test.ts:183, :225 | Open list meter `previous` (2026-11-13 $1,138 Down; 2026-10-09 ×3) | stays |
| src/coordinators/trade-views/provisional.test.ts:261; tests/integration/d11/provisional.test.ts:142 | provisional meter `previous` = Monday's Mark-based $199 | stays (Q19: while provisional, before = `marks`) |
| (none found) | Open list tick **when nothing was held at the earlier close** (Q19 case 2: Detail's Replay shows a tick at the realized P&L, the Open list none) | **new case**; **CHANGES** the Open row's meter (gains a tick). Among every `previous` assertion (section 8, the `previous` grep), none is a Trade with nothing held at the earlier close. |
| tests/integration/d9/meter.test.ts:54 ('I9.10 should list the Open Trades in the Review walk order, each with the A260 meter reading…', it L47: `expect(item.meter).toEqual(walk.find(…).meter)`); src/coordinators/trade-views/open-order.test.ts:186 ('should carry each item band, reasons and meter reading', it L173: Open item meter toEqual the Review's walked meter) | Open row meter == Review card meter | **check**: stays for these fixtures (something held at the earlier close; before the Q18 day). Q19 case 2 makes the Open list follow the Replay's rule while "the Daily Review keeps its own rules" (design 5.3), so the two may differ for a Trade with nothing held at the earlier close; Q18/Q25 hold the same reading on both. |

### 1c. Figure sources today (for "which Valuation field supplies it")

| Figure | Today's source |
|---|---|
| P&L card headline | `getTradeDetail` → `view.current.evaluation.currentMarkedPnl` (pnl.props.ts:48), filled at trade-views.ts:924 as `valuation.provisional?.evaluation ?? evaluation` |
| Since line | `replayTrade` → `view.sessions.at(-1).change` (pnl.props.ts:49), built at src/domain/trade-analysis/replay-series.ts:204 (`tradePnl − lastFigure`, skipping sessions with no figure, :188-205); `tradePnl` = held ? `evaluation.currentMarkedPnl` : realized (:203) |
| Marks table Today/Yesterday cells | `replayTrade` → `sessions[date === marksColumns.today/yesterday].marks[].resolution`; columns from `getTradeDetail` → `view.marksColumns`; provisional Today cell from `view.current.provisional.prices[]` / `.markValued` and `view.current.mark` / `.underlyingMark` |
| Marks table Change (Marks alone) | `replayTrade` → `sessions[today].marks[].change` (replay-series.ts:401-408, `markOf`, since the Instrument's last Available Mark), shown only when `change.since === marksColumns.yesterday` (today.props.ts:88) |
| Marks table Change (provisional) | `view.current.provisional.prices[].price` minus the Yesterday session's Mark, subtracted in today.props.ts:80-85 |
| Marks table Change (Settlement Due Underlying) | `getTradeDetail` → `view.settlementUnderlying.change` (trade-views.ts:522, :937) |
| Detail meter (Marks alone) | `replayTrade` → `view.meter` (trade-views.ts:965 → `meterOf` :464-470: a second `valueTrade(session, analysis)` and `before = replay.sessions.at(-2)` with `currentMarkedPnl: before.tradePnl`) |
| Detail meter (provisional) | `getTradeDetail` → `view.current.provisional.meter` (trade-views.ts:925, `provisionalMeterOf` :600-602, before = Mark-based `evaluation` dated `session.tradingDate`); chosen in src/ui/cockpit/rail/conditions.props.ts:105 (`view.current.provisional?.meter ?? replay?.meter`) |
| Open row meter | `browseTrades` → `items[].meter` (trade-views.ts:1020: provisional → `meterReadingOf(provisional.evaluation, {session.tradingDate, valuation.evaluation})`; else `meterReadingOf(valuation.evaluation, before)`, before from `valueTrade(beforeSession, …, {factsAtClose, skipDatedLine})` :1002, :1009, :1017-1018) |
| Review card meter | `DailyReview.open` → `trades[].meter` (src/coordinators/daily-review/daily-review.ts:725, `meterReadingOf(valuation.evaluation, before)`, before :447-452); dated close: `datedLastClose.meter` (:386-387, no before); drawn by src/ui/screens/ReviewCard.tsx:109 (header) and now-box.props.ts:179-186, :202 (Now box) |
| Meter words | `MeterReading.previous.{tradingDate,pnl,direction}` (src/coordinators/valuation/meter.ts:15-22, :47-49) |

---

## 2. The Open list's order and its note (Q2; Full)

### 2a. Strings

| String | Built at | Approved row |
|---|---|---|
| "In the Review's order" (`<p className="list-order">`, above the table, Open tab only) | src/ui/screens/TradeList.tsx:257 | **W52**, plan/D09-trade-replay.md:185 ('The heading "Open Trades" gains the line "In the Review's order".') |
| "Prices at 9:40 AM · provisional" (one line, latest `pricesAt` of the provisional rows) | TradeList.tsx:242 (latest), :258; words src/ui/useLatestPrices.ts:34 (`pricesAtLine`) and :22-23 (`provisionalAt`) | **W157**, plan/D11-pricing-provider.md:184 |
| Row figure "P&L −$251.00 · −1.26R · provisional" | TradeList.tsx:353 (`provisionalWord`), :357-371 (`Pnl`); in `openRowsOf` :179 | W157 (T11.36-B6) |
| " · mark as of Oct 12" | TradeList.tsx:350 (`markNote`) | **W178**, plan/D11-pricing-provider.md:205 |
| Badges "Stop breached", "Target reached", "Settlement Due" (label length), "Mark missing" | TradeList.tsx:377-384 (`statusBadgesOf`) | — |

The order: trade-views.ts:606-608 (`byAttentionOrder`), attention at :1023 from **`valuation.evaluation`** (Mark-based) while the row's figures and meter come from `valuation.provisional?.evaluation` (:1020, :1022). The note's provisional wording is left to the breakdown (design 2.2; drafting handoff item 4); its nearest approved row is W52.

### 2b. Expectations

| Hit | Case title | Changes? |
|---|---|---|
| src/coordinators/trade-views/provisional.test.ts:222-239 | 'should keep the Open list attention order from the Mark-based valuation' (`expect(items.map(u)).toEqual(orderBefore)` :236; same band :238) | **CHANGES** (the priced row, now past its Stop, moves first) — named in design 2.2 and 7.1 |
| src/ui/screens/TradeList.test.tsx:887-891 | 'should show the rows in the order the read returns them, under In the Review order' | stays on Marks alone; **new case** for the note's provisional words |
| src/ui/screens/TradeList.test.tsx:930 | (within 'should show no meter on the Planned and Closed lists', :917) `queryByText("In the Review's order")` null | stays |
| e2e/d9/open-list.spec.ts:35, :41 | 'should list the Open Trades in the Review's order under the line In the Review's order, each row's meter named per W51' | stays (no provisional prices) |
| e2e/d95/open-list.spec.ts:14 | 'should list the Open Trades past the Stop, then at the Target, and an Exit not carried out first, at 1280 and 375 wide' | stays |
| src/coordinators/trade-views/open-order.test.ts:20-229 (all) | the Review's order cases (T95.22, A301, A262) | stays (Marks alone) |
| e2e/d11/provisional.spec.ts:33 | 'should show nothing provisional until Get latest prices is pressed, then value the Open list and a Trade page …' (rows found by name, no order asserted; ABC breached below its Stop) | stays as written; it is the natural place for a browser check of the new order and note (ABC −$251 past its Stop vs DEF +$99) |
| e2e/d11/provisional.spec.ts:164 | 'should show the Mark-based figures again when the session completes while the list stays open' | stays; order returns to Mark-based after 16:40 |
| src/ui/screens/TradeListLatestPrices.test.tsx | T11.26 (A341, A346, A347; W157, W173-W178); no order or note assertion (grep :89 is call order only) | stays; a note change after a press may want a case here |
| A347 checks | `git grep A347` in tests finds only comments: provisional.test.ts:16, TradeListLatestPrices.test.tsx:12. The behavioural check is provisional.test.ts:222. | see above |

### 2c. Sources
Row figures: `browseTrades` → `items[].current` (`openItem(... valuation.provisional?.evaluation ?? valuation.evaluation ...)`, trade-views.ts:1022) and `items[].current.provisional` (`{markValued, prices, pricesAt}`, :604). Order/attention: `items[].attention` (:1023, `attentionOf(valuation.state, valuation.evaluation, …)`), sorted by `byAttentionOrder` (:607). Under Q2 the attention's evaluation becomes Valuation's `current` (design 5.4).

---

## 3. Trade Detail's meter while a contract is due for settlement (Q17; Full)

### 3a. Today
- Dropped at src/coordinators/trade-views/trade-views.ts:467: `if (valuation.kind !== 'Valued' || valuation.settlement.length > 0 || !valuation.evaluation.outcomes || !valuation.evaluation.standing) return undefined;` (comment :462-463 "A Closed Trade and a contract due for settlement have none"). Provisional path: `provisionalMeterOf` :600-602 (dead guard and the wrong comment at :600, per design 5.2).
- Rendered (when present) at the top of the Conditions card: src/ui/cockpit/rail/conditions.props.ts:105-110 (`reading = view.current.provisional?.meter ?? replay?.meter`; `meterProps(reading, 'detail', …)`), :114 (Closed has none).
- The Settlement Due panel and figures beside it: P&L card "Settlement Due: MNO Nov 20 $45 Put" / "Trade P&L once the expiration is recorded" (pnl.props.ts:55, W4); Conditions note "The contract expired, so its conditions are no longer measured." (asserted e2e/d8p/states.spec.ts:62).
- Approved words for the meter: W51 (plan/D09-trade-replay.md:184). Worked example (design 5.2): "P&L +$248.70, past the Target by $0.00. Stop −$351.30, Target +$248.70." on both screens.

### 3b. Expectations
| Hit | Case | Changes? |
|---|---|---|
| src/coordinators/trade-views/replay-trade.test.ts:447-461 | "should carry the meter reading on an Open Trade's replay … and none on a Closed Trade's" (Closed only) | stays |
| src/ui/cockpit/rail/conditions.props.test.ts:293 | 'should show no meter on a Planned or a Closed Detail' | stays |
| e2e/d8p/states.spec.ts:27 ff. (`test.describe('B8P.4 States')`, Settlement Due at Mon Nov 23 17:00, :30-62) | asserts the P&L card, Marks table, conditions note; **no meter assertion** | stays; a Detail meter now appears in its Conditions card (on that day it is the held expiration reading, section 4) |
| e2e/d8r/responsive-a11y.spec.ts:122 | step 'Settlement Due: O-S2X at Mon 11-23' (axe and layout) | check: the added meter must pass axe/no sideways scroll |
| tests/integration/d9/lifetime.test.ts:54 | 'I9.5 should report R-DALE-U as Settlement Due …' (no meter assertion) | stays |
| (none found) | Detail meter on the expiration day after the close while due, e.g. Fri Nov 20 after the close | **new case**. Every `.meter` / `meter).toBeUndefined` / `toHaveProperty('meter')` assertion is listed in section 8; the only "no meter" assertions are a Closed replay (replay-trade.test.ts:461), Planned/Closed lists (open-order.test.ts:208), incoherent Trades (open-order.test.ts:157, daily-review.test.ts:1192) and Planned/Closed Detail (conditions.props.test.ts:293). None pins Detail's missing meter while due. |

Source: `replayTrade` → `view.meter` (trade-views.ts:965); the new rule removes the `settlement.length > 0` drop at :467.

---

## 4. The meter after expiration: hold the expiration session's reading (Q18, Q25; Full)

### 4a. Today
- `now` = `Unavailable(SettlementDue)` from `evaluate` (design cites evaluate.ts:314-316, :333); words src/ui/calculation-words.ts:60-63: label "Settlement Due" (:61), figure "Settlement Due: " + instrument (:62) → "Settlement Due: MNO Nov 20 $45 Put", sentence "Settlement Due for … which expired Fri Nov 20" (:63). The meter shows the `figure` form via meter.props.ts:26 (`calculation(now, money, timeZone)`) and meter.tsx:33; track `data-state="empty"`, no pointer (meter.tsx:49-51, :72).
- After "now", meter.tsx:40 uses "Session before {P&L} on {date}." (now unavailable). For the Open list after expiration the tick is the calendar's previous session (often none); for the Review card the tick is present only on a Monday Review after a Friday expiration (design 5.2).
- Where it shows: Detail (dropped today, section 3), Open row (TradeList.tsx:282, :304, :310, from `items[].meter`), Review card header (ReviewCard.tsx:109, :165) and the Now box (ReviewCard.tsx:339, :366; now-box.props.ts:179-186, :202).
- New text: "at expiration, Fri Nov 20" (design 5.2; drafting handoff line 73). **No approved row and no existing expectation**: `git grep -n -E "at expiration, " -- e2e tests src/**/*.test.*` finds only comments (e2e/d8p/cockpit.spec.ts:10, plan-option.test.ts:200, tests/integration/d7/rejections.test.ts:48). Nearest approved rows: W51 (the meter sentence, its "on {date}" form) and W90 "Fri Nov 20 · expired" (plan/D09.5-daily-review-redesign.md:256), W25 "Expired Fri Nov 20" (plan/D08R-trade-detail-refactor.md:147).

### 4b. Expectations
| Hit | Case | Changes? |
|---|---|---|
| e2e/d9/open-list.spec.ts:52-69 | 'should show the dashed track on a Settlement Due row' (R-DALE-U, Marks saved to Thu 11-19, read Mon 11-23 17:00): `data-state` empty :65, dashed :66, no pointer :67 | **check**: the expiration session Fri 11-20 has **no Marks** in this fixture, so under Q18 the meter "holds that state too (no marker)": the three assertions stay, but the meter's name changes (not asserted). The file header comment :8 ("a Settlement Due row has the dashed track") becomes untrue as a general rule. |
| src/ui/screens/TradeList.test.tsx:894-901 | 'should show the dashed track on a row with no Mark or a Settlement Due contract' (reading given with `now: Unavailable SettlementDue`) | **check**: props-level; stays only if a SettlementDue `now` can still reach the UI. If the reading type changes (held reading + date), this fixture changes. |
| src/ui/screens/TradeList.test.tsx:904-910 | 'should show the dashed track named by the Settlement Due reason on a Settlement Due contract row' | **CHANGES / removed** under Q18 (the row no longer reads "Settlement Due: …" in the meter) |
| src/ui/calculation-words.test.ts:162 | 'Settlement Due: XYZ Nov 20 $55 Call' (figure words) | stays (the P&L figure still reads "Settlement Due", design 5.2) |
| src/ui/cockpit/rail/pnl.props.test.tsx:165, :174; e2e/d8p/states.spec.ts:58; e2e/d7/settlement-due.spec.ts:48, :51; plan-risk/payoff tests | "Settlement Due: …" figures outside the meter | stays |
| src/coordinators/daily-review/settlement.test.ts:356 | 'should give the dated last close the meter reading at that close' | stays |
| src/coordinators/daily-review/meter.test.ts, daily-review.test.ts:848, :1129 | Review meter readings (no Settlement Due case) | stays |
| (none) | held reading on Detail, Open row and Review card, the day after expiration and later, labelled "at expiration, Fri Nov 20"; the no-Marks expiration session; once the settlement is recorded (Closed, no meter) | **new cases** |
| **Pinned query counts** | | |
| tests/integration/d7/query-count.test.ts:57-107 | 'should add no stored read per Trade or per distinct due expiration date to D6 counts for a Review open' — Review open at Mon 11-23 17:00 with `early` Trades expiring 2026-11-13; asserts `twoDates.requests` toEqual `twoTrades.requests` (:104), tally `observations.getAll: 2` (:93), `[GET_ALL, GET_ALL]` (:106) | **likely CHANGES** (Q25): for the 11-13 expirations the session before (Fri 11-20) is not the expiration session, so the Review reads 11-13's Marks: one more read, and the "nothing per distinct date" equality may break if the read is per expiration date |
| tests/integration/d7/query-count.test.ts:119 | 'should issue the same Trade Detail requests, bar the frame reads and the Underlying series read, for an expired and a live contract at one clock' | check: Detail is meant to take the reading from its Replay at no extra request (design 5.2); `getTradeDetail` counts should stay; `replayTrade` counts pinned in tests/integration/d8p/replay-query-count.test.ts:57, tests/integration/d9/query-count.test.ts:34 (I9.6), tests/integration/d9ar/query-count.test.ts:26 (I9AR.4) |
| src/coordinators/trade-views/open-order.test.ts:212-229 | 'should read one more date of Marks for the page and none per Trade' (`observations.getAll` ×2) | stays (no row past expiration); a new case pins the extra read when one is |
| tests/integration/d9/query-count.test.ts:93 | 'I9.11 should read one more date of observations for browseTrades and open and nothing per Trade' | check (stays if no row past expiration) |
| tests/integration/d7/open-list-query-count.test.ts:17, :54 | Open list reads per dated close date | check |
| tests/integration/d95/now-box.test.ts:20 | 'should keep getTrade at its request counts with the expiration' | check |

### 4c. Sources
Detail: `replayTrade` → `view.meter` (Replay sessions include the expiration session; integration lifetime.test.ts:67-68 shows the replay ending at Fri 11-20). Open row: `browseTrades` → `items[].meter` (trade-views.ts:1020) + `items[].settlement`. Review card: `DailyReview.open` → `trades[].meter` (daily-review.ts:725) and `datedLastClose.meter` (:386). Expiration date: `settlement[0].expiration` (Open row badge, TradeList.tsx:380).

---

## 5. e2e spec files to run for each screen (decision 143)

| Screen part | Spec files (by grep) |
|---|---|
| P&L card (`detail.pnlCard/pnlFigure/pnlLine`, e2e/support/detail/rail-a.ts:20-22) | e2e/d6/exit.spec.ts, e2e/d6/responsive-a11y.spec.ts, e2e/d7p/layout.spec.ts, e2e/d8p/cockpit.spec.ts, e2e/d8p/responsive-a11y.spec.ts, e2e/d8p/states.spec.ts, e2e/d8r/rail.spec.ts (+ e2e/d7/settlement-due.spec.ts via `currentMarkedPnl`) |
| Marks table (`detail.marksTable/marksCell/marksHeadings`, e2e/support/detail/today.ts:7-11) | e2e/d4/expected-mark.spec.ts, e2e/d8p/states.spec.ts, e2e/d8r/states.spec.ts, e2e/d8r/today.spec.ts, e2e/d8r/responsive-a11y.spec.ts, e2e/d11/provisional.spec.ts (Marks box at 375/320) |
| Meter (Detail `.conditions-card` img; Open `listMeters` e2e/d9/support.ts:287; Review `reviewMeters` e2e/d5r/support.ts:88, `.now-draw`) | e2e/d9/meter-detail.spec.ts, e2e/d9/meter-a11y.spec.ts, e2e/d9/open-list.spec.ts, e2e/d5r/sliders.spec.ts, e2e/d5r/marks.spec.ts, e2e/d5r/review.spec.ts, e2e/d5r/responsive-a11y.spec.ts, e2e/d7p/layout.spec.ts, e2e/d95/card.spec.ts, e2e/d11/provisional.spec.ts |
| Open list (`openOpenList` e2e/d9/support.ts:303; table "Open Trades") | e2e/d9/open-list.spec.ts, e2e/d9/meter-a11y.spec.ts, e2e/d95/open-list.spec.ts, e2e/d11/provisional.spec.ts, e2e/d11/layout.spec.ts, plus the D2 to D8 list specs listed in the grep below (d2/*, d4/hold, d4/update, d5/update, d7s/conditions, d8/restore, d95/upgrade, …) |
| Review card (meter, Now box), **narrowed** to specs that read the card's meter or Now box or its Settlement Due cards; the broad `review-card|openReview(|NowBox|now-draw` list (about 90 files) is in section 7 | e2e/d9/meter-a11y.spec.ts, e2e/d9/open-list.spec.ts (compares with the Review), e2e/d9/review.spec.ts, e2e/d5r/sliders.spec.ts, e2e/d95/card.spec.ts, e2e/d95/expiration.spec.ts, e2e/d7/review-expiration.spec.ts, e2e/d95/settle-later.spec.ts (Settlement Due cards) |

---

## 6. Clock and Provisional Price helpers for new cases

**Clock (browser).** `launchAt(profile, instant, {offline?, width?})` e2e/d4/support.ts:41 (pins `Date` and native `Temporal.Now.instant` via `pinClock` :31-39); `setClock(context, page, instant, path)` e2e/d4/support.ts:54 (moves the clock and reloads); `context.clock.setFixedTime(new Date(TUESDAY_1640))` with the page open (e2e/d11/provisional.spec.ts:176). D11 instants (e2e/d11/support.ts:18-23): `TUESDAY_1000` 2026-10-13T14:00Z, `TUESDAY_1530` 19:30Z, `TUESDAY_1620` 20:20Z (after the close, before completion at 16:30), `TUESDAY_1640` 20:40Z (after completion), `WEDNESDAY_1000`, `FRIDAY_1000`. Used: e2e/d11/review-fetched.spec.ts:57-61 (15:30, 16:20, 16:40), e2e/d11/provisional.spec.ts:96-97 (16:20 and 16:40: button disabled, nothing provisional). D9 instants (e2e/d9/support.ts:26, :28): `closeOf(iso)` = `${iso}T22:00:00Z` (17:00 New York in November), `MON_1123_1700`. No browser case sits at 15:59 or 16:10 (section 8's `T19:|T20:|T21:|15:59|16:0x|16:1x` grep: browser instants only TUESDAY_1530/1620/1640 and quote stamps in review-diagnostics.spec.ts:106-108). **All D11 instants are October (EDT, close = 20:00Z); the expiration scenarios (Fri Nov 20, Mon Nov 23) are EST (close = 21:00Z, `closeOf` = 22:00Z = 17:00), so reuse the helpers, not the constants.** the integration suite has 16:20 (tests/integration/d11/closing-stamp.test.ts:54-55, `newWorld('2026-10-12T20:20:00Z')`) and `COMPLETED = '2026-10-13T20:31:00Z'` (tests/integration/d11/provisional.test.ts:20), `TUESDAY_NOON` (tests/integration/d11/support.ts:133).

**Provisional Prices (browser).** The test fixture `test` in e2e/d11/support.ts:26-33 starts the Marketdata emulator (`startEmulator({ token: KEY })`, tests/support/marketdata-emulator/server.ts); `launchD11(profile, emulator, instant, {width})` :36-42 points the pricing adapter at it via `window.__tjProviderBase`. Setups `CONNECTED` / `OPTION_CONNECTED` (:75, :83). A price is faked with `emulator.state.setLatestQuote(symbol, {last, bid, ask, updated: epochOf(iso)})` (provisional.spec.ts:15, :222) or `setOptionQuote` (review-diagnostics.spec.ts:107); closes with `setCloses` (support.ts:127). The trader's press is `page.getByRole('button', {name: 'Get latest prices'}).click()` (provisional.spec.ts:23, :48). Integration: tests/integration/d11/provisional.test.ts:41 (`setLatestQuote`) and `press(app, asOf)` :45-46; unit: src/coordinators/trade-views/provisional.test.ts:35 `world()`, `book.press([[key, price, observedAt]])` :90, `book.openItems()` :97.

**Existing ready-made scenario for the four changes:** e2e/d11/provisional.spec.ts's `CONNECTED` book at `TUESDAY_1000` (ABC Mark Mon $29.00 → P&L −$101.00, provisional $27.50 → −$251.00, past the Stop; DEF +$99.00) gives the since line while provisional on ABC's Detail (expected "−$150.00 since Mon Oct 12" by Q1's rule, not computed here; to confirm in the case) and the Open list order (ABC should move above DEF under Q2).

---

## 7. Grep commands run (verbatim) and their output

Note: commands here that use `\b` or `\s` under `git grep -E` under-matched on this machine (for example `\.previous\b` and `\.meter\b` found nothing). Section 8 re-runs them with plain `grep -rnE` and gives each hit its case title; section 8 supersedes section 7 where they differ.

```
$ git grep -n -E "since (Mon|Tue|Wed|Thu|Fri|Sat|Sun) " -- e2e tests 'src/**/*.test.ts' 'src/**/*.test.tsx'
e2e/d8p/cockpit.spec.ts:8:// Figures are section 5's table at Thursday (Trade P&L $218.05, "+$30.00 since Wed Oct 14", 1 contract of 2 open), and W5's distances from them:
e2e/d8p/cockpit.spec.ts:57:      await expect(detail.pnlLine(page)).toHaveText('+$30.00 since Wed Oct 14');
e2e/d8p/history.spec.ts:70:      await expect(card(page, /^\s*Today, Thu Oct 15/)).toContainText('+$30.00 since Wed Oct 14');
e2e/d8p/history.spec.ts:74:      await expect(card(page, WEDNESDAY)).toContainText('+$169.35 since Mon Oct 12');
e2e/d8r/rail.spec.ts:32:      await expect(detail.pnlLine(page)).toHaveText('+$30.00 since Wed Oct 14');
e2e/d9/estimates.spec.ts:109:    await expect(since(scope)).toHaveText("Since Mon Nov 9: Trade P&L +$261.00. Not split: no Mark Tue Nov 10. The put moved +$0.87 since Mon Nov 9.");
e2e/d9/gaps.spec.ts:14:    // Wed 11-11, the session after the gap: its own figures, its changes since Mon 11-09 (the last session that had the Put's Mark), and a broken Trade P&L area (two pieces).
e2e/d9/gaps.spec.ts:18:    await expect(readoutValue(scope, 'Trade P&L').locator('xpath=following-sibling::span')).toHaveText(' up $261.00 since Mon Nov 9');
e2e/d9/gaps.spec.ts:19:    await expect(readoutValue(scope, 'Put Mark').locator('xpath=following-sibling::span')).toHaveText(' up $0.87 since Mon Nov 9');
e2e/d95/replay-strip.spec.ts:17:      await expect(strip.getByText('At the Target since Thu Nov 12', { exact: false })).toBeVisible();
e2e/d9ar/cards.spec.ts:131:    await expect(scope.getByTestId('crossing')).toHaveText('Past the Stop since Mon Nov 9.');
e2e/d9ar/cards.spec.ts:151:    await expect(scope.getByTestId('crossing')).toHaveText('Past the Stop since Mon Nov 9.');
e2e/d9ar/readout.spec.ts:15:  // The change line is the "up $261.00 since Mon Nov 9" text; the Plan's own ratio beside the Reward to risk figure is not one.
src/domain/trade-analysis/replay-crossings.test.ts:65:  it('should start a new run when it is crossed again, marked first seen after a session with no reading (R-CORV-D Wed 11-11: since Wed 11-11, after a gap; first still Fri 11-06)', () => {
src/domain/trade-analysis/replay-crossings.test.ts:70:  it('should carry a run through a session with no reading (R-AXIO-D with no Mark on Tue 11-10: Wed 11-11 still since Mon 11-09)', () => {
src/ui/cockpit/journal-cards.props.test.tsx:83:    expect(wednesday.querySelector('.journal-card-change')?.textContent).toBe('−$120.00 since Tue Nov 10');
src/ui/cockpit/journal-cards.props.test.tsx:87:    expect(tuesday.querySelector('.journal-card-change')?.textContent).toBe('+$90.00 since Mon Nov 9');
src/ui/cockpit/rail/pnl.props.test.tsx:47:  it('should show O-C3\'s Trade P&L $188.05 with "+$169.35 since Mon Oct 12" and "1 of 2 contracts open"', () => {
src/ui/cockpit/rail/pnl.props.test.tsx:50:    expect(within(card).getByText('+$169.35 since Mon Oct 12')).toBeTruthy();
src/ui/cockpit/replay/plan-block.props.test.ts:129:  it('should say Past the Stop since Mon Nov 9 on each session of the run, and Stop first breached Mon Nov 9 once the Stop is no longer crossed', () => {
src/ui/cockpit/replay/plan-block.props.test.ts:139:    expect(crossingWordsOf(props)).toEqual(['Past the Stop since Mon Nov 9.', 'Past the Stop since Mon Nov 9.', 'Stop first breached Mon Nov 9.']);
src/ui/cockpit/replay/readout.props.test.ts:103:      ['How it is going', [['Trade P&L', 'Figure', '+$520.00 · 1.60R', 'up $190.00 since Tue Nov 10']]],
src/ui/cockpit/replay/readout.props.test.ts:109:          ['BREN Mark', 'Figure', '$101.80', 'up $1.60 since Tue Nov 10'],
src/ui/cockpit/replay/readout.props.test.ts:110:          ['Call Mark', 'Figure', '$3.20', 'down $0.40 since Tue Nov 10'],
src/ui/cockpit/replay/readout.props.test.ts:281:  it('should show down 150.00 since Fri Nov 13 under Trade P&L and under each Mark, and under no stake row, R-BREN-U Mon 11-16', () => {
src/ui/cockpit/replay/readout.props.test.ts:290:    expect(changeOf('How it is going', 'Trade P&L')).toBe('down $150.00 since Fri Nov 13');
src/ui/cockpit/replay/readout.props.test.ts:291:    expect(changeOf('Marks', 'BREN Mark')).toBe('down $1.50 since Fri Nov 13');
src/ui/cockpit/replay/readout.props.test.ts:292:    expect(changeOf('Marks', 'Call Mark')).toBe('down $150.00 since Fri Nov 13');
src/ui/cockpit/replay/readout.props.test.ts:416:    expect(props.sessions[0]!.readout.find((g) => g.title === 'Marks')!.rows[0]!.change).toBe('down $1.50 since Fri Nov 13');
src/ui/cockpit/replay/readout.test.tsx:93:          { label: 'Trade P&L', value: { kind: 'Figure', text: '+$688.00' }, change: 'down $150.00 since Fri Nov 13' },
src/ui/cockpit/replay/readout.test.tsx:94:          { label: 'Realized', value: { kind: 'Figure', text: '+$478.00' }, change: 'up $60.00 since Fri Nov 13' },
src/ui/cockpit/replay/readout.test.tsx:101:    expect(text(row('Trade P&L'))).toContain('down $150.00 since Fri Nov 13');
src/ui/cockpit/replay/readout.test.tsx:102:    expect(text(row('Realized'))).toContain('up $60.00 since Fri Nov 13');
src/ui/cockpit/replay/readout.test.tsx:144:    render(<Readout groups={[past, { title: 'How it is going', rows: [{ label: 'Trade P&L', value: fig('−$2,088.00 · −1.36R'), change: 'down $261.00 since Mon Nov 9' }] }]} />);
src/ui/cockpit/replay/since-line.test.tsx:21:// R-BREN-U on Mon Nov 16: the Trade P&L fell $150.00 since Fri Nov 13, the call's Mark by $0.75 a share.
src/ui/cockpit/replay/since-line.test.tsx:58:    expect(since().textContent).toBe("Since Mon Nov 9: Trade P&L +$174.00. Not split: no implied volatility Tue Nov 10. The put moved +$0.87 since Mon Nov 9.");
src/ui/cockpit/replay/since-line.test.tsx:71:    expect(since().textContent).toBe("Since Mon Nov 9: Trade P&L +$174.00. Not split: no Mark Tue Nov 10. The put moved +$0.87 since Mon Nov 9.");
src/ui/cockpit/replay/since-line.test.tsx:75:    expect(since().textContent).toBe("Since Mon Nov 9: Trade P&L +$174.00. Not split: no implied volatility Tue Nov 10. The put moved +$0.87 since Mon Nov 9.");
src/ui/screens/ReplayStrip.test.tsx:105:    expect(screen.getByText('Past the Stop since Mon Nov 9 · 6 sessions. See how it got here.')).toBeTruthy();
src/ui/screens/ReplayStrip.test.tsx:109:    expect(screen.getByText('At the Target since Thu Nov 12 · first reached Fri Nov 6. See the run.')).toBeTruthy();
src/ui/screens/ReplayStrip.test.tsx:114:    expect(screen.getByText('At the Target since Thu Nov 12. See the run.')).toBeTruthy();
src/ui/screens/ReviewCard.test.tsx:2050:    // Past the Stop now, first crossed on Thu Oct 8 and held there since Fri Oct 9: the Replay opens on Thu Oct 8, in the address too.
src/ui/screens/TradeDetail.test.tsx:167:    expect(await within(rail).findByText('+$200.00 since Mon Oct 12')).toBeTruthy();
src/ui/screens/TradeDetail.test.tsx:201:    expect(await within(rail).findByText('+$200.00 since Mon Oct 12')).toBeTruthy();
src/ui/screens/TradeDetail.test.tsx:217:    expect(within(rail).queryByText(/since Mon Oct 12/)).toBeNull();
src/ui/screens/TradeDetail.test.tsx:226:    expect(await within(rail).findByText('+$200.00 since Mon Oct 12')).toBeTruthy();
src/ui/screens/TradeDetail.test.tsx:883:    await screen.findAllByText('+$200.00 since Mon Oct 12');
tests/integration/d8r/support.ts:70:// O-S2X: D7's expired put, MNO 20 Nov 2026 45 Put, 2 short since Mon 10-12; Settlement Due from Sat 11-21. The clock reads `now`.
```

```
$ git grep -n -E "Review('|’)s order" -- e2e tests 'src/**/*.test.ts' 'src/**/*.test.tsx'
e2e/d9/open-list.spec.ts:7:// B9.9 (plan section 7.2, W51, W52): the four Trades of I9.10 open at Fri 11-13 (R-BREN-U, R-CORV-D, R-DALE-D, R-AXIO-U) in one Workspace. The Open list shows the rows in the Review's order,
e2e/d9/open-list.spec.ts:8:// under "In the Review's order", and each row's meter is named as W51 words it; a Settlement Due row has the dashed track.
e2e/d9/open-list.spec.ts:22:  test('should list the Open Trades in the Review’s order under the line In the Review’s order, each row’s meter named per W51', async ({ profile, copySetup }) => {
e2e/d9/open-list.spec.ts:35:    await expect(page.getByText("In the Review's order", { exact: true })).toBeVisible();
e2e/d9/open-list.spec.ts:38:    // The rows are the Review's cards in the Review's order, each with exactly one meter shown, named as the card's meter is.
src/coordinators/trade-views/open-order.test.ts:20:describe("browseTrades: the Open list follows the Review's order (T95.22, A301)", () => {
src/ui/screens/TradeList.test.tsx:891:    expect(screen.getByText("In the Review's order")).toBeTruthy();
src/ui/screens/TradeList.test.tsx:930:      expect(screen.queryByText("In the Review's order")).toBeNull();
```

```
$ git grep -n -E "Up from|Down from|Level with|Session before" -- e2e tests 'src/**/*.test.ts' 'src/**/*.test.tsx'
e2e/d9/meter-detail.spec.ts:8:const MON_1116 = 'P&L +$988.00, past the Target by $32.00. Realized +$478.00. Stop +$316.00, Target +$956.00. Down from +$1,138.00 on Fri Nov 13.';
e2e/d9/meter-detail.spec.ts:43:    await expect(meter).toHaveAccessibleName(/Realized \+\$478\.00\. Stop \+\$316\.00, Target \+\$956\.00\. Session before \+\$988\.00 on Mon Nov 16\.$/);
e2e/d9/open-list.spec.ts:10:  BREN: 'P&L +$1,138.00, past the Target by $182.00. Realized +$478.00. Stop +$316.00, Target +$956.00. Up from +$982.00 on Thu Nov 12.',
e2e/d9/open-list.spec.ts:11:  CORV: 'P&L +$957.00, past the Target by $90.00. Stop −$318.00, Target +$867.00. Down from +$1,086.00 on Thu Nov 12.',
e2e/d9/open-list.spec.ts:12:  DALE: 'P&L −$1,476.00, past the Stop by $213.00. Realized −$495.00. Stop −$1,263.00, Target −$273.00. Down from −$1,272.00 on Thu Nov 12.',
e2e/d9/open-list.spec.ts:13:  AXIO: 'P&L +$620.00, 58% of the way to the Target. Stop −$740.00, Target +$1,060.00. Down from +$680.00 on Thu Nov 12.',
src/ui/cockpit/meter/meter.test.tsx:137:    const name = 'P&L +$990.00, 62% of the way to the Target. Stop −$600.00, Target +$1,600.00. Up from +$850.00 on Thu Nov 12.';
src/ui/cockpit/meter/meter.test.tsx:146:    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('No Mark for Fri Nov 13: the P&L cannot be placed. Stop −$600.00, Target +$1,600.00. Session before −$84.00 on Thu Nov 12.');
src/ui/cockpit/rail/conditions.props.test.ts:270:    expect(meter.getAttribute('aria-label')).toMatch(/^[^]*Mark[^]*Stop −\$600.00, Target \+\$1,600.00. Session before \+\$850.00 on Mon Oct 12.$/);
src/ui/cockpit/rail/conditions.props.test.ts:305:    expect(within(up).getByRole('img').getAttribute('aria-label')).toBe('P&L +$990.00, 62% of the way to the Target. Realized +$400.00. Stop −$600.00, Target +$1,600.00. Up from +$850.00 on Mon Oct 12.');
src/ui/cockpit/rail/conditions.props.test.ts:308:    expect(within(down).getByRole('img').getAttribute('aria-label')).toContain('Down from +$1,200.00 on Mon Oct 12.');
src/ui/screens/ReviewCardMeter.test.tsx:126:    await waitFor(() => expect(document.querySelector('.now-draw [role="img"]')?.getAttribute('aria-label')).toBe('P&L +$990.00, 62% of the way to the Target. Realized +$400.00. Stop −$600.00, Target +$1,600.00. Up from +$850.00 on Fri Oct 9.'));
src/ui/screens/ReviewCardMeter.test.tsx:136:    expect(meterIn(def).getAttribute('aria-label')).toBe('P&L +$990.00, 62% of the way to the Target. Realized +$400.00. Stop −$600.00, Target +$1,600.00. Up from +$850.00 on Fri Oct 9.');
src/ui/screens/TradeList.test.tsx:868:    expect(meter.getAttribute('aria-label')).toBe('P&L +$990.00, 62% of the way to the Target. Realized +$400.00. Stop −$600.00, Target +$1,600.00. Up from +$850.00 on Fri Oct 9.');
src/ui/screens/TradeList.test.tsx:881:    expect(meter.getAttribute('aria-label')).toBe('P&L +$990.00, 62% of the way to the Target. Realized +$400.00. Stop −$600.00, Target +$1,600.00. Up from +$850.00 on Fri Oct 9.');
```

```
$ git grep -n -E "meter-previous|\.previous\b|previous:" -- e2e tests 'src/**/*.test.ts' 'src/**/*.test.tsx'
e2e/d95/marks-step.spec.ts:31:      previous: rowOf(symbol).getByRole('button', { name: `${symbol} Mark, ${FRIDAY}`, exact: true }),
src/coordinators/trade-views/open-order.test.ts:183:    expect(item.meter).toMatchObject({ stop: { kind: 'Value', value: Rational.of(316n) }, now: { kind: 'Value', value: { pnl: Rational.of(988n), zone: 'PastTarget' } }, previous: { tradingDate: '2026-11-13', pnl: Rational.of(1138n), direction: 'Down' } });
src/coordinators/trade-views/provisional.test.ts:261:    expect(detail.current.provisional?.meter).toEqual(containing({ now: { kind: 'Value', value: containing({ pnl: Rational.of(-301n), zone: 'PastStop' }) }, previous: containing({ tradingDate: MONDAY, pnl: Rational.of(199n) }) }));
src/coordinators/workspace/migration.test.ts:564:    expect(result.receipt.sessionPolicy).toEqual({ previous: nyseSessionPolicy.identity, recorded: POLICY_REVISION_2.identity, findings: [] });
src/coordinators/workspace/migration.test.ts:655:      previous: third,
src/coordinators/workspace/migration.test.ts:714:      previous: nyseSessionPolicy.identity,
src/domain/mark-slip/mark-slip.test.ts:79:    const down = markChange({ entry: '44.00', previous: '45.10' })
src/domain/mark-slip/mark-slip.test.ts:82:    const up = markChange({ entry: '49.00', previous: '45.10' })
src/domain/mark-slip/mark-slip.test.ts:85:    expect(markChange({ entry: '45.10', previous: '45.10' })?.percent).toBe('0.0')
src/domain/mark-slip/mark-slip.test.ts:88:    const fromZero = markChange({ entry: '0.45', previous: '0' })
src/domain/mark-slip/mark-slip.test.ts:91:    expect(markChange({ entry: 'abc', previous: '45.10' })).toBeUndefined()
src/domain/mark-slip/mark-slip.test.ts:92:    expect(markChange({ entry: '', previous: '45.10' })).toBeUndefined()
src/domain/mark-slip/mark-slip.test.ts:93:    expect(markChange({ entry: '-5', previous: '45.10' })).toBeUndefined()
src/domain/mark-slip/mark-slip.test.ts:94:    expect(markChange({ entry: '44.00', previous: 'x' })).toBeUndefined()
src/ui/cockpit/meter/meter.test.tsx:62:    meter({ previous: { ...fig(-180), dateLabel: 'Thu Nov 12', direction: 'Down' } });
src/ui/cockpit/meter/meter.test.tsx:117:    const { container } = meter({ banked: fig(150), now: { kind: 'Unavailable', reason: 'No Mark for Fri Nov 13: the P&L cannot be placed.' }, previous: { ...fig(-84), dateLabel: 'Thu Nov 12', direction: 'Level' } });
src/ui/cockpit/meter/meter.test.tsx:135:      previous: { ...fig(850), dateLabel: 'Thu Nov 12', direction: 'Up' },
src/ui/cockpit/meter/meter.test.tsx:145:    meter({ stop: fig(-600), target: fig(1600), now: { kind: 'Unavailable', reason: 'No Mark for Fri Nov 13: the P&L cannot be placed.' }, previous: { ...fig(-84), dateLabel: 'Thu Nov 12', direction: 'Level' } });
src/ui/cockpit/meter/meter.test.tsx:158:    const props: Partial<MeterProps> = { stop: fig(-600), target: fig(1600), banked: fig(400), now: now(-920, { zone: 'PastStop', pastBy: '$180.00' }), previous: { ...fig(850), dateLabel: 'Thu Nov 12', direction: 'Down' } };
src/ui/cockpit/meter/meter.test.tsx:170:    expect(card.parts).toEqual(['meter-track', 'meter-open', 'meter-banked', 'meter-past', 'meter-previous', 'meter-stop', 'meter-target', 'meter-even', 'meter-pointer']);
src/ui/cockpit/rail/conditions.props.test.ts:266:    const container = renderWith(os2(TUESDAY), reading({ now: missing, previous: { tradingDate: '2026-10-12', pnl: whole(850n) } }));
src/ui/cockpit/rail/conditions.props.test.ts:304:    const up = renderWith(os2(TUESDAY), reading({ previous: { tradingDate: '2026-10-12', pnl: whole(850n), direction: 'Up' } }));
src/ui/cockpit/rail/conditions.props.test.ts:307:    const down = renderWith(os2(TUESDAY), reading({ previous: { tradingDate: '2026-10-12', pnl: whole(1200n), direction: 'Down' } }));
src/ui/screens/NowBox.test.tsx:73:  previous: { tradingDate: '2026-11-13', pnl: rational(-930n), direction: 'Down' },
src/ui/screens/ReviewCardMeter.test.tsx:42:  previous: { tradingDate: '2026-10-09', pnl: rational(850n), direction: 'Up' },
src/ui/screens/TradeList.test.tsx:844:    previous: { tradingDate: '2026-10-09', pnl: Rational.of(850n), direction: 'Up' },
src/ui/screens/review-attention.test.ts:25:const previous = (zone: string, tradingDate: string) => ({ now: { kind: 'Unavailable' }, previous: { tradingDate, zone } });
tests/integration/d11/provisional.test.ts:142:    expect(meter).toMatchObject({ now: { kind: 'Value', value: { pnl: Rational.of(-301n), zone: 'PastStop' } }, previous: { pnl: Rational.of(199n) } });
tests/integration/d4/policy-revision.test.ts:35:      previous: expect.objectContaining({ revision: 1 }) as unknown,
tests/integration/d4/policy-revision.test.ts:46:      previous: expect.objectContaining({ revision: 2 }) as unknown,
```

```
$ git grep -n -E "Settlement Due:" -- e2e tests 'src/**/*.test.ts' 'src/**/*.test.tsx'
e2e/d7/responsive-a11y.spec.ts:72:    // Open Long Call Detail without Settlement Due: both payoff views have chart and table; the Current one offsets the realized amount.
e2e/d7/settlement-due.spec.ts:48:    await expect(detail.currentMarkedPnl(again)).toHaveText(`Settlement Due: ${PUT}`);
e2e/d7/settlement-due.spec.ts:51:    await expect(detail.latestCloseValue(again, 'MNO')).toHaveText(`Settlement Due: ${PUT}`);
e2e/d8p/states.spec.ts:58:    await expect(detail.pnlFigure(page)).toHaveText('Settlement Due: MNO Nov 20 $45 Put');
e2e/d8r/responsive-a11y.spec.ts:122:    await test.step('Settlement Due: O-S2X at Mon 11-23', async () => {
src/app/bench-generator.test.ts:505:    // Settlement Due: Open option Trades whose contract expires on the as-of date.
src/ui/calculation-words.test.ts:162:    expect(words(reason, 'figure')).toBe('Settlement Due: XYZ Nov 20 $55 Call');
src/ui/cockpit/drawers/payoff.test.tsx:79:    expect(termIn("Value at expiration at MNO's latest Mark")).toBe('Settlement Due: MNO Nov 20 $45 Put');
src/ui/cockpit/drawers/plan-risk.test.tsx:118:    expect(figures).toEqual(Array(4).fill('Settlement Due: XYZ Nov 20 $55 Call'));
src/ui/cockpit/drawers/plan-risk.test.tsx:267:    expect(rowsOf(within(conditions).getByRole('table')).flatMap((cells) => cells.slice(1, 3))).toEqual(Array(4).fill('Settlement Due: XYZ Nov 20 $55 Call'));
src/ui/cockpit/drawers/plan-risk.test.tsx:280:    expect(rowsOf(within(conditions).getByRole('table')).flatMap((cells) => cells.slice(1, 3))).toEqual(Array(4).fill('Settlement Due: XYZ Nov 20 $55 Call'));
src/ui/cockpit/rail/pnl.props.test.tsx:165:    expect(due.querySelector('.pnl-figure')?.textContent).toBe('Settlement Due: XYZ Nov 20 $55 Call');
src/ui/cockpit/rail/pnl.props.test.tsx:174:    expect(due.querySelector('.pnl-figure')?.textContent).toBe('Settlement Due: XYZ Nov 20 $55 Call');
src/ui/screens/trade-detail/Payoff.test.tsx:115:    expect(termIn("Value at expiration at MNO's latest Mark")).toBe('Settlement Due: MNO Nov 20 $45 Put');
tests/integration/d9/lifetime.test.ts:60:    // The Detail reports the Settlement Due: the put's Expiration Fri 11-20 is past and unrecorded, still Open.
```

```
$ git grep -n -i -E "at expiration" -- e2e tests 'src/**/*.test.ts' 'src/**/*.test.tsx'
e2e/d7/responsive-a11y.spec.ts:78:    await expect(detail.payoffTable(page, /^Current payoff at expiration by XYZ price, including \+\$88\.70 realized to date$/)).toBeVisible();
e2e/d7/support.ts:179:  await expect(detail.payoffChart(page)).toHaveAccessibleName(new RegExp(`${kind} payoff at expiration by `));
e2e/d7/support.ts:180:  const table = detail.payoff(page, kind).getByRole('table', { name: new RegExp(`^${kind} payoff at expiration by `) });
e2e/d8p/cockpit.spec.ts:10:// call from 3.20 to its 5.00 at expiration, +$180.00 (0.90R); the worst case is the call expiring worthless, 98.70 - 200.65 = -101.95 against 218.05.
e2e/d8r/plan-risk.spec.ts:35:      await expect(table.locator('thead th')).toHaveText(['Condition', 'Distance', 'Risk or reward', 'Value at expiration']);
e2e/d9/estimates.spec.ts:162:      "Implied volatility, the share equivalent and the split of an option's move are estimates. They use the textbook option formula (Black-Scholes): no dividends, and exercise only at expiration.",
e2e/d95/expiration.spec.ts:29:      await expect(block.getByText(/^Worth \$200\.00 at expiration: /), `what it is worth ${at}`).toBeVisible();
e2e/support/detail/payoff.ts:2:// line's text-equivalent table), and the value at expiration at the Underlying's latest Mark. Each read goes through the current layout, scoped
e2e/support/detail/payoff.ts:15:export const payoffTables = (page: Page): Locator => detailRoot(page).getByRole('table', { name: / payoff at expiration by / });
e2e/support/detail/payoff.ts:17:export const latestCloseValue = (page: Page, symbol: string): Locator => valueIn(detailRoot(page), `Value at expiration at ${symbol}'s latest Mark`);
src/coordinators/daily-review/settlement.test.ts:197:  it('should return T-3 card with its Settlement Due item, the Record expiration route with the settlement time, the assignment explanation, its Review-date evaluation, its Current payoff summary, and its value at expiration at MNO close, and T-4 with payoff and value at expiration and no settlement item', async () => {
src/coordinators/daily-review/settlement.test.ts:280:    // The calendar does not cover that expiration date (a stand-in for a date outside 2024 to 2028): the read session, which
src/coordinators/trade-views/option-views.test.ts:130:  it('should return O-S at Friday 17:00 with stored lifecycle Open, no Expiration fact, a Settlement Due item with settlement time Friday 16:00, and both payoff views, and at Thursday 17:00 the same Trade with the expiration date, no item, and its value at expiration at MNO Thursday close', async () => {
src/domain/trade-analysis/entry.test.ts:122:    // S-o (option 3.60, 480 dollars) is nearer than S-u; T-u (value at expiration 0.50, 140 dollars) nearer than T-o.
src/domain/trade-analysis/evaluate-conditions.test.ts:109:  it("should return the value at expiration at MNO's latest close for an option Plan whose only conditions are option prices, not NotApplicable(NoOptionExpirationAnchor)", () => {
src/domain/trade-analysis/evaluate-option.test.ts:57:describe('risk and reward against the values at expiration (P24, A109)', () => {
src/domain/trade-analysis/evaluate-option.test.ts:201:describe('value at expiration at the latest close (P24, A122)', () => {
src/domain/trade-analysis/expiration-standing.test.ts:53:  it('should give the worth at expiration of what is held', () => {
src/domain/trade-analysis/plan-option.test.ts:76:  it('should accept O-C with Original Planned Risk $400, Original Planned Reward $600, ratio 3/2, 1R $400, Exercise Intent NotAuthorized, and per-condition basis naming each Underlying trigger and its value at expiration as the measurement basis labelled underlying-price', () => {
src/domain/trade-analysis/plan-option.test.ts:99:    // Such a Stop's value at expiration is also not below the entry, so NoPositiveRisk comes with it.
src/domain/trade-analysis/plan-option.test.ts:108:  it('should accept O-P (1R $150, reward $350, ratio 7/3) with its Stop above its Target, and O-S as a short leg of -2 (1R $360, reward $240, ratio 2/3) whose risk comes from its Stop value at expiration 3.00 above the credit, and reject an O-S Stop at 44.00 above the breakeven 43.80 with NoPositiveRisk', () => {
src/domain/trade-analysis/plan-option.test.ts:200:  it('should reject O-C with its Stop at XYZ 57.50 (value 2.50 at expiration, above the 2.00 entry) and O-P with its Stop at ABC 48.00 (value 2.00, above the 1.50 entry) as NoPositiveRisk naming the breakevens 57.00 and 48.50', () => {
src/domain/trade-analysis/plan-option.test.ts:229:  it('should accept O-C2 with 1R $200 from the option-price Stop, reward $400 from the option-price Target, ratio 2, and four per-condition bases in Plan order, the Underlying ones carrying values at expiration 0 and 5.00 and the option-price ones none; and accept O-S2 with 1R $480 from S-o, reward $140 from T-u and ratio 7/24, its option-price conditions left out of StopTargetOrder', () => {
src/modules/trade-record/option-record.test.ts:123:    // A condition holds only its Underlying trigger: no option price, no derived value at expiration.
src/ui/cockpit/drawers/payoff.test.tsx:27:    expect(within(within(planned).getByRole('table')).getByRole('caption').textContent).toBe('Planned payoff at expiration by XYZ price');
src/ui/cockpit/drawers/payoff.test.tsx:30:    expect(within(within(current).getByRole('table')).getByRole('caption').textContent).toBe('Current payoff at expiration by XYZ price, including +$88.70 realized to date');
src/ui/cockpit/drawers/payoff.test.tsx:65:  it("should state the value at expiration at the latest Mark through valueAtCloseText, as \"Value at expiration at MNO's latest Mark\" on Detail and the Review card", () => {
src/ui/cockpit/drawers/payoff.test.tsx:69:    expect(within(screen.getByRole('region', { name: 'Expiration Payoff' })).getByText('If XYZ is at 52.00 at expiration: −$101.95', { selector: 'p' })).toBeTruthy();
src/ui/cockpit/drawers/payoff.test.tsx:74:    expect(termIn("Value at expiration at XYZ's latest Mark")).toBe('Mark missing: XYZ, Thu Nov 19');
src/ui/cockpit/drawers/payoff.test.tsx:79:    expect(termIn("Value at expiration at MNO's latest Mark")).toBe('Settlement Due: MNO Nov 20 $45 Put');
src/ui/cockpit/drawers/payoff.test.tsx:82:  it('should not say a Mark is missing for the value at expiration before the first Marks, and say when they are due', () => {
src/ui/cockpit/drawers/payoff.test.tsx:86:    const term = screen.getByText("Value at expiration at XYZ's latest Mark", { selector: 'dt' });
src/ui/cockpit/drawers/plan-risk.test.tsx:175:  it('should show an Underlying condition value at expiration in its row', () => {
src/ui/cockpit/drawers/plan-risk.test.tsx:178:    expect(within(conditions).getAllByRole('columnheader').map((head) => head.textContent)).toEqual(['Condition', 'Distance', 'Risk or reward', 'Value at expiration']);
src/ui/cockpit/drawers/today.props.test.ts:489:// condition's value at expiration and distance are Plan and Risk's Conditions rows (T8R.10, T8R.12, T8R.13, T8R.14).
src/ui/cockpit/drawers/today.props.test.ts:513:  it("should not show a condition's value at expiration or distance on the Underlying under its track (gone)", () => {
src/ui/cockpit/drawers/today.props.test.ts:516:    expect(screen.queryByText('Value at expiration')).toBeNull();
src/ui/cockpit/rail/pnl.props.test.tsx:154:      ['Option Disposition Timing', 'Mixed: 1 before expiration, 1 at expiration'],
src/ui/screens/AboutView.test.tsx:132:    expect(section.getByText("Implied volatility, the share equivalent and the split of an option's move are estimates. They use the textbook option formula (Black-Scholes): no dividends, and exercise only at expiration.")).toBeTruthy();
src/ui/screens/ExpirationForm.test.tsx:103:    expect(screen.getByText('Mixed: 1 before expiration, 1 at expiration')).toBeTruthy();
src/ui/screens/NowBox.test.tsx:329:    expect(fold?.textContent).toMatch(/At expiration: breakeven .* · max profit .* · max loss /);
src/ui/screens/PayoffView.test.tsx:25:    const chart = screen.getByRole('img', { name: 'Planned payoff at expiration by XYZ price' });
src/ui/screens/PayoffView.test.tsx:28:    expect(within(table).getByRole('caption').textContent).toBe('Planned payoff at expiration by XYZ price');
src/ui/screens/PayoffView.test.tsx:29:    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['XYZ at expiration', 'Payoff at start', 'Change per $1 rise in XYZ']);
src/ui/screens/PayoffView.test.tsx:38:    expect(within(chart).getByText('XYZ at expiration')).toBeTruthy();
src/ui/screens/PayoffView.test.tsx:45:    expect(within(table).getByRole('caption').textContent).toBe('Current payoff at expiration by XYZ price, including +$190.65 realized to date');
src/ui/screens/PayoffView.test.tsx:56:    expect(within(screen.getByRole('img')).getByText('DEF at expiration')).toBeTruthy();
src/ui/screens/PayoffView.test.tsx:63:    expect(within(table).getByRole('caption').textContent).toBe('Current payoff at expiration by XYZ price, including $0.00 realized to date');
src/ui/screens/PayoffView.test.tsx:82:  it('should mark the value at expiration at the latest close on the Current chart and state it as the If XYZ is at 52.00 at expiration line, and render NotApplicable views as text naming the reason, with no chart', () => {
src/ui/screens/PayoffView.test.tsx:85:    expect(screen.getByText('If XYZ is at 52.00 at expiration: −$401.30')).toBeTruthy();
src/ui/screens/PayoffView.test.tsx:198:    const title = texts.find((t) => t.textContent === 'XYZ at expiration')!;
src/ui/screens/PlanForm.test.tsx:585:        "Enter a price on XYZ, an option price, or both. A price on XYZ is measured by the option's value at expiration there; an option price is measured as entered. The nearer one sets the risk or reward.",
src/ui/screens/PlanForm.test.tsx:797:    `Enter a price on ${name}, an option price, or both. A price on ${name} is measured by the option's value at expiration there; an option price is measured as entered. The nearer one sets the risk or reward.`;
src/ui/screens/PlanForm.test.tsx:1047:    const chart = await screen.findByRole('img', { name: 'Planned payoff at expiration by XYZ price' });
src/ui/screens/ReviewOptionMarks.test.tsx:178:    expect(within(card).getByText('At expiration: breakeven 43.76 · max profit $248.70 · max loss $8,751.30')).toBeTruthy();
src/ui/screens/ReviewSettlement.test.tsx:282:    expect(within(block).getByText('Worth $2,100.00 at expiration: +$1,467.00 · +4.61R on the Trade.')).toBeTruthy();
src/ui/screens/ReviewSettlement.test.tsx:304:    expect(within(card).getByText('Worth $2,100.00 at expiration: −$1,467.00 · −4.61R on the Trade.')).toBeTruthy();
src/ui/screens/trade-detail/Payoff.test.tsx:40:    expect(within(screen.getByRole('region', { name: 'Planned Expiration Payoff' })).getByRole('table', { name: 'Planned payoff at expiration by XYZ price' })).toBeTruthy();
src/ui/screens/trade-detail/Payoff.test.tsx:41:    expect(screen.getByRole('img', { name: 'Planned payoff at expiration by XYZ price' })).toBeTruthy();
src/ui/screens/trade-detail/Payoff.test.tsx:65:    expect(within(screen.getByRole('region', { name: 'Planned Expiration Payoff' })).getByRole('table', { name: 'Planned payoff at expiration by XYZ price' })).toBeTruthy();
src/ui/screens/trade-detail/Payoff.test.tsx:66:    expect(screen.getByRole('img', { name: 'Planned payoff at expiration by XYZ price' })).toBeTruthy();
src/ui/screens/trade-detail/Payoff.test.tsx:77:  it('should show the Planned and Current payoff sections apart from the Valuation, with the value at expiration at the latest close beside the Current chart', async () => {
src/ui/screens/trade-detail/Payoff.test.tsx:82:    expect(within(planned).getByRole('table', { name: 'Planned payoff at expiration by XYZ price' })).toBeTruthy();
src/ui/screens/trade-detail/Payoff.test.tsx:85:    expect(within(current).getByRole('table', { name: /^Current payoff at expiration by XYZ price/ })).toBeTruthy();
src/ui/screens/trade-detail/Payoff.test.tsx:88:    expect(screen.getByRole('img', { name: /^Planned payoff at expiration by XYZ price Current payoff at expiration by XYZ price/ })).toBeTruthy();
src/ui/screens/trade-detail/Payoff.test.tsx:90:    expect(screen.getByText('If XYZ is at 52.00 at expiration: −$101.95')).toBeTruthy();
src/ui/screens/trade-detail/Payoff.test.tsx:95:    expect(within(screen.getByRole('region', { name: 'Trade P&L' })).queryByText(/at expiration/)).toBeNull();
src/ui/screens/trade-detail/Payoff.test.tsx:99:describe('option Trade Detail value at expiration without a number (row 23.11)', () => {
src/ui/screens/trade-detail/Payoff.test.tsx:103:  it('should word the value at expiration at the latest close by the module when the Underlying Mark is missing or the contract is past its settlement', async () => {
src/ui/screens/trade-detail/Payoff.test.tsx:108:    expect(termIn("Value at expiration at XYZ's latest Mark")).toBe('Mark missing: XYZ, Thu Nov 19');
src/ui/screens/trade-detail/Payoff.test.tsx:115:    expect(termIn("Value at expiration at MNO's latest Mark")).toBe('Settlement Due: MNO Nov 20 $45 Put');
src/ui/screens/trade-detail/Placed.test.tsx:162:    expect(within(panel).queryByText(/Value at expiration/, { selector: 'dt, dd, span, small, p, li, div' })).toBeNull();
src/ui/screens/trade-detail/Result.test.tsx:94:    expect(termValue(result, 'Option Disposition Timing')).toBe('Mixed: 1 before expiration, 1 at expiration');
tests/integration/d7/payoff.test.ts:46:    // "If XYZ is at 52.00 at expiration" reads -401.30; the Mark-to-Market is the call's alone.
tests/integration/d7/payoff.test.ts:61:    // XYZ's Mark corrected to 58.00 moves the value at expiration to 198.70, and neither payoff curve.
tests/integration/d7/rejections.test.ts:48:      // A Stop at 58.00 has a value of 3.00 at expiration, not below the 2.00 entry.
tests/integration/d7s/confirm-plan.test.ts:24:    // Each basis: the condition, its distance, and the value at expiration only for an Underlying condition.
```

```
$ git grep -n -E "Review('|’)s order" -- src e2e tests plan specs
e2e/d9/open-list.spec.ts:7:// B9.9 (plan section 7.2, W51, W52): the four Trades of I9.10 open at Fri 11-13 (R-BREN-U, R-CORV-D, R-DALE-D, R-AXIO-U) in one Workspace. The Open list shows the rows in the Review's order,
e2e/d9/open-list.spec.ts:8:// under "In the Review's order", and each row's meter is named as W51 words it; a Settlement Due row has the dashed track.
e2e/d9/open-list.spec.ts:22:  test('should list the Open Trades in the Review’s order under the line In the Review’s order, each row’s meter named per W51', async ({ profile, copySetup }) => {
e2e/d9/open-list.spec.ts:35:    await expect(page.getByText("In the Review's order", { exact: true })).toBeVisible();
e2e/d9/open-list.spec.ts:38:    // The rows are the Review's cards in the Review's order, each with exactly one meter shown, named as the card's meter is.
plan/D07-prefactor-calculation-results.md:347:- **AC-REV-002 and AC-REV-006:** the Review's order and completion are unchanged (P67).
plan/D07S-prefactor-mark-to-market-valuation.md:431:- **AC-REV-002 and AC-REV-006:** the Review's order and completion are unchanged.
plan/D08-backup-and-restore.md:613:| T8.18 Benchmark generator | `npm run build:bench && npm run bench:generate` | The generator writes the D7 section 1.4 mix as a schema-7 artifact with the production `ArtifactWriter`, deterministic for its generator version, and records counts, digests, sizes, and expected values in `bench/dataset.json` (P35). **Revision 103:** **Generator version 8 (Q23).** It is set in `BENCH_GENERATOR_VERSION`, the build marker and the artifact's `releaseId` (`src/app/bench.ts`). **Expected values computed in Node (Q24, Q25).** After writing the artifact, the generator loads its records through the Restore path in Node. It computes the expected Open list rows with `openRowsOf`, which `src/ui/screens/TradeList.tsx` exports and the screen itself calls. It computes the Daily Review's order with the app's own view functions. The results are written to `bench/expected-open-rows.json` and `bench/dataset.json`. | T8.19. |
plan/D09-drafting-handoff.md:83:- **The Open list goes into attention order,** the Daily Review's order, so that moving between managing Trades and the daily review is simpler. The user called this a lean, not a final choice: plan for it, and tell the user what it costs (section 5).
plan/D09-trade-replay.md:15:- **A Stop-to-Target meter** shows where each Trade stands at a glance: on each Review card, on each row of the Open list, and on Trade Detail. The Open list goes into the Review's order, so the Trades that need you are at the top.
plan/D09-trade-replay.md:185:| W52 | Stage C: the Open list | The heading "Open Trades" gains the line "In the Review's order". |
plan/D09-trade-replay.md:745:  it should show the rows in the order the read returns them, under "In the Review's order"
plan/D09-trade-replay.md:817:| B9.9 The Open list | `open-list.spec.ts` | The four Trades at Fri 11-13; open the list; compare with the Review's order. | The rows in the Review's order under "In the Review's order"; each row's meter named per W51. |
plan/D09-trade-replay.md:842:| C9.8 The Open list's order | C | Six Open Trades: one past its Stop, one with no Mark, the rest at different distances. | The list is in the Review's order; Planned and Closed are unchanged. |
plan/D09-trade-replay.md:912:| AC-REV-002 (cumulative: the Review's order and resumption unchanged by the meter) | D9 | T9.31, T9.33 | I9.10; B9.8 | C9.7 | `npx playwright test e2e/d5r/review.spec.ts` (since TD.8) | The walk's order and saved outcomes are as before | covered (D9 gate T9.39, `gate-c1` and critic-c1; AC-PERF-001 also by the benchmark, `bench.md`) |
plan/D09.5-daily-review-redesign.md:594:3. it should put the cards in the returned Review's order, once
plan/D09.5-daily-review-redesign.md:1168:| B95.5 | `open-list.spec.ts` | A | The Open list is in the Review's order. |
plan/D09.5-handoff.md:123:- **The Open list follows the Review's order in full** (A301, T95.22), with the same one range read, and keeps its own row labels.
plan/D09C-handoff.md:7:This session **implements stage C of D9, "Trade replay": the meter and the Open list's order**, the deliverable's last stage. Each open Trade gains a small meter: where its Trade P&L sits between its Stop and its Target, with what is banked and where it stood the session before. The meter replaces the Stop-to-Target slider on the Review card, sits under the P&L on the Open list and tops the Conditions card on Trade Detail, reading the same everywhere. The Open list is sorted in the Review's order (attention first), and the old range position is removed. The breakdown is [D09-trade-replay.md](D09-trade-replay.md):
plan/D10-prefactor-design.md:28:**Found (confirmed by a temporary test, deleted).** The Open list has no "Needs you" group; the only effect is the row order ("In the Review's order"). `browseTrades` (`trade-views.ts`, about line 1020) builds each row's figures, badges and meter from `valuation.provisional?.evaluation` but passes the Mark-based `valuation.evaluation` to `attentionOf`, and `byAttentionOrder` sorts on that. Example: two Trades, Long 100 @ $50.00, Stop 47.50, Target 56.00; Monday's Marks XYZ 48.00 and ABC 52.00; a Provisional Price puts ABC at 47.00. XYZ's row ("P&L −$201.00 · −0.80R") sits above ABC's ("P&L −$301.00 · −1.20R · provisional Stop breached"). **This is specified:** `specs/design/trade-views-and-reporting.md` ("The Open list keeps its attention order at the current Expected Mark Date"), decision 144 ("the Open list keeps its attention order"), and D11's A347 ("so rows don't move when prices arrive. A row whose Stop or Target is crossed at a Provisional Price shows it, labelled, where it stands"), checked by `provisional.test.ts` ("should keep the Open list attention order from the Mark-based valuation"). Changing it is a spec change amending A347, decision 144's wording and the Trade Views sentence.
plan/D10-prefactor-design.md:30:**Settled (the user, 2026-12-03): change, order by the latest prices.** "We want to direct the trader's attention based on the most current data we have. If a stop has experienced a large adverse change in the current session, we want that to be presented to the trader while they can still do something about it, rather than only showing them after the session has closed." While the Open list is valued from Provisional Prices, its attention order uses the same evaluation as the row's figures (each Instrument at its Provisional Price, or its latest Mark when it has none), by the same ranking rules; rows move when prices arrive. With Marks alone the order is unchanged. The Daily Review's own order, the Plan Call and everything else ADR 0007 keeps from Provisional Prices stay Mark-only. Consequences: a spec change (the Trade Views sentence "The Open list keeps its attention order at the current Expected Mark Date"; the new plan decision amends decision 144's wording and D11's A347); the note "In the Review's order" needs words for the provisional case, proposed in the breakdown's words for the user's approval; `provisional.test.ts`'s "should keep the Open list attention order from the Mark-based valuation" and D11's A347 checks change in that task, as intended changes. Its own task in the breakdown, after the Valuation deepening returns the attention inputs with their source (section 5). Rejected: keeping D11's Mark-based order.
plan/D10-prefactor-drafting-handoff.md:73:   - **Texts:** the strings group 4 changes (the since line's cases, the held meter's "at expiration, Fri Nov 20", the Open list's "In the Review's order" while provisional).
plan/D10-prefactor-drafting-handoff.md:79:4. **Two items left to the breakdown:** the words that replace "In the Review's order" while the Open list is provisional; the exact read for the held expiration reading and its count. New words go to one approval batch, each with its nearest approved row.
plan/implementation-plan.md:160:| 147 | **The D10 prefactor's design: Trade Analysis says what a Trade holds and chooses its Instruments, Valuation returns the current figures with their source, and four changes on screen** (plan revision 140, 2026-12-04, the user's answers Q1 through Q27 in the D10 prefactor's design session). It amends decision 144 (2) ("the Open list keeps its attention order") and D11's A347. | **Why:** an architecture review at `acc25e5c` (tag `claude-opus-5.5-d11`) found 56 lines in 25 files outside Trade Analysis reading the Plan's Legs (38 of them `legs[0]`), `evaluate` taking one frame with a primary Instrument, and every caller of `valueTrade` merging the Mark-based and the provisional figures (D11's bugs T11.25-B1, T11.36-B2, T11.36-B3, T11.36-B5, T11.36-B6). D10's spreads would multiply each. **The decision** (design record [D10-prefactor-design.md](D10-prefactor-design.md)): (1) **A prefactor runs before D10's breakdown**, from `claude-opus-5.5-d11`. It keeps the Trade Record / Trade Analysis split (ADR 0001, ADR 0003), is shaped for several Legs and built for stock and single options, and replaces rather than layers. (2) **What a Trade holds** (section 3): `derive` returns the Planned Legs and the Instrument Positions as two linked lists, each Position with the Planned Legs it serves and an option Position with its expiration and contract status; `IncoherentFacts` carries the Planned Legs; the nearest expiration, "holds a stock position", "holds an option position" and the Watched Instruments are answered by lifecycle; `derive` builds the Trade Summary and `domain/trade-summary.ts` goes; the views pass the answer through and drop their copies of the Legs; one lint rule lets only Trade Analysis, Trade Record and tests read `.legs`. (3) **`evaluate`** (section 4) takes one observation per required Instrument, with no primary Instrument and a Provisional Price as its own kind of observation, and reports each Instrument's price and its source. (4) **Valuation** (section 5): `valueTrade` returns `current` and `marks` and makes every "provisional or Marks" choice; the meter, the attention inputs and the Change are built once inside Valuation; the Daily Review reads `marks` only. (5) **Four changes on screen**, each its own task after the deepening: the P&L card's since line measures a provisional P&L from the last Mark-based figure (Q1); every Change is measured from the session just before, with no line or tick when that session has no figure (Q19); the Open list's attention order follows the valuation it shows, Provisional Prices included (Q2); a meter shows on Trade Detail too while a contract is due for settlement, and from the day after expiration Trade Detail, the Open list and the Daily Review card hold the expiration session's reading until the settlement is recorded (Q17, Q18, Q25). (6) **Tests** (section 3.8): a test that reads a removed field changes only its read or shape, every value kept; the `expected-views.json` snapshots are regenerated with the diff in the evidence (decision 78's rule); browser tests change only for the four changes. (7) **Pruning** (section 7.1): each task removes the code it replaces with its unit tests, each removed case listed against the case that covers it; the gate's unused-code audit removes anything the prefactor left unused before the full run, instead of sending it to tech debt. (8) **Order and levels** (section 7): Trade Analysis's holdings, then `evaluate`, then Valuation, then the four changes, then the gate with a browser critic (Q24) and the benchmark. (9) **Spec changes made**, as agreed in [D10-prefactor-spec-changes.md](D10-prefactor-spec-changes.md): Trade Analysis's `DerivedTradeState`, `derive` and `evaluate` (six items); Trade Views' `browseTrades` and `getTradeDetail` (the Open list's order, the Change, the meter while settlement is due); the glossary gains Watched Instrument and Trade Summary. ADR 0007 is unchanged; the change to the Instrument Position row (item 4.1) was dropped under decision 69's glossary rule (Q27). **Kept as D11 left it:** from a session's completion until its Marks are saved, the figures show "Mark missing". **Left to D10:** `settlement[0]` (eight sites) and the single Instrument in the Replay, charts and measures. **Left to the breakdown:** the words for "In the Review's order" while the Open list is provisional; the read counts for holding the expiration reading. **Rejected:** the Open list keeping its Mark-based order (Q2); a Trade-wide option flag or a primary Instrument (Q9, Q14); one evaluation per call with a mode (Q16); no meter while settlement is due (Q17); the "Settlement Due" reading after expiration (Q18, Q25); measuring a Change from the last session with a figure (Q19); no critic (Q24); lifting the glossary rule (Q27). **Affected:** the summary table (a D10 prefactor row); D10's section; the spec map and every reading list. No acceptance scenario changes. **Durable compatibility:** none: no schema, store, seed, migration or backup-version change; derived-view snapshots change only under (6). **Numbering:** the next decision is 148. |
plan/spec-map.md:26:- **D9 tags added:** S052 (AC-CALC-003), S090 (the Review's ordering), S092 (`getTrade`), S167 (`evaluate`), S188 (`browseTrades`) and S260.
src/app/bench-generator.ts:1005:// Daily Review's order. The generator cannot render the screen in Node, so the caller supplies the two seams: a Restore
src/app/bench.ts:177:  // D7: the settlement family in the Review's order (expiration date, then Trade identity), each item's Trade,
src/coordinators/trade-views/open-order.test.ts:20:describe("browseTrades: the Open list follows the Review's order (T95.22, A301)", () => {
src/ui/screens/TradeList.test.tsx:891:    expect(screen.getByText("In the Review's order")).toBeTruthy();
src/ui/screens/TradeList.test.tsx:930:      expect(screen.queryByText("In the Review's order")).toBeNull();
src/ui/screens/TradeList.tsx:257:      <p className="list-order">In the Review's order</p>
```

```
$ grep -rn -E "^\| *W(3|4|8|22|25|29|48|51|52|157|178) *\|" plan
plan/D09-trade-replay.md:181:| W48 | Stage B: the line under the charts | "Since Fri Nov 13: Trade P&L −$150.00. The call moved −$0.75 a share: BREN's move −$0.52 · time −$0.22 · volatility −$0.01". Together: "BREN's move +$1.13 · time and volatility together −$0.04". Not split: "The put's move is not split: no implied volatility for Tue Nov 10. Its Mark changed +$0.87 since Mon Nov 9." Stock: "Since Fri Nov 13: Trade P&L +$280.00. AXIO moved +$1.40 a share." |
plan/D09-trade-replay.md:184:| W51 | Stage C: the meter's name and hover | "P&L +$990.00, 62% of the way to the Target. Realized +$400.00. Stop −$600.00, Target +$1,600.00. Up from +$850.00 on Thu Nov 12." "P&L −$920.00, past the Stop by $180.00. …" With no Mark: the reason, then the rails. The meter shows no visible words. Decision 120: what was realized reads "Realized" whatever its sign ("Realized +$400.00", "Realized −$440.00"), replacing D9A-R's W57 rule of "Banked" for a gain. |
plan/D09-trade-replay.md:185:| W52 | Stage C: the Open list | The heading "Open Trades" gains the line "In the Review's order". |
plan/D08P-trade-detail-cockpit.md:166:| W3 | P&L card, Open | Accessible name "Trade P&L". Figure "$188.05". Line "+$169.35 since Mon Oct 12". Then "1 of 2 contracts open" (stock: "100 of 100 shares open"; one: "1 of 1 contract open"). With an unavailable Trade P&L, the reason at the `figure` length and no change line. Before any Marks: "—" and "Trade P&L once the Mon Oct 12 session ends", naming `firstMarksDue`'s session (revision 91). |
plan/D08P-trade-detail-cockpit.md:167:| W4 | P&L card, other states | Planned: "—", "Trade P&L once the entry is recorded and marked", "0 of 2 contracts open". Settlement Due: "Settlement Due: NVDA 18 Dec 2026 150 Call", then "Trade P&L once the expiration is recorded". Closed: the realized P&L, "+1.10R realized, final", then the Result rows with their existing labels (Terminal Disposition, Option Disposition Timing, Close Reason). Incoherent: "Not available", then "Trade P&L". |
plan/D08P-trade-detail-cockpit.md:171:| W8 | Today drawer | Heading "Marks: Thu Oct 15 against Wed Oct 14". Comparison table columns: empty, "<earlier date>", "<date>", "Change". Rows "MNO Mark", "Put Mark" (or "Call Mark"; stock "XYZ Mark"). Note: "Wed Oct 14 has no Marks, so Thu Oct 15 is compared with Tue Oct 13." Heading "Where the prices sit" (stock: "Where the price sits"). Track titles "Option price" and the symbol, with markers "entry", "now" and the earlier date. Each track's accessible name lists the Stop, Target and now prices. Before Marks: "No Marks yet. This Trade opened Fri Oct 9 at 4:30 pm. Its first Marks, and every figure that needs them, are due once the Mon Oct 12 session ends." The opening date and time are the opening Position Change's, in the Workspace zone, and the session is `firstMarksDue`'s (revision 91). The Valuation's Mark provenance, the dated line and At entry keep their words (W19 aside). |
plan/D08R-trade-detail-refactor.md:144:| W22 | Rail, P&L card | When today's figure isn't available: the reason as now, then "+$340.00 at the Tue Nov 10 Marks" ("Mark" for stock). |
plan/D08R-trade-detail-refactor.md:147:| W25 | An expired option's Marks cell | "Expired", with the screen-reader name "Expired Fri Nov 20". |
plan/D08R-trade-detail-refactor.md:151:| W29 | Today's column headings | "Today, Thu Oct 15", "Yesterday, Wed Oct 14", "Change"; on a weekend or holiday "Next session, Mon Oct 19". Rows "XYZ Mark", "Call Mark" (stock "XYZ Mark"). A cell without a Mark reads "—". |
plan/D11-pricing-provider.md:184:| W157 | Open list and Trade page, one line above figures valued from Provisional Prices, and as an Instrument's price | "Prices at 2:15 PM · provisional"; "$57.80 at 2:15 PM · provisional" |
plan/D11-pricing-provider.md:205:| W178 | After a press, beside the price of an Instrument with no current price, in place of W157's price form | "mark as of Nov 27" |
plan/D07S-option-price-stops-and-targets.md:113:| W3 | Field error beside the Underlying field; `MissingStop` / `MissingTarget` on an option Plan | "Enter a Stop on MNO, an option price, or both." / "Enter a Target on MNO, an option price, or both." |
plan/D07S-option-price-stops-and-targets.md:114:| W4 | Field error beside the option-price Stop; `NoPositiveRisk` with an option-price condition | Long Call and Long Put: "The option-price Stop must be below the intended entry price to calculate Risk properly." Cash-Secured Put: "The option-price Stop must be above the intended entry price to calculate Risk properly." (The user's words, 2026-11-11, replacing the proposed "…, so the Plan has a positive risk.") |
plan/D07S-option-price-stops-and-targets.md:118:| W8 | Review card, under the risk figures: a list headed "Conditions", one line per condition | "Stop on MNO at or below 41.00: Active"; "Stop on the option price at or above $3.60: Breached, $20.00 beyond"; "Target on MNO at or above 44.50: Reached"; a condition with no reading shows its reason's figure from `calculation-words.ts`, for example "Stop on MNO at or below 41.00: Mark missing: MNO, Wed Oct 14". A stock card reads "Stop at or below $47.50: Active". |
```

```
$ git grep -n -E "pnlLine|pnlFigure|pnl-card|pnlCard" -- e2e
e2e/d6/exit.spec.ts:67:    await expect(detail.pnlFigure(again)).toContainText('$248.00');
e2e/d6/exit.spec.ts:68:    await expect(detail.pnlLine(again)).toContainText('0.99R');
e2e/d6/responsive-a11y.spec.ts:173:    await expect(detail.pnlFigure(page)).toHaveText(LOSS);
e2e/d7p/layout.spec.ts:110:    await expect(detail.pnlCard(page)).toBeVisible(LAUNCH);
e2e/d8p/cockpit.spec.ts:55:      await expect(detail.pnlCard(page)).toBeVisible();
e2e/d8p/cockpit.spec.ts:56:      await expect(detail.pnlFigure(page)).toHaveText('$218.05');
e2e/d8p/cockpit.spec.ts:57:      await expect(detail.pnlLine(page)).toHaveText('+$30.00 since Wed Oct 14');
e2e/d8p/cockpit.spec.ts:58:      await expect(detail.pnlCard(page)).toContainText('1 of 2 contracts open');
e2e/d8p/responsive-a11y.spec.ts:83:        const figure = await detail.pnlFigure(page).evaluate((element) => {
e2e/d8p/states.spec.ts:58:    await expect(detail.pnlFigure(page)).toHaveText('Settlement Due: MNO Nov 20 $45 Put');
e2e/d8p/states.spec.ts:59:    await expect(detail.pnlLine(page)).toHaveText('Trade P&L once the expiration is recorded');
e2e/d8p/states.spec.ts:87:    await expect(detail.pnlFigure(page)).toHaveText('$248.70');
e2e/d8p/states.spec.ts:88:    await expect(detail.pnlLine(page)).toHaveText('+0.69R realized, final');
e2e/d8p/states.spec.ts:129:      await expect(detail.pnlFigure(page)).toHaveText('$398.00');
e2e/d8p/states.spec.ts:130:      await expect(detail.pnlLine(page)).toHaveText('+1.99R realized, final');
e2e/d8p/states.spec.ts:151:      await expect(detail.pnlFigure(page)).toHaveText('$199.00');
e2e/d8p/states.spec.ts:152:      await expect(detail.pnlCard(page)).toContainText('100 of 100 shares open');
e2e/d8p/states.spec.ts:174:      await expect(detail.pnlFigure(page)).toHaveText('$180.00');
e2e/d8p/states.spec.ts:175:      await expect(detail.pnlCard(page)).toContainText('100 of 100 shares open');
e2e/d8p/states.spec.ts:198:    await expect(detail.pnlFigure(page)).toHaveText('Not available');
e2e/d8p/states.spec.ts:199:    await expect(detail.pnlLine(page)).toHaveText('Trade P&L');
e2e/d8p/states.spec.ts:200:    await expect(detail.pnlCard(page)).not.toContainText('shares open');
e2e/d8r/rail.spec.ts:14:  await expect(detail.pnlCard(page).getByText(GONE)).toHaveCount(0);
e2e/d8r/rail.spec.ts:31:      await expect(detail.pnlFigure(page)).toHaveText('$218.05');
e2e/d8r/rail.spec.ts:32:      await expect(detail.pnlLine(page)).toHaveText('+$30.00 since Wed Oct 14');
e2e/d8r/rail.spec.ts:41:      await expect(detail.pnlLine(page)).not.toContainText(/ at the .* Marks?$/);
e2e/d8r/rail.spec.ts:48:      await expect(detail.pnlFigure(page)).not.toHaveText('$218.05');
e2e/d8r/rail.spec.ts:49:      await expect(detail.pnlCard(page).getByText('+$218.05 at the Thu Oct 15 Marks', { exact: true })).toBeVisible();
e2e/d8r/rail.spec.ts:50:      await expect(detail.pnlCard(page).getByText('Mark missing: XYZ Dec 18 $55 Call, Fri Oct 16', { exact: true })).toBeVisible();
e2e/support/detail/rail-a.ts:20:export const pnlCard = (page: Page): Locator => regionOf(page, 'Trade P&L');
e2e/support/detail/rail-a.ts:21:export const pnlFigure = (page: Page): Locator => pnlCard(page).locator('.pnl-figure');
e2e/support/detail/rail-a.ts:22:export const pnlLine = (page: Page): Locator => pnlCard(page).locator('.pnl-line');
e2e/support/detail/rail-a.ts:23:export const currentMarkedPnl = pnlFigure;
e2e/support/detail/rail-a.ts:24:export const result = (page: Page): Locator => pnlCard(page).locator('.pnl-result');
e2e/support/detail/rail-a.ts:26:export const resultValue = (page: Page, term: string): Locator => valueIn(pnlCard(page), term);
```

```
$ git grep -n -E "marksTable|marksCell|marksHeadings" -- e2e
e2e/d4/breach-overrun.spec.ts:21:    await expect(detail.marksCell(page, 'XYZ Mark', 'Today')).toHaveText('$47.00');
e2e/d4/breach-overrun.spec.ts:52:    await expect(detail.marksCell(page, 'XYZ Mark', 'Yesterday')).toHaveText('$47.00');
e2e/d4/expected-mark.spec.ts:38:    for (const column of ['Today', 'Yesterday', 'Change'] as const) await expect(detail.marksCell(page, 'XYZ Mark', column)).toHaveText('—');
e2e/d4/expected-mark.spec.ts:46:    await expect(detail.marksHeadings(page)).toHaveText(['Today, Tue Oct 13', 'Yesterday, Mon Oct 12', 'Change']);
e2e/d4/expected-mark.spec.ts:47:    await expect(detail.marksCell(page, 'XYZ Mark', 'Yesterday')).toHaveText('$52.00');
e2e/d4/expected-mark.spec.ts:54:    await expect(detail.marksCell(page, 'XYZ Mark', 'Yesterday')).toHaveText('$52.00');
e2e/d4/responsive-a11y.spec.ts:193:    await expect(detail.marksCell(page, 'ABC Mark', 'Today')).toHaveText('$27.50');
e2e/d4/runtime-failure.spec.ts:62:    await expect(detail.marksCell(page, 'ABC Mark', 'Today')).toHaveText('—');
e2e/d8p/states.spec.ts:48:    await expect(detail.marksHeadings(page)).toHaveText(['Today, Mon Nov 23', 'Yesterday, Fri Nov 20', 'Change']);
e2e/d8p/states.spec.ts:49:    await expect(detail.marksTable(page).locator('tbody th')).toHaveText(['MNO Mark', 'Put Mark']);
e2e/d8p/states.spec.ts:50:    await expect(detail.marksCell(page, 'Put Mark', 'Today')).toHaveText('Expired');
e2e/d8p/states.spec.ts:51:    await expect(detail.marksCell(page, 'Put Mark', 'Today')).toHaveAccessibleName('Expired Fri Nov 20');
e2e/d8p/states.spec.ts:52:    await expect(detail.marksCell(page, 'Put Mark', 'Change')).toHaveText('—');
e2e/d8p/states.spec.ts:80:    await expect(detail.marksHeadings(page).nth(1)).toHaveText('Expired Fri Nov 20');
e2e/d8p/states.spec.ts:81:    await expect(detail.marksCell(page, 'Put Mark', 'Today')).toHaveText('');
e2e/d8p/states.spec.ts:82:    await expect(detail.marksCell(page, 'MNO Mark', 'Today')).toHaveText('');
e2e/d8p/states.spec.ts:83:    await expect(detail.marksCell(page, 'Put Mark', 'Change')).toHaveText('—');
e2e/d8p/states.spec.ts:84:    await expect(detail.marksCell(page, 'Put Mark', 'Yesterday')).toHaveText('Expired');
e2e/d8p/states.spec.ts:85:    await expect(detail.marksCell(page, 'Put Mark', 'Yesterday')).toHaveAccessibleName('Expired Fri Nov 20');
e2e/d8p/states.spec.ts:155:      await expect(detail.marksTable(page)).toBeVisible();
e2e/d8p/states.spec.ts:156:      await expect(detail.marksCell(page, 'ABC Mark', 'Change')).toHaveText('—');
e2e/d8r/responsive-a11y.spec.ts:61:  const table = detail.marksTable(page);
e2e/d8r/states.spec.ts:47:    await expect(detail.marksHeadings(page)).toHaveText(['Today, Mon Nov 23', 'Exit Fri Nov 13', 'Change']);
e2e/d8r/states.spec.ts:48:    await expect(detail.marksTable(page).locator('tbody th')).toHaveText(['NVDA Mark', 'Call Mark']);
e2e/d8r/states.spec.ts:49:    await expect(detail.marksCell(page, 'Call Mark', 'Yesterday')).toHaveText('$12.40');
e2e/d8r/states.spec.ts:50:    await expect(detail.marksCell(page, 'Call Mark', 'Today')).toHaveText('');
e2e/d8r/states.spec.ts:51:    await expect(detail.marksCell(page, 'NVDA Mark', 'Today')).toHaveText('');
e2e/d8r/states.spec.ts:52:    await expect(detail.marksCell(page, 'Call Mark', 'Change')).toHaveText('—');
e2e/d8r/states.spec.ts:53:    await expect(detail.marksCell(page, 'NVDA Mark', 'Change')).toHaveText('—');
e2e/d8r/states.spec.ts:55:    await expect(detail.marksCell(page, 'NVDA Mark', 'Yesterday')).toHaveText('—');
e2e/d8r/states.spec.ts:67:    await expect(detail.marksTable(page)).toHaveCount(0);
e2e/d8r/states.spec.ts:88:    await expect(detail.marksTable(page)).toHaveCount(0);
e2e/d8r/today.spec.ts:14:      await expect(detail.marksHeadings(page)).toHaveText(['Today, Thu Oct 15', 'Yesterday, Wed Oct 14', 'Change']);
e2e/d8r/today.spec.ts:15:      await expect(detail.marksTable(page).locator('tbody th')).toHaveText(['XYZ Mark', 'Call Mark']);
e2e/d8r/today.spec.ts:16:      await expect(detail.marksTable(page).locator('tbody tr').nth(0).locator('td')).toHaveText(['57.90', '57.40', '+0.50']);
e2e/d8r/today.spec.ts:17:      await expect(detail.marksTable(page).locator('tbody tr').nth(1).locator('td')).toHaveText(['$3.20', '$2.90', '+$0.30']);
e2e/d8r/today.spec.ts:29:      await expect(detail.marksHeadings(page)).toHaveText(['Today, Fri Oct 16', 'Yesterday, Thu Oct 15', 'Change']);
e2e/d8r/today.spec.ts:30:      await expect(detail.marksTable(page).locator('tbody tr').nth(0).locator('td')).toHaveText(['—', '57.90', '—']);
e2e/d8r/today.spec.ts:31:      await expect(detail.marksTable(page).locator('tbody tr').nth(1).locator('td')).toHaveText(['—', '$3.20', '—']);
e2e/d8r/today.spec.ts:38:      await expect(detail.marksHeadings(page)).toHaveText(['Next session, Mon Oct 19', 'Yesterday, Fri Oct 16', 'Change']);
e2e/d8r/today.spec.ts:39:      await expect(detail.marksTable(page).locator('tbody tr').nth(0).locator('td')).toHaveText(['—', '—', '—']);
e2e/d8r/today.spec.ts:40:      await expect(detail.marksTable(page).locator('tbody tr').nth(1).locator('td')).toHaveText(['—', '—', '—']);
e2e/d8r/today.spec.ts:41:      await expect(detail.marksTable(page)).not.toContainText('57.90');
e2e/d8r/today.spec.ts:42:      await expect(detail.marksTable(page)).not.toContainText('3.20');
e2e/d8r/today.spec.ts:52:    await expect(detail.marksHeadings(page)).toHaveText(['Today, Mon Oct 12', 'Yesterday, Fri Oct 9', 'Change']);
e2e/d8r/today.spec.ts:54:    await expect(detail.marksTable(page).locator('tbody tr').nth(0).locator('td')).toHaveText(['—', '—', '—']);
e2e/d8r/today.spec.ts:55:    await expect(detail.marksTable(page).locator('tbody tr').nth(1).locator('td')).toHaveText(['—', '—', '—']);
e2e/support/detail/today.ts:7:export const marksTable = (page: Page): Locator => roleOf(detailRoot(page), 'table', { name: 'Marks', exact: true });
e2e/support/detail/today.ts:8:export const marksHeadings = (page: Page): Locator => marksTable(page).locator('thead th');
e2e/support/detail/today.ts:10:export const marksCell = (page: Page, row: string, column: keyof typeof MARKS_COLUMN): Locator =>
e2e/support/detail/today.ts:11:  marksTable(page).locator('tbody tr').filter({ has: page.locator('th', { hasText: new RegExp(`^${row}$`) }) }).locator('td').nth(MARKS_COLUMN[column] - 1);
```

```
$ git grep -n -l -E "conditions-card|listMeters|reviewMeters|meterOf\(|meter-previous|now-draw|getByRole\('img'" -- e2e
e2e/d11/provisional.spec.ts
e2e/d5r/marks.spec.ts
e2e/d5r/responsive-a11y.spec.ts
e2e/d5r/review.spec.ts
e2e/d5r/sliders.spec.ts
e2e/d5r/support.ts
e2e/d7p/layout.spec.ts
e2e/d8p/history.spec.ts
e2e/d9/gaps.spec.ts
e2e/d9/meter-a11y.spec.ts
e2e/d9/meter-detail.spec.ts
e2e/d9/open-list.spec.ts
e2e/d9/support.ts
e2e/d95/card.spec.ts
e2e/d95/close-review.spec.ts
e2e/d95/replay-strip.spec.ts
e2e/d95/replay.spec.ts
e2e/d9r2/history.spec.ts
e2e/support/detail/payoff.ts
```

```
$ git grep -n -l -E "openOpenList|name: 'Open Trades'|list-order" -- e2e
e2e/d11/layout.spec.ts
e2e/d11/provisional.spec.ts
e2e/d2/narrow.spec.ts
e2e/d2/responsive-a11y.spec.ts
e2e/d2/runtime-failure.spec.ts
e2e/d2/support.ts
e2e/d2/ui-alignment.spec.ts
e2e/d4/hold.spec.ts
e2e/d4/no-save.spec.ts
e2e/d4/responsive-a11y.spec.ts
e2e/d4/runtime-failure.spec.ts
e2e/d4/update.spec.ts
e2e/d5/due-timing.spec.ts
e2e/d5/no-save.spec.ts
e2e/d5/update.spec.ts
e2e/d5r/responsive-a11y.spec.ts
e2e/d5r/sliders.spec.ts
e2e/d6/no-save.spec.ts
e2e/d6/responsive-a11y.spec.ts
e2e/d6/runtime-failure.spec.ts
e2e/d7/no-save.spec.ts
e2e/d7/runtime-failure.spec.ts
e2e/d7p/layout.spec.ts
e2e/d7s/conditions.spec.ts
e2e/d9/meter-a11y.spec.ts
e2e/d9/open-list.spec.ts
e2e/d9/support.ts
e2e/d95/keyboard-day.spec.ts
e2e/d95/open-list.spec.ts
e2e/d95/upgrade.spec.ts
```

```
$ git grep -n -E "data-state|dashed" -- e2e 'src/**/*.test.tsx' 'src/**/*.test.ts'
e2e/d11/review-fetched.spec.ts:30:  await expect(stepNamed(page, 'Marks')).toHaveAttribute('data-state', 'done');
e2e/d5r/sliders.spec.ts:55:  test('should draw T-A’s pointer right of break-even, T-B’s pointer pinned at the Stop end in the square shape, T-C’s track dashed with no pointer, each named by its figures', async ({ profile, copySetup }) => {
e2e/d5r/sliders.spec.ts:61:    // Before any Mark, T-A's track is already dashed.
e2e/d5r/sliders.spec.ts:85:    // T-C: no Mark, so the track is dashed and named by the reason, and there is no pointer.
e2e/d5r/sliders.spec.ts:87:    await expect(meterOf(page, tC)).toHaveAttribute('data-state', 'empty');
e2e/d5r/sliders.spec.ts:89:    expect(await meterOf(page, tC).getByTestId('meter-track').evaluate((el) => getComputedStyle(el).borderStyle)).toBe('dashed');
e2e/d5r/sliders.spec.ts:90:    expect(await meterOf(page, tA).getByTestId('meter-track').evaluate((el) => getComputedStyle(el).borderStyle)).not.toBe('dashed');
e2e/d5r/sliders.spec.ts:97:    // Each Trade with a Mark is drawn, with its track not dashed; the Trade without one is empty, with its track dashed and no pointer.
e2e/d5r/sliders.spec.ts:99:      await expect(meterOf(page, trade)).toHaveAttribute('data-state', 'filled');
e2e/d5r/sliders.spec.ts:104:    // Saving DEF's Mark moves T-C's meter from dashed to drawn, with no reload.
e2e/d5r/sliders.spec.ts:106:    await expect(meterOf(page, tC)).toHaveAttribute('data-state', 'filled');
e2e/d5r/support.ts:92:// A meter's track is dashed when there is no Mark. Polled: a list that re-renders leaves a detached track, whose computed style is empty and says nothing.
e2e/d5r/support.ts:93:export const expectTrackDashed = (meter: Locator, dashed: boolean): Promise<void> =>
e2e/d5r/support.ts:95:    .poll(() => meter.getByTestId('meter-track').evaluate((el) => getComputedStyle(el).borderStyle), { message: dashed ? 'the track is dashed' : 'the track is not dashed' })
e2e/d5r/support.ts:96:    .toEqual(dashed ? 'dashed' : expect.not.stringMatching(/^(dashed|)$/));
e2e/d9/meter-detail.spec.ts:7:// visible words; on a day with no Mark (Tue 11-17) the track is dashed, named by the reason, and keeps the lines and the session before's result.
e2e/d9/meter-detail.spec.ts:21:    await expect(meter).toHaveAttribute('data-state', 'filled');
e2e/d9/meter-detail.spec.ts:33:  test('should show the dashed track on a day with a missing Mark, named by the reason, with the lines and the session before kept', async ({ profile, copySetup }) => {
e2e/d9/meter-detail.spec.ts:41:    await expect(meter).toHaveAttribute('data-state', 'empty');
e2e/d9/open-list.spec.ts:8:// under "In the Review's order", and each row's meter is named as W51 words it; a Settlement Due row has the dashed track.
e2e/d9/open-list.spec.ts:52:  test('should show the dashed track on a Settlement Due row', async ({ profile }) => {
e2e/d9/open-list.spec.ts:65:    await expect(meter).toHaveAttribute('data-state', 'empty');
e2e/d9/support.ts:283:// The Review's card order and the dashed-track check live in D5R's support (since TD.8); D9's specs reach them here.
src/ui/cockpit/drawers/payoff.test.tsx:15:  it('should draw one chart with the planned line dashed and the current line solid, each with its text-equivalent table', () => {
src/ui/cockpit/meter/meter.test.tsx:116:  it('should draw a dashed, empty track with no pointer when there is no Mark, keeping the faint mark', () => {
src/ui/cockpit/meter/meter.test.tsx:118:    expect(container.querySelector('.meter')?.getAttribute('data-state')).toBe('empty');
src/ui/cockpit/meter/meter.test.tsx:127:    expect(meter().container.querySelector('.meter')?.getAttribute('data-state')).toBe('filled');
src/ui/cockpit/rail/conditions.props.test.ts:264:  it("should show the dashed track when today's Mark is missing", () => {
src/ui/cockpit/rail/conditions.props.test.ts:268:    expect(meter.getAttribute('data-state')).toBe('empty');
src/ui/cockpit/rail/conditions.props.test.ts:269:    // The reason first, then the rails and the session before, which the dashed track still names.
src/ui/cockpit/rail/conditions.props.test.ts:273:  it('should show the dashed track at the top of the card on an Open Detail awaiting its first Marks', () => {
src/ui/cockpit/rail/conditions.props.test.ts:287:    expect(meter.getAttribute('data-state')).toBe('empty');
src/ui/cockpit/replay/corridor.test.tsx:320:  it('should draw a dashed line through both charts at each Position Change after the entry, labelled "Sold 2 at $4.00"', () => {
src/ui/screens/ReviewCardMeter.test.tsx:148:  it('should show the dashed track named by the reason when the Mark is missing', async () => {
src/ui/screens/ReviewCardMeter.test.tsx:155:    expect(xyz.getAttribute('data-state')).toBe('empty');
src/ui/screens/ReviewCardMeter.test.tsx:173:    expect(meterIn(cardOf('XYZ', 1)).getAttribute('data-state')).toBe('empty');
src/ui/screens/TradeList.test.tsx:894:  it('should show the dashed track on a row with no Mark or a Settlement Due contract', async () => {
src/ui/screens/TradeList.test.tsx:898:    expect(meter(first!).getAttribute('data-state')).toBe('empty');
src/ui/screens/TradeList.test.tsx:900:    expect(meter(second!).getAttribute('data-state')).toBe('empty');
src/ui/screens/TradeList.test.tsx:904:  it('should show the dashed track named by the Settlement Due reason on a Settlement Due contract row', async () => {
src/ui/screens/TradeList.test.tsx:910:    expect(meter.getAttribute('data-state')).toBe('empty');
```

```
$ git grep -n -E "A347|attention order|Mark-based valuation" -- e2e tests 'src/**/*.test.ts' 'src/**/*.test.tsx'
e2e/d4/review.spec.ts:6:  test('should list the position cards with their Marks inside in attention order with reasons and, after relaunch, Complete with every Action shown, with four Action Entries and four observation records stored', async ({ profile }) => {
e2e/d4/review.spec.ts:26:    // The cards in attention order with the band for each, and the reason once a card is open.
e2e/d5r/review.spec.ts:26:    // The walk is in attention order: the two XYZ Trades owe a Mark and more, so they come first. A saved Mark re-sorts it (the two XYZ cards go last).
e2e/d5r/sliders.spec.ts:34:    // With no Monday Marks, T-A's card (it also owes Friday's gap) comes before T-F's in attention order, so T-F is the second holder of XYZ.
src/app/bench-generator.test.ts:571:  it('should write the Daily Review walk in the application attention order, not in Trade identity order', async () => {
src/coordinators/daily-review/daily-review.test.ts:196:describe('attention order', () => {
src/coordinators/trade-views/provisional.test.ts:16:// T11.25: the provisional valuation of the Open list and Trade Detail (D11 A346, A347; AC-MARK-007).
src/coordinators/trade-views/provisional.test.ts:222:  it('should keep the Open list attention order from the Mark-based valuation', async () => {
src/ui/screens/ReviewCards.test.tsx:22:// The card fixture (breakdown section 4): the Monday Marks, in attention order T-B, T-C, T-F, T-A, T-E.
src/ui/screens/ReviewCards.test.tsx:261:  it('should render one card per walked Trade in attention order, each a heading button showing the Underlying, what remains, its band as text, and its meter, with no Stop Target legend and no Continue to Trades', async () => {
src/ui/screens/ReviewCards.test.tsx:497:  it("should put each card's Trade id on its list item as data-trade-id, in attention order (t-b, t-c, t-f, t-a, t-e)", async () => {
src/ui/screens/TradeListLatestPrices.test.tsx:12:// T11.26: the Open list's "Get latest prices" and its provisional figures (D11 A341, A346, A347; W157, W173 to W178).
src/ui/screens/held-review.test.ts:306:    // The row lists t-f before t-a, but T-A comes before T-F in the held attention order.
```

```
$ git grep -n -E "context\.clock|setFixedTime|setClock\(|launchD11\(|TUESDAY_1[0-9]{3}|closeOf\(" -- e2e/d11 e2e/d4/support.ts e2e/d9/support.ts e2e/d9/meter-detail.spec.ts
e2e/d11/key-refused.spec.ts:3:import { CONNECTED, epochOf, expect, forBothWidths, launchD11, openApp, openPriceData, openReview, setCloses, TUESDAY_1000, TUESDAY_1640 } from './support.ts';
e2e/d11/key-refused.spec.ts:30:  const context = await launchD11(profile, emulator, TUESDAY_1640, { width });
e2e/d11/key-refused.spec.ts:45:  const context = await launchD11(profile, emulator, TUESDAY_1640, { width });
e2e/d11/key-refused.spec.ts:60:  const context = await launchD11(profile, emulator, TUESDAY_1000, { width });
e2e/d11/layout.spec.ts:4:import { CONNECTED, epochOf, expect, launchD11, openApp, openReview, setCloses, test, TUESDAY_1000, TUESDAY_1620 } from './support.ts';
e2e/d11/layout.spec.ts:49:    const context = await launchD11(profile, emulator, TUESDAY_1000, { width });
e2e/d11/layout.spec.ts:66:    const context = await launchD11(profile, emulator, TUESDAY_1620, { width });
e2e/d11/layout.spec.ts:87:    const context = await launchD11(profile, emulator, TUESDAY_1000, { width });
e2e/d11/offline.spec.ts:3:import { CONNECTED, expect, firstPage, forBothWidths, launchD11, openReview, TUESDAY_1640 } from './support.ts';
e2e/d11/offline.spec.ts:12:  const offline = await launchD11(profile, emulator, TUESDAY_1640, { offline: true, width });
e2e/d11/offline.spec.ts:35:  const again = await launchD11(profile, emulator, TUESDAY_1640, { offline: true, width });
e2e/d11/override.spec.ts:3:import { CONNECTED, expect, forBothWidths, launchD11, openApp, openReview, setCloses, TUESDAY_1640, WEDNESDAY_1000 } from './support.ts';
e2e/d11/override.spec.ts:11:  const first = await launchD11(profile, emulator, TUESDAY_1640, { width });
e2e/d11/override.spec.ts:32:  const later = await launchD11(profile, emulator, WEDNESDAY_1000, { width });
e2e/d11/price-data.spec.ts:27:  const context = await launchD11(profile, emulator, MONDAY_1700, { width });
e2e/d11/price-data.spec.ts:86:  const first = await launchD11(profile, emulator, MONDAY_1700, { width });
e2e/d11/price-data.spec.ts:94:  const context = await launchD11(profile, emulator, MONDAY_1700, { width });
e2e/d11/provisional.spec.ts:4:import { ABC_DEF_D11, CONNECTED, epochOf, expect, forBothWidths, test, launchD11, openApp, openReview, setCloses, TUESDAY_1000, TUESDAY_1620, TUESDAY_1640 } from './support.ts';
e2e/d11/provisional.spec.ts:36:  const context = await launchD11(profile, emulator, TUESDAY_1000, { width });
e2e/d11/provisional.spec.ts:96:  for (const clock of [TUESDAY_1620, TUESDAY_1640]) {
e2e/d11/provisional.spec.ts:97:    const context = await launchD11(profile, emulator, clock, { width });
e2e/d11/provisional.spec.ts:113:  const context = await launchD11(profile, emulator, TUESDAY_1000, { width });
e2e/d11/provisional.spec.ts:129:  const context = await launchD11(profile, emulator, TUESDAY_1000, { width });
e2e/d11/provisional.spec.ts:168:  const context = await launchD11(profile, emulator, TUESDAY_1000, { width });
e2e/d11/provisional.spec.ts:176:  await context.clock.setFixedTime(new Date(TUESDAY_1640));
e2e/d11/provisional.spec.ts:192:    const context = await launchD11(profile, emulator, TUESDAY_1000, { width });
e2e/d11/provisional.spec.ts:218:  const context = await launchD11(profile, emulator, TUESDAY_1000, { width });
e2e/d11/provisional.spec.ts:236:  const context = await launchD11(profile, emulator, TUESDAY_1000, { width: 1280 });
e2e/d11/provisional.spec.ts:255:  const context = await launchD11(profile, emulator, TUESDAY_1000, { width: 1280 });
e2e/d11/resize.spec.ts:3:import { ABC_DEF_D11, buildCandleTrade, CONNECTED, expect, expectNoSidewaysScroll, forBothWidths, KEY, launchD11, openApp, openPriceData, setWidth, TUESDAY_1000 } from './support.ts';
e2e/d11/resize.spec.ts:10:  const context = await launchD11(profile, emulator, TUESDAY_1000, { width });
e2e/d11/restore-key.spec.ts:9:  const context = await launchD11(profile, emulator, MONDAY_1700, { width });
e2e/d11/review-diagnostics.spec.ts:4:import { CONNECTED, expect, forBothWidths, launchD11, OPTION_CONNECTED, OPTION_SYMBOL, openApp, openReview, setCloses, TUESDAY_1640 } from './support.ts';
e2e/d11/review-diagnostics.spec.ts:60:    const context = await launchD11(profile, emulator, TUESDAY_1640, { width });
e2e/d11/review-diagnostics.spec.ts:76:  const context = await launchD11(profile, emulator, TUESDAY_1640, { width });
e2e/d11/review-diagnostics.spec.ts:109:  const context = await launchD11(profile, emulator, TUESDAY_1640, { width });
e2e/d11/review-fetched.spec.ts:3:import { CONNECTED, expect, forBothWidths, KEY, launchD11, openApp, openReview, setCloses, TUESDAY_1530, TUESDAY_1620, TUESDAY_1640 } from './support.ts';
e2e/d11/review-fetched.spec.ts:22:  const context = await launchD11(profile, emulator, TUESDAY_1640, { width });
e2e/d11/review-fetched.spec.ts:59:  [TUESDAY_1530, '15:30', 'Mon Oct 12', '2026-10-12..2026-10-12'],
e2e/d11/review-fetched.spec.ts:60:  [TUESDAY_1620, '16:20', 'Mon Oct 12', '2026-10-12..2026-10-12'],
e2e/d11/review-fetched.spec.ts:61:  [TUESDAY_1640, '16:40', 'Tue Oct 13', '2026-10-13..2026-10-13'],
e2e/d11/review-fetched.spec.ts:67:    if (clock === TUESDAY_1640) {
e2e/d11/review-fetched.spec.ts:68:      const earlier = await launchD11(profile, emulator, TUESDAY_1530, { width });
e2e/d11/review-fetched.spec.ts:75:    const context = await launchD11(profile, emulator, clock, { width });
e2e/d11/support.ts:18:export const TUESDAY_1530 = '2026-10-13T19:30:00Z';
e2e/d11/support.ts:19:export const TUESDAY_1620 = '2026-10-13T20:20:00Z';
e2e/d11/support.ts:20:export const TUESDAY_1640 = '2026-10-13T20:40:00Z';
e2e/d11/support.ts:22:export const TUESDAY_1000 = '2026-10-13T14:00:00Z';
e2e/d11/support.ts:36:export async function launchD11(profile: Profile, emulator: Emulator, instant: string, options: { offline?: boolean; width?: number } = {}): Promise<BrowserContext> {
e2e/d11/support.ts:157:  const first = await launchD11(profile, emulator, TUESDAY_1640, { width });
e2e/d11/support.ts:167:  const context = await launchD11(profile, emulator, FRIDAY_1000, { width });
e2e/d4/support.ts:26:export const TUESDAY_1700 = '2026-10-13T21:00:00Z';
e2e/d4/support.ts:30:// real in setFixedTime); the app reads the system clock, so every page of the context sees it.
e2e/d4/support.ts:32:  await context.clock.setFixedTime(new Date(instant));
e2e/d4/support.ts:54:export async function setClock(context: BrowserContext, page: Page, instant: string, path = '/'): Promise<void> {
e2e/d4/support.ts:55:  await context.clock.setFixedTime(new Date(instant));
e2e/d9/meter-detail.spec.ts:37:    await setClock(context, page, closeOf('2026-11-17'), `/trades/${trade.tradeId}`);
e2e/d9/support.ts:172:  const { context, page } = await onboardedAt(profile, closeOf('2026-11-13'));
e2e/d9/support.ts:178:// In place of onboardedAt(closeOf('2026-11-13')) + buildOn of the four Trades: the copy launched at the instant the build used; the first page is not navigated (every test goes to '/' or a Trade itself).
e2e/d9/support.ts:181:  const context = await launchAt(profile, closeOf('2026-11-13'));
```

```
$ git grep -n -E "WEDNESDAY_NOON|TUESDAY_NOON|CLOSE =|COMPLETED =|PRICED_AT|20:20|20:31|20:40" -- tests/integration/d11
tests/integration/d11/acknowledge.test.ts:5:import { candle, CANDLES, closeWorlds, dumpAll, enableProvider, newWorld, observationsOf, REVIEW_DATE, seededWorld, TUESDAY_NOON } from './support.ts';
tests/integration/d11/acknowledge.test.ts:17:    const w = await newWorld(TUESDAY_NOON);
tests/integration/d11/acknowledge.test.ts:33:    const w = await newWorld(TUESDAY_NOON);
tests/integration/d11/acknowledge.test.ts:44:    const w = await seededWorld(TUESDAY_NOON, async (app) => {
tests/integration/d11/acknowledge.test.ts:60:    const before = await w.app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: TUESDAY_NOON });
tests/integration/d11/acknowledge.test.ts:69:    const after = await w.app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: TUESDAY_NOON });
tests/integration/d11/backup.test.ts:8:import { candle, CANARY, closeWorlds, device, dumpAll, enableProvider, launchWith, PROVIDER_ID, REVIEW_DATE, seriesOf, track, TUESDAY_NOON } from './support.ts';
tests/integration/d11/backup.test.ts:22:    const source = await device(undefined, TUESDAY_NOON, 'src');
tests/integration/d11/backup.test.ts:55:    const target = await device(new IDBFactory(), TUESDAY_NOON, 'tgt');
tests/integration/d11/closing-stamp.test.ts:6:import { closeWorlds, dumpAll, enableProvider, launchWith, newWorld, observationsOf, REVIEW_DATE, track, TUESDAY_NOON } from './support.ts';
tests/integration/d11/closing-stamp.test.ts:11:const CLOSE = '2026-10-12T20:00:00Z';
tests/integration/d11/closing-stamp.test.ts:19:    const w = await newWorld(TUESDAY_NOON);
tests/integration/d11/closing-stamp.test.ts:43:    const w = await newWorld(TUESDAY_NOON);
tests/integration/d11/closing-stamp.test.ts:55:    const w = await newWorld('2026-10-12T20:20:00Z');
tests/integration/d11/closing-stamp.test.ts:69:    const later = track(w.emulator, await launchWith(w.d, w.emulator, TUESDAY_NOON));
tests/integration/d11/configure.test.ts:5:import { closeWorlds, device, dumpAll, CANARY, candle, launchWith, newWorld, PROVIDER_ID, REVIEW_DATE, track, TUESDAY_NOON } from './support.ts';
tests/integration/d11/configure.test.ts:15:    const w = await newWorld(TUESDAY_NOON);
tests/integration/d11/configure.test.ts:25:    const w = await newWorld(TUESDAY_NOON);
tests/integration/d11/configure.test.ts:45:    const w = await newWorld(TUESDAY_NOON);
tests/integration/d11/configure.test.ts:55:    const w = await newWorld(TUESDAY_NOON);
tests/integration/d11/configure.test.ts:69:    const w = await newWorld(TUESDAY_NOON);
tests/integration/d11/configure.test.ts:83:    const w = await newWorld(TUESDAY_NOON);
tests/integration/d11/configure.test.ts:88:    const keyless = await device(await loadDump({ schemaVersion: 8, generatorVersion: 1, asOf: TUESDAY_NOON, databases }), TUESDAY_NOON, 'kb');
tests/integration/d11/configure.test.ts:102:    const w = await newWorld(TUESDAY_NOON);
tests/integration/d11/manual-sticky.test.ts:6:import { candle, CANDLES, closeWorlds, enableProvider, newWorld, observationsOf, REVIEW_DATE, seriesOf, type StoredMark, TUESDAY_NOON, type World } from './support.ts';
tests/integration/d11/manual-sticky.test.ts:22:    const w = await newWorld(TUESDAY_NOON);
tests/integration/d11/manual-sticky.test.ts:56:    const w = await newWorld(TUESDAY_NOON);
tests/integration/d11/open-recovery.test.ts:11:import { candle, CANDLES, closeWorlds, enableProvider, REVIEW_DATE, seededWorld, TUESDAY_NOON } from './support.ts';
tests/integration/d11/open-recovery.test.ts:36:    const w = await book(TUESDAY_NOON);
tests/integration/d11/open-recovery.test.ts:40:    const opened = await open(w.app, TUESDAY_NOON);
tests/integration/d11/open-recovery.test.ts:60:    const w = await book(TUESDAY_NOON);
tests/integration/d11/open-recovery.test.ts:65:    const opened = await open(w.app, TUESDAY_NOON);
tests/integration/d11/open-recovery.test.ts:74:    const w = await seededWorld(TUESDAY_NOON, async (app) => {
tests/integration/d11/open-recovery.test.ts:84:    const opened = await open(w.app, TUESDAY_NOON);
tests/integration/d11/open-recovery.test.ts:94:    const w = await book(TUESDAY_NOON);
tests/integration/d11/open-recovery.test.ts:99:    const opened = await open(w.app, TUESDAY_NOON);
tests/integration/d11/open-recovery.test.ts:114:    const again = await open(w.app, TUESDAY_NOON);
tests/integration/d11/provisional.test.ts:11:import { candle, closeWorlds, dumpAll, enableProvider, launchWith, observationsOf, seededWorld, track, TUESDAY_NOON, type World } from './support.ts';
tests/integration/d11/provisional.test.ts:18:const WEDNESDAY_NOON = '2026-10-14T16:00:00Z';
tests/integration/d11/provisional.test.ts:19:const CLOSE = '2026-10-13T20:00:00Z';
tests/integration/d11/provisional.test.ts:20:const COMPLETED = '2026-10-13T20:31:00Z';
tests/integration/d11/provisional.test.ts:21:const STOCK_PRICED_AT = '2026-10-13T15:40:00.000Z';
tests/integration/d11/provisional.test.ts:22:const CALL_PRICED_AT = '2026-10-13T15:41:00.000Z';
tests/integration/d11/provisional.test.ts:27:  seededWorld(TUESDAY_NOON, async (app) => {
tests/integration/d11/provisional.test.ts:40:function quote(w: World, stamps: { stock: string; call: string } = { stock: STOCK_PRICED_AT, call: CALL_PRICED_AT }): void {
tests/integration/d11/provisional.test.ts:97:    const pressed = await press(w.app, TUESDAY_NOON);
tests/integration/d11/provisional.test.ts:102:      expect.objectContaining({ instrumentKey: 'XYZ', price: '47', observedAt: STOCK_PRICED_AT }),
tests/integration/d11/provisional.test.ts:103:      expect.objectContaining({ instrumentKey: CALL, price: '2.5', observedAt: CALL_PRICED_AT }),
tests/integration/d11/provisional.test.ts:108:    expect(stock.current.provisional).toEqual({ pricesAt: STOCK_PRICED_AT, markValued: [], prices: [{ instrumentKey: 'XYZ', price: '47', observedAt: STOCK_PRICED_AT }] });
tests/integration/d11/provisional.test.ts:111:    expect(call.current.provisional?.pricesAt).toBe(STOCK_PRICED_AT);
tests/integration/d11/provisional.test.ts:151:    const reviewBefore = await reviewOf(w.app, TUESDAY_NOON);
tests/integration/d11/provisional.test.ts:157:    await press(w.app, TUESDAY_NOON);
tests/integration/d11/provisional.test.ts:163:    const reviewAfter = await reviewOf(w.app, TUESDAY_NOON);
tests/integration/d11/provisional.test.ts:181:    await press(w.app, TUESDAY_NOON);
tests/integration/d11/provisional.test.ts:193:    const w = await seededWorld(TUESDAY_NOON, () => Promise.resolve(undefined));
tests/integration/d11/provisional.test.ts:196:    const time = { now: TUESDAY_NOON };
tests/integration/d11/provisional.test.ts:197:    const app = track(w.emulator, await launchWith(w.d, w.emulator, TUESDAY_NOON, { clock: { now: () => time.now } }));
tests/integration/d11/provisional.test.ts:205:    await press(app, TUESDAY_NOON);
tests/integration/d11/provisional.test.ts:224:    await press(w.app, TUESDAY_NOON);
tests/integration/d11/provisional.test.ts:229:    const next = track(w.emulator, await launchWith(w.d, w.emulator, WEDNESDAY_NOON));
tests/integration/d11/provisional.test.ts:230:    const opened = await reviewOf(next, WEDNESDAY_NOON);
tests/integration/d11/provisional.test.ts:246:    await press(w.app, TUESDAY_NOON);
tests/integration/d11/provisional.test.ts:252:    const next = track(w.emulator, await launchWith(w.d, w.emulator, WEDNESDAY_NOON));
tests/integration/d11/provisional.test.ts:253:    const opened = await reviewOf(next, WEDNESDAY_NOON);
tests/integration/d11/query-count.test.ts:9:import { candle, closeWorlds, enableProvider, REVIEW_DATE, seededWorld, TUESDAY_NOON } from './support.ts';
tests/integration/d11/query-count.test.ts:14:  seededWorld(TUESDAY_NOON, async (app) => {
tests/integration/d11/query-count.test.ts:21:const openOf = (app: Application) => countRequests(() => app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: TUESDAY_NOON }), { transactions: true });
tests/integration/d11/query-count.test.ts:96:      const opened = await app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: TUESDAY_NOON });
tests/integration/d11/rebuild.test.ts:19:const WEDNESDAY_NOON = '2026-10-14T16:00:00Z';
tests/integration/d11/rebuild.test.ts:20:const CLOSE = { [MONDAY]: '2026-10-12T20:00:00Z', [TUESDAY]: '2026-10-13T20:00:00Z' } as const;
tests/integration/d11/rebuild.test.ts:26:  seededWorld(WEDNESDAY_NOON, async (app) => {
tests/integration/d11/rebuild.test.ts:65:  const review = await app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: WEDNESDAY_NOON });
tests/integration/d11/rebuild.test.ts:139:    const app = track(w.emulator, await launchWith(w.d, w.emulator, WEDNESDAY_NOON));
tests/integration/d11/recover.test.ts:8:import { candle, CANDLES, CANARY, closeWorlds, dumpAll, enableProvider, newWorld, observationsOf, REVIEW_DATE, seriesOf, TUESDAY_NOON, type World } from './support.ts';
tests/integration/d11/recover.test.ts:25:    const w = await newWorld(TUESDAY_NOON);
tests/integration/d11/recover.test.ts:53:    const w = await newWorld(TUESDAY_NOON);
tests/integration/d11/recover.test.ts:65:    const w = await newWorld(TUESDAY_NOON);
tests/integration/d11/recover.test.ts:86:    const w = await newWorld(TUESDAY_NOON);
tests/integration/d11/recover.test.ts:100:    const w = await newWorld(TUESDAY_NOON);
tests/integration/d11/recover.test.ts:117:    const w = await newWorld(TUESDAY_NOON);
tests/integration/d11/recover.test.ts:130:    const w = await newWorld(TUESDAY_NOON);
tests/integration/d11/recover.test.ts:146:    const w = await newWorld(TUESDAY_NOON);
tests/integration/d11/recover.test.ts:162:    const w = await newWorld(TUESDAY_NOON);
tests/integration/d11/replay-bars.test.ts:13:const WEDNESDAY_NOON = '2026-10-14T16:00:00Z';
tests/integration/d11/replay-bars.test.ts:19:  seededWorld(WEDNESDAY_NOON, async (app) => {
tests/integration/d11/series-bars.test.ts:6:import { candle, closeWorlds, enableProvider, REVIEW_DATE, seededWorld, seriesOf, TUESDAY_NOON, type World } from './support.ts';
tests/integration/d11/series-bars.test.ts:17:  seededWorld(TUESDAY_NOON, async (app) => {
tests/integration/d11/series-bars.test.ts:40:  const result = await w.app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: TUESDAY_NOON });
tests/integration/d11/support.ts:133:export const TUESDAY_NOON = '2026-10-13T16:00:00Z';
```

```
$ git grep -n -E "setLatestQuote|setOptionQuote|setCloses|startEmulator|__tjProviderBase" -- e2e/d11 | head -40
e2e/d11/key-refused.spec.ts:3:import { CONNECTED, epochOf, expect, forBothWidths, launchD11, openApp, openPriceData, openReview, setCloses, TUESDAY_1000, TUESDAY_1640 } from './support.ts';
e2e/d11/key-refused.spec.ts:15:  setCloses(emulator, 'ABC', { '2026-10-12': '29.00', '2026-10-13': '29.50' });
e2e/d11/key-refused.spec.ts:16:  setCloses(emulator, 'DEF', { '2026-10-12': '41.00', '2026-10-13': '41.50' });
e2e/d11/key-refused.spec.ts:57:  setCloses(emulator, 'ABC', { '2026-10-12': '29.00' });
e2e/d11/key-refused.spec.ts:58:  setCloses(emulator, 'DEF', { '2026-10-12': '41.00' });
e2e/d11/key-refused.spec.ts:59:  emulator.state.setLatestQuote('ABC', { last: '27.50', bid: '27.45', ask: '27.55', updated: epochOf('2026-10-13T13:40:00Z') });
e2e/d11/layout.spec.ts:4:import { CONNECTED, epochOf, expect, launchD11, openApp, openReview, setCloses, test, TUESDAY_1000, TUESDAY_1620 } from './support.ts';
e2e/d11/layout.spec.ts:11:  setCloses(emulator, 'ABC', { '2026-10-12': '29.00' });
e2e/d11/layout.spec.ts:12:  setCloses(emulator, 'DEF', { '2026-10-12': '41.00' });
e2e/d11/layout.spec.ts:93:    emulator.state.setLatestQuote('ABC', { last: '27.50', bid: '27.45', ask: '27.55', updated: epochOf('2026-10-13T13:40:00Z') });
e2e/d11/override.spec.ts:3:import { CONNECTED, expect, forBothWidths, launchD11, openApp, openReview, setCloses, TUESDAY_1640, WEDNESDAY_1000 } from './support.ts';
e2e/d11/override.spec.ts:7:  setCloses(emulator, 'ABC', { '2026-10-12': '29.00', '2026-10-13': '29.50' });
e2e/d11/override.spec.ts:8:  setCloses(emulator, 'DEF', { '2026-10-12': '41.00', '2026-10-13': '41.50' });
e2e/d11/override.spec.ts:30:  setCloses(emulator, 'ABC', { '2026-10-12': '29.00', '2026-10-13': '29.90' });
e2e/d11/provisional.spec.ts:4:import { ABC_DEF_D11, CONNECTED, epochOf, expect, forBothWidths, test, launchD11, openApp, openReview, setCloses, TUESDAY_1000, TUESDAY_1620, TUESDAY_1640 } from './support.ts';
e2e/d11/provisional.spec.ts:15:  emulator.state.setLatestQuote('ABC', { last: '27.50', bid: '27.45', ask: '27.55', updated: epochOf('2026-10-13T13:40:00Z') });
e2e/d11/provisional.spec.ts:18:  setCloses(emulator, 'ABC', { '2026-10-12': '29.00' });
e2e/d11/provisional.spec.ts:19:  setCloses(emulator, 'DEF', { '2026-10-12': '41.00' });
e2e/d11/provisional.spec.ts:222:  emulator.state.setLatestQuote('DEF', { last: '40.70', bid: '40.65', ask: '40.75', updated: epochOf('2026-10-13T13:58:00Z') });
e2e/d11/review-diagnostics.spec.ts:4:import { CONNECTED, expect, forBothWidths, launchD11, OPTION_CONNECTED, OPTION_SYMBOL, openApp, openReview, setCloses, TUESDAY_1640 } from './support.ts';
e2e/d11/review-diagnostics.spec.ts:11:  setCloses(emulator, 'ABC', { '2026-10-12': '29.00', '2026-10-13': '29.50' });
e2e/d11/review-diagnostics.spec.ts:12:  setCloses(emulator, 'DEF', { '2026-10-12': '41.00', '2026-10-13': '41.50' });
e2e/d11/review-diagnostics.spec.ts:107:  emulator.state.setOptionQuote(OPTION_SYMBOL, '2026-10-12', { bid: '2.00', ask: '2.20', last: '2.10', updated: Date.parse('2026-10-12T20:00:00Z') / 1000 });
e2e/d11/review-diagnostics.spec.ts:108:  emulator.state.setOptionQuote(OPTION_SYMBOL, '2026-10-13', { bid: '1.00', ask: '1.20', last: '1.10', updated: Date.parse('2026-10-13T19:00:00Z') / 1000 });
e2e/d11/review-fetched.spec.ts:3:import { CONNECTED, expect, forBothWidths, KEY, launchD11, openApp, openReview, setCloses, TUESDAY_1530, TUESDAY_1620, TUESDAY_1640 } from './support.ts';
e2e/d11/review-fetched.spec.ts:12:  for (const [symbol, closes] of Object.entries(CLOSES)) setCloses(emulator, symbol, closes);
e2e/d11/support.ts:9:import { startEmulator, type Emulator } from '../../tests/support/marketdata-emulator/server.ts';
e2e/d11/support.ts:29:    const emulator = await startEmulator({ token: KEY });
e2e/d11/support.ts:39:    (window as unknown as { __tjProviderBase?: string }).__tjProviderBase = base;
e2e/d11/support.ts:127:export function setCloses(emulator: Emulator, symbol: string, closes: Readonly<Record<string, string>>): void {
e2e/d11/support.ts:155:  setCloses(emulator, 'DEF', { '2026-10-12': '41.00', '2026-10-13': '41.50', '2026-10-14': '41.20', '2026-10-15': '41.80' });
```


```
$ git grep -n -l -E "review-card|openReview\(|NowBox|now-draw" -- e2e
e2e/d11/key-refused.spec.ts
e2e/d11/layout.spec.ts
e2e/d11/offline.spec.ts
e2e/d11/override.spec.ts
e2e/d11/provisional.spec.ts
e2e/d11/review-diagnostics.spec.ts
e2e/d11/review-fetched.spec.ts
e2e/d11/support.ts
e2e/d4/acknowledge.spec.ts
e2e/d4/breach-overrun.spec.ts
e2e/d4/card-helpers.spec.ts
e2e/d4/correct-mark.spec.ts
e2e/d4/expected-mark.spec.ts
e2e/d4/gaps.spec.ts
e2e/d4/hold.spec.ts
e2e/d4/kill.spec.ts
e2e/d4/no-save.spec.ts
e2e/d4/offline.spec.ts
e2e/d4/responsive-a11y.spec.ts
e2e/d4/review.spec.ts
e2e/d4/runtime-failure.spec.ts
e2e/d4/support.ts
e2e/d4/update.spec.ts
e2e/d5/detail-debt.spec.ts
e2e/d5/due-timing.spec.ts
e2e/d5/faults.spec.ts
e2e/d5/kill-offline.spec.ts
e2e/d5/no-save.spec.ts
e2e/d5/responsive.spec.ts
e2e/d5/review-debt.spec.ts
e2e/d5/update.spec.ts
e2e/d5r/durability.spec.ts
e2e/d5r/marks.spec.ts
e2e/d5r/responsive-a11y.spec.ts
e2e/d5r/review.spec.ts
e2e/d5r/sliders.spec.ts
e2e/d5r/support.ts
e2e/d6/close-review.spec.ts
e2e/d6/exit-action.spec.ts
e2e/d6/responsive-a11y.spec.ts
e2e/d7/marks-zero.spec.ts
e2e/d7/responsive-a11y.spec.ts
e2e/d7/review-expiration.spec.ts
e2e/d7/runtime-failure.spec.ts
e2e/d7p/layout.spec.ts
e2e/d7s/conditions.spec.ts
e2e/d7s/responsive-a11y.spec.ts
e2e/d7sp/review-dated-line.spec.ts
e2e/d8p/journal-final-session.spec.ts
e2e/d8p/states.spec.ts
e2e/d8p/support.ts
e2e/d8p/today-narrow.spec.ts
e2e/d8r/names.spec.ts
e2e/d8r/support.ts
e2e/d9/meter-a11y.spec.ts
e2e/d9/open-list.spec.ts
e2e/d9/review.spec.ts
e2e/d9/support.ts
e2e/d95/action-form.spec.ts
e2e/d95/action.spec.ts
e2e/d95/card.spec.ts
e2e/d95/close-review.spec.ts
e2e/d95/closed-card.spec.ts
e2e/d95/day-card.spec.ts
e2e/d95/exit-banner.spec.ts
e2e/d95/expiration.spec.ts
e2e/d95/last-decisions.spec.ts
e2e/d95/marks-keys.spec.ts
e2e/d95/marks-step.spec.ts
e2e/d95/offline.spec.ts
e2e/d95/open-list.spec.ts
e2e/d95/pressure-label.spec.ts
e2e/d95/refusal.spec.ts
e2e/d95/replay.spec.ts
e2e/d95/resize.spec.ts
e2e/d95/sale-form.spec.ts
e2e/d95/sale.spec.ts
e2e/d95/settle-later.spec.ts
e2e/d95/slip-questions.spec.ts
e2e/d95/support.ts
e2e/d95/upgrade.spec.ts
e2e/d9ar/responsive-a11y.spec.ts
e2e/d9ar/support.ts
e2e/d9r2/editor.spec.ts
e2e/d9r2/grid.spec.ts
e2e/d9r2/responsive-a11y.spec.ts
e2e/d9r2/support.ts
```

```
$ git grep -n -E "Session before" -- plan specs
(no output)
```

## 8. Re-run with plain grep -rnE, each hit with its case title (file:line | enclosing test/it [> test.step] | text)

```
$ grep -rnE "since (Mon|Tue|Wed|Thu|Fri|Sat|Sun) " --include='*.test.ts' --include='*.test.tsx' --include='*.spec.ts' e2e tests src
e2e/d8p/history.spec.ts:70 | test L17: should show sessions newest left with Tuesday as a gap and the Review link, the cards newest first and paged with the arrows, Wednesday owed reflection answered on its card, and the answer still shown after a reload > test.step L22: Price History (W9, P99): newest on the left, Tuesday "—" with the accessible name No Mark > test.step L48: the Review link opens the Review, and the Detail comes back on Price History > test.step L58: Journal (W10 to W12): cards newest first, three to a screen, paged with the arrows | await expect(card(page, /^\s*Today, Thu Oct 15/)).toContainText('+$30.00 since Wed Oct 14');
e2e/d8p/history.spec.ts:74 | test L17: should show sessions newest left with Tuesday as a gap and the Review link, the cards newest first and paged with the arrows, Wednesday owed reflection answered on its card, and the answer still shown after a reload > test.step L22: Price History (W9, P99): newest on the left, Tuesday "—" with the accessible name No Mark > test.step L48: the Review link opens the Review, and the Detail comes back on Price History > test.step L58: Journal (W10 to W12): cards newest first, three to a screen, paged with the arrows | await expect(card(page, WEDNESDAY)).toContainText('+$169.35 since Mon Oct 12');
e2e/d8p/cockpit.spec.ts:8 | (top level) | // Figures are section 5's table at Thursday (Trade P&L $218.05, "+$30.00 since Wed Oct 14", 1 contract of 2 open), and W5's distances from them:
e2e/d8p/cockpit.spec.ts:57 | test L37: should show the rail with W2, W3, W5 and W7, the tabs in W1 order moved by the arrow keys, each drawer holding its content once, and every condition with its status > test.step L42: the rail answers without opening a drawer (W2, W3, W5, W7) | await expect(detail.pnlLine(page)).toHaveText('+$30.00 since Wed Oct 14');
e2e/d9/estimates.spec.ts:109 | test L102: should say Unavailable with W49’s reason after R-CORV-D’s missing Mark, and keep the not-split sentence on Wed 11-11 | await expect(since(scope)).toHaveText("Since Mon Nov 9: Trade P&L +$261.00. Not split: no Mark Tue Nov 10. The put moved +$0.87 since Mon Nov 9.");
e2e/d9/gaps.spec.ts:14 | test L9: should show No Mark on Tue 11-10 with the two results kept and no figure carried, and Wed 11-11 measured from Mon 11-09 | // Wed 11-11, the session after the gap: its own figures, its changes since Mon 11-09 (the last session that had the Put's Mark), and a broken Trade P&L area (two pieces).
e2e/d9/gaps.spec.ts:18 | test L9: should show No Mark on Tue 11-10 with the two results kept and no figure carried, and Wed 11-11 measured from Mon 11-09 | await expect(readoutValue(scope, 'Trade P&L').locator('xpath=following-sibling::span')).toHaveText(' up $261.00 since Mon Nov 9');
e2e/d9/gaps.spec.ts:19 | test L9: should show No Mark on Tue 11-10 with the two results kept and no figure carried, and Wed 11-11 measured from Mon 11-09 | await expect(readoutValue(scope, 'Put Mark').locator('xpath=following-sibling::span')).toHaveText(' up $0.87 since Mon Nov 9');
e2e/d9ar/readout.spec.ts:15 | (top level) | // The change line is the "up $261.00 since Mon Nov 9" text; the Plan's own ratio beside the Reward to risk figure is not one.
e2e/d9ar/cards.spec.ts:131 | test L105: should step R-AXIO-D from the first session to the last with one card each, then page the cards and press an earlier card | await expect(scope.getByTestId('crossing')).toHaveText('Past the Stop since Mon Nov 9.');
e2e/d9ar/cards.spec.ts:151 | test L105: should step R-AXIO-D from the first session to the last with one card each, then page the cards and press an earlier card | await expect(scope.getByTestId('crossing')).toHaveText('Past the Stop since Mon Nov 9.');
e2e/d8r/rail.spec.ts:32 | test L20: should show each condition with its distance at Thu 18:00, then no dated line at Fri 12:00 and Thursday dated figures at Fri 18:00 > test.step L24: Thu 18:00 (W21): "Stop · $2.20 away" for the option condition and "Target · 2.10 away" for the Underlying one; the P&L card as today | await expect(detail.pnlLine(page)).toHaveText('+$30.00 since Wed Oct 14');
e2e/d95/replay-strip.spec.ts:17 | test L8: should show the chart, the words and the Replay button, stacked at 375 wide, and open the Replay from the button | await expect(strip.getByText('At the Target since Thu Nov 12', { exact: false })).toBeVisible();
src/ui/cockpit/journal-cards.props.test.tsx:83 | it L70: should show one card per session, newest first, with its Trade P&L, change, Marks and items | expect(wednesday.querySelector('.journal-card-change')?.textContent).toBe('−$120.00 since Tue Nov 10');
src/ui/cockpit/journal-cards.props.test.tsx:87 | it L70: should show one card per session, newest first, with its Trade P&L, change, Marks and items | expect(tuesday.querySelector('.journal-card-change')?.textContent).toBe('+$90.00 since Mon Nov 9');
src/ui/cockpit/rail/pnl.props.test.tsx:47 | it L47: should show O-C3\ | it('should show O-C3\'s Trade P&L $188.05 with "+$169.35 since Mon Oct 12" and "1 of 2 contracts open"', () => {
src/ui/cockpit/rail/pnl.props.test.tsx:50 | it L47: should show O-C3\ | expect(within(card).getByText('+$169.35 since Mon Oct 12')).toBeTruthy();
src/ui/cockpit/replay/plan-block.props.test.ts:129 | it L129: should say Past the Stop since Mon Nov 9 on each session of the run, and Stop first breached Mon Nov 9 once the Stop is no longer crossed | it('should say Past the Stop since Mon Nov 9 on each session of the run, and Stop first breached Mon Nov 9 once the Stop is no longer crossed', () => {
src/ui/cockpit/replay/plan-block.props.test.ts:139 | it L129: should say Past the Stop since Mon Nov 9 on each session of the run, and Stop first breached Mon Nov 9 once the Stop is no longer crossed | expect(crossingWordsOf(props)).toEqual(['Past the Stop since Mon Nov 9.', 'Past the Stop since Mon Nov 9.', 'Stop first breached Mon Nov 9.']);
src/ui/cockpit/replay/readout.props.test.ts:103 | it L100: should group How it is going, At stake from here, Marks and Position, each figure finished, with its change since the earlier session | ['How it is going', [['Trade P&L', 'Figure', '+$520.00 · 1.60R', 'up $190.00 since Tue Nov 10']]],
src/ui/cockpit/replay/readout.props.test.ts:109 | it L100: should group How it is going, At stake from here, Marks and Position, each figure finished, with its change since the earlier session | ['BREN Mark', 'Figure', '$101.80', 'up $1.60 since Tue Nov 10'],
src/ui/cockpit/replay/readout.props.test.ts:110 | it L100: should group How it is going, At stake from here, Marks and Position, each figure finished, with its change since the earlier session | ['Call Mark', 'Figure', '$3.20', 'down $0.40 since Tue Nov 10'],
src/ui/cockpit/replay/readout.props.test.ts:281 | it L281: should show down 150.00 since Fri Nov 13 under Trade P&L and under each Mark, and under no stake row, R-BREN-U Mon 11-16 | it('should show down 150.00 since Fri Nov 13 under Trade P&L and under each Mark, and under no stake row, R-BREN-U Mon 11-16', () => {
src/ui/cockpit/replay/readout.props.test.ts:290 | it L281: should show down 150.00 since Fri Nov 13 under Trade P&L and under each Mark, and under no stake row, R-BREN-U Mon 11-16 | expect(changeOf('How it is going', 'Trade P&L')).toBe('down $150.00 since Fri Nov 13');
src/ui/cockpit/replay/readout.props.test.ts:291 | it L281: should show down 150.00 since Fri Nov 13 under Trade P&L and under each Mark, and under no stake row, R-BREN-U Mon 11-16 | expect(changeOf('Marks', 'BREN Mark')).toBe('down $1.50 since Fri Nov 13');
src/ui/cockpit/replay/readout.props.test.ts:292 | it L281: should show down 150.00 since Fri Nov 13 under Trade P&L and under each Mark, and under no stake row, R-BREN-U Mon 11-16 | expect(changeOf('Marks', 'Call Mark')).toBe('down $150.00 since Fri Nov 13');
src/ui/cockpit/replay/readout.props.test.ts:416 | it L412: should put a dollar sign on every price: BREN Mark $104.00 in the readout and BREN Mark: $101.80 in the hover | expect(props.sessions[0]!.readout.find((g) => g.title === 'Marks')!.rows[0]!.change).toBe('down $1.50 since Fri Nov 13');
src/ui/cockpit/replay/since-line.test.tsx:21 | (top level) | // R-BREN-U on Mon Nov 16: the Trade P&L fell $150.00 since Fri Nov 13, the call's Mark by $0.75 a share.
src/ui/cockpit/replay/since-line.test.tsx:58 | it L50: should say the move is not split, why, and the Mark real change | expect(since().textContent).toBe("Since Mon Nov 9: Trade P&L +$174.00. Not split: no implied volatility Tue Nov 10. The put moved +$0.87 since Mon Nov 9.");
src/ui/cockpit/replay/since-line.test.tsx:71 | it L69: should say a Mark is missing, with W49 words, when the move is not split for a missing Mark | expect(since().textContent).toBe("Since Mon Nov 9: Trade P&L +$174.00. Not split: no Mark Tue Nov 10. The put moved +$0.87 since Mon Nov 9.");
src/ui/cockpit/replay/since-line.test.tsx:75 | it L73: should keep no implied volatility for the date when the earlier session has no implied volatility | expect(since().textContent).toBe("Since Mon Nov 9: Trade P&L +$174.00. Not split: no implied volatility Tue Nov 10. The put moved +$0.87 since Mon Nov 9.");
src/ui/cockpit/replay/readout.test.tsx:93 | it L88: should give each figure its change since the session it is measured from | { label: 'Trade P&L', value: { kind: 'Figure', text: '+$688.00' }, change: 'down $150.00 since Fri Nov 13' },
src/ui/cockpit/replay/readout.test.tsx:94 | it L88: should give each figure its change since the session it is measured from | { label: 'Realized', value: { kind: 'Figure', text: '+$478.00' }, change: 'up $60.00 since Fri Nov 13' },
src/ui/cockpit/replay/readout.test.tsx:101 | it L88: should give each figure its change since the session it is measured from | expect(text(row('Trade P&L'))).toContain('down $150.00 since Fri Nov 13');
src/ui/cockpit/replay/readout.test.tsx:102 | it L88: should give each figure its change since the session it is measured from | expect(text(row('Realized'))).toContain('up $60.00 since Fri Nov 13');
src/ui/cockpit/replay/readout.test.tsx:144 | it L142: should draw every figure of the past-a-line row, the rows and the change line as one unbreakable piece with its sign | render(<Readout groups={[past, { title: 'How it is going', rows: [{ label: 'Trade P&L', value: fig('−$2,088.00 · −1.36R'), change: 'down $261.00 since Mon Nov 9' }] }]} />);
src/ui/screens/ReviewCard.test.tsx:2050 | it L2049: should open from a Review card on the session of the first crossing when the Trade is past a line, and on the newest session otherwise | // Past the Stop now, first crossed on Thu Oct 8 and held there since Fri Oct 9: the Replay opens on Thu Oct 8, in the address too.
src/ui/screens/TradeDetail.test.tsx:167 | it L162: should read replayTrade with the Detail\ | expect(await within(rail).findByText('+$200.00 since Mon Oct 12')).toBeTruthy();
src/ui/screens/TradeDetail.test.tsx:201 | it L190: should read both again when replayTrade answers ChangedDuringAssembly | expect(await within(rail).findByText('+$200.00 since Mon Oct 12')).toBeTruthy();
src/ui/screens/TradeDetail.test.tsx:217 | it L208: should show the rest of the cockpit while the replay is pending | expect(within(rail).queryByText(/since Mon Oct 12/)).toBeNull();
src/ui/screens/TradeDetail.test.tsx:226 | it L208: should show the rest of the cockpit while the replay is pending | expect(await within(rail).findByText('+$200.00 since Mon Oct 12')).toBeTruthy();
src/ui/screens/TradeDetail.test.tsx:883 | it L878: should keep the tab chosen while the replay was loading, with focus where it was, when the replay arrives | await screen.findAllByText('+$200.00 since Mon Oct 12');
src/ui/screens/ReplayStrip.test.tsx:105 | it L103: should say how long the Trade has been past the Stop, or at the Target and when it was first reached | expect(screen.getByText('Past the Stop since Mon Nov 9 · 6 sessions. See how it got here.')).toBeTruthy();
src/ui/screens/ReplayStrip.test.tsx:109 | it L103: should say how long the Trade has been past the Stop, or at the Target and when it was first reached | expect(screen.getByText('At the Target since Thu Nov 12 · first reached Fri Nov 6. See the run.')).toBeTruthy();
src/ui/screens/ReplayStrip.test.tsx:114 | it L103: should say how long the Trade has been past the Stop, or at the Target and when it was first reached | expect(screen.getByText('At the Target since Thu Nov 12. See the run.')).toBeTruthy();
src/domain/trade-analysis/replay-crossings.test.ts:65 | it L65: should start a new run when it is crossed again, marked first seen after a session with no reading (R-CORV-D Wed 11-11: since Wed 11-11, after a gap; first still Fri 11-06) | it('should start a new run when it is crossed again, marked first seen after a session with no reading (R-CORV-D Wed 11-11: since Wed 11-11, after a gap; first still Fri 11-06)', () => {
src/domain/trade-analysis/replay-crossings.test.ts:70 | it L70: should carry a run through a session with no reading (R-AXIO-D with no Mark on Tue 11-10: Wed 11-11 still since Mon 11-09) | it('should carry a run through a session with no reading (R-AXIO-D with no Mark on Tue 11-10: Wed 11-11 still since Mon 11-09)', () => {
```

```
$ grep -rnE "Review('|’)s order" --include='*.test.ts' --include='*.test.tsx' --include='*.spec.ts' e2e tests src
e2e/d9/open-list.spec.ts:7 | (top level) | // B9.9 (plan section 7.2, W51, W52): the four Trades of I9.10 open at Fri 11-13 (R-BREN-U, R-CORV-D, R-DALE-D, R-AXIO-U) in one Workspace. The Open list shows the rows in the Review's order,
e2e/d9/open-list.spec.ts:8 | (top level) | // under "In the Review's order", and each row's meter is named as W51 words it; a Settlement Due row has the dashed track.
e2e/d9/open-list.spec.ts:22 | test L22: should list the Open Trades in the Review’s order under the line In the Review’s order, each row’s meter named per W51 | test('should list the Open Trades in the Review’s order under the line In the Review’s order, each row’s meter named per W51', async ({ profile, copySetup }) => {
e2e/d9/open-list.spec.ts:35 | test L22: should list the Open Trades in the Review’s order under the line In the Review’s order, each row’s meter named per W51 | await expect(page.getByText("In the Review's order", { exact: true })).toBeVisible();
e2e/d9/open-list.spec.ts:38 | test L22: should list the Open Trades in the Review’s order under the line In the Review’s order, each row’s meter named per W51 | // The rows are the Review's cards in the Review's order, each with exactly one meter shown, named as the card's meter is.
src/ui/screens/TradeList.test.tsx:891 | it L887: should show the rows in the order the read returns them, under In the Review order | expect(screen.getByText("In the Review's order")).toBeTruthy();
src/ui/screens/TradeList.test.tsx:930 | it L917: should show no meter on the Planned and Closed lists | expect(screen.queryByText("In the Review's order")).toBeNull();
src/coordinators/trade-views/open-order.test.ts:20 | (top level) | describe("browseTrades: the Open list follows the Review's order (T95.22, A301)", () => {
```

```
$ grep -rnE "Up from|Down from|Level with|Session before" --include='*.test.ts' --include='*.test.tsx' --include='*.spec.ts' e2e tests src
e2e/d9/meter-detail.spec.ts:8 | (top level) | const MON_1116 = 'P&L +$988.00, past the Target by $32.00. Realized +$478.00. Stop +$316.00, Target +$956.00. Down from +$1,138.00 on Fri Nov 13.';
e2e/d9/meter-detail.spec.ts:43 | test L33: should show the dashed track on a day with a missing Mark, named by the reason, with the lines and the session before kept | await expect(meter).toHaveAccessibleName(/Realized \+\$478\.00\. Stop \+\$316\.00, Target \+\$956\.00\. Session before \+\$988\.00 on Mon Nov 16\.$/);
e2e/d9/open-list.spec.ts:10 | (top level) | BREN: 'P&L +$1,138.00, past the Target by $182.00. Realized +$478.00. Stop +$316.00, Target +$956.00. Up from +$982.00 on Thu Nov 12.',
e2e/d9/open-list.spec.ts:11 | (top level) | CORV: 'P&L +$957.00, past the Target by $90.00. Stop −$318.00, Target +$867.00. Down from +$1,086.00 on Thu Nov 12.',
e2e/d9/open-list.spec.ts:12 | (top level) | DALE: 'P&L −$1,476.00, past the Stop by $213.00. Realized −$495.00. Stop −$1,263.00, Target −$273.00. Down from −$1,272.00 on Thu Nov 12.',
e2e/d9/open-list.spec.ts:13 | (top level) | AXIO: 'P&L +$620.00, 58% of the way to the Target. Stop −$740.00, Target +$1,060.00. Down from +$680.00 on Thu Nov 12.',
src/ui/cockpit/rail/conditions.props.test.ts:270 | it L264: should show the dashed track when today's Mark is missing | expect(meter.getAttribute('aria-label')).toMatch(/^[^]*Mark[^]*Stop −\$600.00, Target \+\$1,600.00. Session before \+\$850.00 on Mon Oct 12.$/);
src/ui/cockpit/rail/conditions.props.test.ts:305 | it L302: should take the session before's result from the replay | expect(within(up).getByRole('img').getAttribute('aria-label')).toBe('P&L +$990.00, 62% of the way to the Target. Realized +$400.00. Stop −$600.00, Target +$1,600.00. Up from +$850.00 on Mon Oct 12.');
src/ui/cockpit/rail/conditions.props.test.ts:308 | it L302: should take the session before's result from the replay | expect(within(down).getByRole('img').getAttribute('aria-label')).toContain('Down from +$1,200.00 on Mon Oct 12.');
src/ui/cockpit/meter/meter.test.tsx:137 | it L130: should show no visible words, and carry its name and its hover text | const name = 'P&L +$990.00, 62% of the way to the Target. Stop −$600.00, Target +$1,600.00. Up from +$850.00 on Thu Nov 12.';
src/ui/cockpit/meter/meter.test.tsx:146 | it L130: should show no visible words, and carry its name and its hover text | expect(screen.getByRole('img').getAttribute('aria-label')).toBe('No Mark for Fri Nov 13: the P&L cannot be placed. Stop −$600.00, Target +$1,600.00. Session before −$84.00 on Thu Nov 12.');
src/ui/screens/ReviewCardMeter.test.tsx:126 | it L120: should draw the open card meter in its Now box from the walk reading, named as its header meter is | await waitFor(() => expect(document.querySelector('.now-draw [role="img"]')?.getAttribute('aria-label')).toBe('P&L +$990.00, 62% of the way to the Target. Realized +$400.00. Stop −$600.00, Target +$1,600.00. Up from +$85
src/ui/screens/ReviewCardMeter.test.tsx:136 | it L131: should show the meter in the card header, named by its figures, and no slider | expect(meterIn(def).getAttribute('aria-label')).toBe('P&L +$990.00, 62% of the way to the Target. Realized +$400.00. Stop −$600.00, Target +$1,600.00. Up from +$850.00 on Fri Oct 9.');
src/ui/screens/TradeList.test.tsx:868 | it L861: should show each Open row meter under its P&L figure, with no new column | expect(meter.getAttribute('aria-label')).toBe('P&L +$990.00, 62% of the way to the Target. Realized +$400.00. Stop −$600.00, Target +$1,600.00. Up from +$850.00 on Fri Oct 9.');
src/ui/screens/TradeList.test.tsx:881 | it L874: should show each Open row meter under the figures line when the P&L column is hidden on a narrow screen | expect(meter.getAttribute('aria-label')).toBe('P&L +$990.00, 62% of the way to the Target. Realized +$400.00. Stop −$600.00, Target +$1,600.00. Up from +$850.00 on Fri Oct 9.');
```

```
$ grep -rnE "meter-previous|[.]previous[^A-Za-z0-9_]|previous: *\{ *tradingDate" --include='*.test.ts' --include='*.test.tsx' --include='*.spec.ts' e2e tests src
tests/integration/d9/meter.test.ts:63 | it L47: I9.10 should list the Open Trades in the Review walk order, each with the A260 meter reading and no rangePosition anywhere | expect(bren.previous).toMatchObject({ tradingDate: '2026-11-12', pnl: dollars(982n), direction: 'Up' });
tests/integration/d9/meter.test.ts:70 | it L47: I9.10 should list the Open Trades in the Review walk order, each with the A260 meter reading and no rangePosition anywhere | expect(corv.previous).toMatchObject({ tradingDate: '2026-11-12', pnl: dollars(1086n), direction: 'Down' });
tests/integration/d9/meter.test.ts:77 | it L47: I9.10 should list the Open Trades in the Review walk order, each with the A260 meter reading and no rangePosition anywhere | expect(dale.previous).toMatchObject({ tradingDate: '2026-11-12', pnl: dollars(-1272n), direction: 'Down' });
tests/integration/d9/meter.test.ts:84 | it L47: I9.10 should list the Open Trades in the Review walk order, each with the A260 meter reading and no rangePosition anywhere | expect(axio.previous).toMatchObject({ tradingDate: '2026-11-12', pnl: dollars(680n), direction: 'Down' });
src/ui/cockpit/rail/conditions.props.test.ts:266 | it L264: should show the dashed track when today's Mark is missing | const container = renderWith(os2(TUESDAY), reading({ now: missing, previous: { tradingDate: '2026-10-12', pnl: whole(850n) } }));
src/ui/cockpit/rail/conditions.props.test.ts:304 | it L302: should take the session before's result from the replay | const up = renderWith(os2(TUESDAY), reading({ previous: { tradingDate: '2026-10-12', pnl: whole(850n), direction: 'Up' } }));
src/ui/cockpit/rail/conditions.props.test.ts:307 | it L302: should take the session before's result from the replay | const down = renderWith(os2(TUESDAY), reading({ previous: { tradingDate: '2026-10-12', pnl: whole(1200n), direction: 'Down' } }));
src/ui/cockpit/meter/meter.test.tsx:170 | it L157: should draw the same parts at each of its three sizes | expect(card.parts).toEqual(['meter-track', 'meter-open', 'meter-banked', 'meter-past', 'meter-previous', 'meter-stop', 'meter-target', 'meter-even', 'meter-pointer']);
src/ui/screens/ReviewCardMeter.test.tsx:42 | (top level) | previous: { tradingDate: '2026-10-09', pnl: rational(850n), direction: 'Up' },
src/ui/screens/review-attention.test.ts:25 | it L11: should word an unavailable Mark sentence with the contracts year decided in the Workspace zone | const previous = (zone: string, tradingDate: string) => ({ now: { kind: 'Unavailable' }, previous: { tradingDate, zone } });
src/ui/screens/TradeList.test.tsx:844 | it L804: should return from openRowsOf the headers and rows the Open list renders | previous: { tradingDate: '2026-10-09', pnl: Rational.of(850n), direction: 'Up' },
src/ui/screens/NowBox.test.tsx:73 | (top level) | previous: { tradingDate: '2026-11-13', pnl: rational(-930n), direction: 'Down' },
src/coordinators/daily-review/meter.test.ts:34 | it L24: should give each walked Trade its meter reading at the Review Date, with the session before as the earlier result | expect(meter.previous).toMatchObject({ tradingDate: '2026-11-13', pnl: dollars(1138n), direction: 'Down' });
src/coordinators/daily-review/meter.test.ts:49 | it L37: should read one more date\ | expect(walk(result).map((t) => t.meter?.previous?.tradingDate)).toEqual([FRIDAY_DATE, FRIDAY_DATE, FRIDAY_DATE]);
src/coordinators/daily-review/meter.test.ts:64 | it L55: should value the session before from that date\ | expect(walk(result)[0]!.meter!.previous).toBeUndefined();
src/coordinators/daily-review/meter.test.ts:85 | it L70: should refresh the reading of every card that shares a saved Mark\ | expect(meterOf(trades, a).previous?.tradingDate).toBe(FRIDAY_DATE);
src/coordinators/trade-views/open-order.test.ts:183 | it L173: should carry each item band, reasons and meter reading | expect(item.meter).toMatchObject({ stop: { kind: 'Value', value: Rational.of(316n) }, now: { kind: 'Value', value: { pnl: Rational.of(988n), zone: 'PastTarget' } }, previous: { tradingDate: '2026-11-13', pnl: Rational.of
src/coordinators/trade-views/open-order.test.ts:225 | it L212: should read one more date of Marks for the page and none per Trade | expect(result.view.items.map((i) => (i as { meter?: { previous?: { tradingDate: string } } }).meter?.previous?.tradingDate)).toEqual(['2026-10-09', '2026-10-09', '2026-10-09']);
src/coordinators/trade-views/replay-trade.test.ts:454 | it L447: should carry the meter reading on an Open Trade's replay, with the session before's result taken from the replay, and none on a Closed Trade's | expect(meter?.previous?.tradingDate).toBe(before.date);
src/coordinators/trade-views/replay-trade.test.ts:455 | it L447: should carry the meter reading on an Open Trade's replay, with the session before's result taken from the replay, and none on a Closed Trade's | expect(meter?.previous?.pnl && frac(meter.previous.pnl)).toBe(before.tradePnl.kind === 'Value' && frac(before.tradePnl.value));
src/coordinators/trade-views/replay-trade.test.ts:457 | it L447: should carry the meter reading on an Open Trade's replay, with the session before's result taken from the replay, and none on a Closed Trade's | expect(meter?.previous?.direction).toBeDefined();
src/coordinators/trade-views/provisional.test.ts:216 | it L198: should give a Stop or Target crossed at a Provisional Price its crossed status, and record no Deviation | expect(item!.meter.previous).toEqual(containing({ tradingDate: MONDAY, pnl: Rational.of(199n), direction: 'Down' }));
src/coordinators/valuation/meter.test.ts:54 | it L52: should give the session before's result with its date (+$1,138.00 on 11-13) | expect(reading.previous?.tradingDate).toBe('2026-11-13');
src/coordinators/valuation/meter.test.ts:55 | it L52: should give the session before's result with its date (+$1,138.00 on 11-13) | expect(frac(reading.previous!.pnl)).toBe(dollars(1138n));
src/coordinators/valuation/meter.test.ts:60 | it L58: should give the session before's zone with its previous reading | expect(meterReadingOf(evaluateAt(R_BREN_U, '2026-11-16'), before(R_BREN_U, '2026-11-13')).previous?.zone).toBe('PastTarget');
src/coordinators/valuation/meter.test.ts:65 | it L58: should give the session before's zone with its previous reading | expect(meterReadingOf(evaluateAt(R_BREN_U, '2026-11-16'), earlier).previous?.zone).toBe(standing.value.zone);
src/coordinators/valuation/meter.test.ts:72 | it L68: should give no earlier result when the session before has no figure | expect(reading.previous).toBeUndefined();
src/coordinators/valuation/meter.test.ts:80 | it L75: should keep the lines and the earlier result when todays Mark is missing, with the reason | expect(reading.previous?.tradingDate).toBe('2026-11-09');
src/coordinators/valuation/meter.test.ts:104 | it L102: should say whether the result is Up, Down or Level from the session before, and none without a Mark | expect(meterReadingOf(today, before(R_BREN_U, '2026-11-13')).previous?.direction).toBe('Down');
src/coordinators/valuation/meter.test.ts:105 | it L102: should say whether the result is Up, Down or Level from the session before, and none without a Mark | expect(meterReadingOf(evaluateAt(R_BREN_U, '2026-11-13'), before(R_BREN_U, '2026-11-12')).previous?.direction).toBe('Up');
src/coordinators/valuation/meter.test.ts:106 | it L102: should say whether the result is Up, Down or Level from the session before, and none without a Mark | expect(meterReadingOf(today, { tradingDate: '2026-11-13', evaluation: today }).previous?.direction).toBe('Level');
src/coordinators/valuation/meter.test.ts:107 | it L102: should say whether the result is Up, Down or Level from the session before, and none without a Mark | expect(meterReadingOf(evaluateAt(R_CORV_D, '2026-11-10'), before(R_CORV_D, '2026-11-09')).previous?.direction).toBeUndefined();
```

```
$ grep -rnE "[.]meter[^A-Za-z0-9_]|meter\)[.]toBeUndefined|toHaveProperty\('meter'\)" --include='*.test.ts' --include='*.test.tsx' --include='*.spec.ts' e2e tests src
e2e/d9/meter-detail.spec.ts:23 | test L11: should show the meter at the top of the Conditions card, named by its figures, with no visible words | const order = await card.evaluate((el) => [...el.children].map((child) => (child.matches('.meter') ? 'meter' : child.tagName.toLowerCase())));
e2e/d9/meter-a11y.spec.ts:53 | (top level) | return shown('.meter').top >= shown('.trade-line').bottom - 1;
e2e/d5r/responsive-a11y.spec.ts:28 | test L8: should keep drafts and the open panel through 390 px and back, put the meter on its own row at narrow width, report no WCAG 2.1 AA violations, say band, status and Unsaved in text, and complete a card by keyboard with visible focus | expect(wide.meter.x).toBeGreaterThanOrEqual(wide.button.x + wide.button.width - 1);
e2e/d5r/responsive-a11y.spec.ts:29 | test L8: should keep drafts and the open panel through 390 px and back, put the meter on its own row at narrow width, report no WCAG 2.1 AA violations, say band, status and Unsaved in text, and complete a card by keyboard with visible focus | expect(wide.meter.y).toBeLessThan(wide.button.y + wide.button.height);
e2e/d5r/responsive-a11y.spec.ts:64 | test L8: should keep drafts and the open panel through 390 px and back, put the meter on its own row at narrow width, report no WCAG 2.1 AA violations, say band, status and Unsaved in text, and complete a card by keyboard with visible focus | expect(narrow.meter.y).toBeGreaterThanOrEqual(narrow.button.y + narrow.button.height - 1);
e2e/d5r/responsive-a11y.spec.ts:65 | test L8: should keep drafts and the open panel through 390 px and back, put the meter on its own row at narrow width, report no WCAG 2.1 AA violations, say band, status and Unsaved in text, and complete a card by keyboard with visible focus | expect(narrow.meter.width).toBeGreaterThanOrEqual(narrow.head.width - 2);
e2e/d5r/responsive-a11y.spec.ts:72 | test L8: should keep drafts and the open panel through 390 px and back, put the meter on its own row at narrow width, report no WCAG 2.1 AA violations, say band, status and Unsaved in text, and complete a card by keyboard with visible focus | expect(back.meter.x).toBeGreaterThanOrEqual(back.button.x + back.button.width - 1);
e2e/d95/card.spec.ts:82 | test L55: should draw the Now box with its labels, arrows and captions whole inside the viewport at 1280, 375 and 320 wide | for (const piece of ['.now-label[data-line="stop"]', '.now-label[data-line="target"]', '[data-caption="stop"]', '[data-caption="target"]', '.now-draw .meter']) {
tests/integration/d9/meter.test.ts:54 | it L47: I9.10 should list the Open Trades in the Review walk order, each with the A260 meter reading and no rangePosition anywhere | for (const item of items) expect(item.meter).toEqual(walk.find((t) => t.tradeId === item.tradeId)!.meter);
tests/integration/d9/meter.test.ts:56 | it L47: I9.10 should list the Open Trades in the Review walk order, each with the A260 meter reading and no rangePosition anywhere | const meterOf = (tradeId: string) => items.find((i) => i.tradeId === tradeId)!.meter;
tests/integration/d5r/query-count.test.ts:179 | it L157: should issue D5 counts for a Review open, with the gap Trades adding no request | expect(walked.some((t) => t.meter?.now.kind === 'Value')).toBe(true);
tests/integration/d5r/save-marks.test.ts:69 | it L11: should save XYZ Monday and Friday from T-A then DEF unavailable from T-C, with each result equal to the stored records and a fresh open, and the state after a restart | expect(c.meter!.now).toEqual({ kind: 'Unavailable', reason: 'AcknowledgedUnavailable', instrument: { kind: 'Stock', symbol: 'DEF' }, date: MONDAY });
tests/integration/d5r/range-and-baseline.test.ts:17 | it L11: should give each Trade the meter result and Reward : risk of section 4 table and T-A a baseline of 1R $250.00 and planned 12/5, after a restart | const meterNow = (id: string) => walked.find((t) => t.tradeId === id)!.meter!.now;
tests/integration/d5r/shared-mark.test.ts:17 | it L8: should carry T-A and T-F revised items both using XYZ 52.00 from a save on T-F card, with no Mark-missing blocker for XYZ, a fresh open in agreement, and one observation record | expect(walked(trades.a).meter!.now).toMatchObject({ kind: 'Value', value: { pnl: Rational.of(180n) } });
tests/integration/d5r/shared-mark.test.ts:18 | it L8: should carry T-A and T-F revised items both using XYZ 52.00 from a save on T-F card, with no Mark-missing blocker for XYZ, a fresh open in agreement, and one observation record | expect(walked(trades.f).meter!.now).toMatchObject({ kind: 'Value', value: { pnl: Rational.of(99n) } });
src/ui/cockpit/meter/meter.test.tsx:118 | it L116: should draw a dashed, empty track with no pointer when there is no Mark, keeping the faint mark | expect(container.querySelector('.meter')?.getAttribute('data-state')).toBe('empty');
src/ui/cockpit/meter/meter.test.tsx:127 | it L116: should draw a dashed, empty track with no pointer when there is no Mark, keeping the faint mark | expect(meter().container.querySelector('.meter')?.getAttribute('data-state')).toBe('filled');
src/ui/cockpit/meter/meter.test.tsx:162 | it L157: should draw the same parts at each of its three sizes | const root = container.querySelector('.meter');
src/ui/screens/NowBox.test.tsx:90 | (top level) | const Box = ({ trade: card }: { trade: DailyTradeReview }) => <NowBox trade={card} meter={(card.replay as { meter?: MeterReading } | undefined)?.meter} />;
src/coordinators/daily-review/settlement.test.ts:367 | it L356: should give the dated last close the meter reading at that close | expect(datedLastClose?.meter?.now).toEqual(expect.objectContaining({ kind: 'Value', value: expect.objectContaining({ pnl: pnl.value }) as unknown }));
src/coordinators/daily-review/save-marks.test.ts:83 | it L73: should return, in the same result, the revised completion and progress, T-A card evaluated with XYZ 52.00 (Reward : risk now 8/9), and T-F revised walked item, which shares XYZ, without the caller calling open or getTrade | expect(review.trades.find((t) => t.tradeId === f)!.meter!.now).toMatchObject({ kind: 'Value', value: { pnl: Rational.of(99n) } });
src/coordinators/daily-review/save-marks.test.ts:128 | it L119: should carry the acknowledged reason in the pressure and the meter result of T-C after DEF is saved unavailable, in its card and its walked item, where a Missing Mark stays Unavailable with the MarkMissing reason | expect(review.trades.find((t) => t.tradeId === c)!.meter!.now).toMatchObject(acknowledged);
src/coordinators/daily-review/daily-review.test.ts:856 | it L849: should return each walked Trade result as a share of the way to its Target at the Review Date: T-A $180.00 and 9/29, T-E $99.00 and 11/111, T-F $99.00 and 33/83 | const nowOf = (tradeId: string) => trades.find((t) => t.tradeId === tradeId)!.meter!.now;
src/coordinators/daily-review/daily-review.test.ts:870 | it L862: should return T-B past its Stop by $50.00 with its StopBreached reason, and T-C unread with the missing Instrument and date | expect(tb.meter!.now).toMatchObject({ kind: 'Value', value: { zone: 'PastStop', pastBy: { dollars: Rational.of(50n) } } });
src/coordinators/daily-review/daily-review.test.ts:871 | it L862: should return T-B past its Stop by $50.00 with its StopBreached reason, and T-C unread with the missing Instrument and date | expect(trades.find((t) => t.tradeId === c)!.meter!.now).toEqual({ kind: 'Unavailable', reason: 'MarkMissing', instrument: stock('DEF'), date: '2026-10-12' });
src/coordinators/daily-review/daily-review.test.ts:884 | it L875: should return the result past the Target by $100.00 when the Mark is past the Target | expect(item!.meter!.now).toMatchObject({ kind: 'Value', value: { zone: 'PastTarget', pastBy: { dollars: Rational.of(100n) } } });
src/coordinators/daily-review/daily-review.test.ts:1138 | it L1130: should return pressure and the meter result as Values with todays figures for XYZ, ABC and JKL | expect(of(a).meter!.now).toMatchObject({ kind: 'Value', value: { pnl: Rational.of(180n), zone: 'Between' } });
src/coordinators/daily-review/daily-review.test.ts:1140 | it L1130: should return pressure and the meter result as Values with todays figures for XYZ, ABC and JKL | expect(of(b).meter!.now).toMatchObject({ kind: 'Value', value: { pnl: Rational.of(-251n), zone: 'PastStop' } });
src/coordinators/daily-review/daily-review.test.ts:1142 | it L1130: should return pressure and the meter result as Values with todays figures for XYZ, ABC and JKL | expect(of(e).meter!.now).toMatchObject({ kind: 'Value', value: { pnl: Rational.of(99n), zone: 'Between' } });
src/coordinators/daily-review/daily-review.test.ts:1153 | it L1145: should return DEFs pressure and meter result as the same Unavailable MarkMissing DEF Mon Oct 12 its evaluation returns | expect(item.meter!.now).toEqual(missing);
src/coordinators/daily-review/daily-review.test.ts:1165 | it L1156: should return an acknowledged DEF Mark as Unavailable AcknowledgedUnavailable in the pressure and the meter result, no longer merged with a missing Mark in the pressure | expect(item.meter!.now).toEqual(acknowledged);
src/coordinators/daily-review/daily-review.test.ts:1178 | it L1168: should return pressure NotApplicable NonPositiveAtEntry Losing with the meter result still a Value, for a Trade whose risk at entry is not positive | expect(item!.meter!.now).toMatchObject({ kind: 'Value', value: { pnl: Rational.of(-101n), zone: 'PastStop' } });
src/coordinators/daily-review/daily-review.test.ts:1192 | it L1181: should return a Trade whose facts cannot be replayed with its pressure as Unavailable FactsIncoherent carrying its findings and no meter reading | expect(item!.meter).toBeUndefined();
src/coordinators/trade-views/open-order.test.ts:157 | it L143: should list a Trade whose facts cannot be replayed first, with the blockers | expect(items[0]).not.toHaveProperty('meter');
src/coordinators/trade-views/open-order.test.ts:183 | it L173: should carry each item band, reasons and meter reading | expect(item.meter).toMatchObject({ stop: { kind: 'Value', value: Rational.of(316n) }, now: { kind: 'Value', value: { pnl: Rational.of(988n), zone: 'PastTarget' } }, previous: { tradingDate: '2026-11-13', pnl: Rational.of
src/coordinators/trade-views/open-order.test.ts:186 | it L173: should carry each item band, reasons and meter reading | expect(item.meter).toEqual(review.families.find((f) => f.family === 'Trades')!.trades.find((t) => t.tradeId === tradeId)!.meter);
src/coordinators/trade-views/open-order.test.ts:208 | it L189: should leave the Planned and Closed lists in their orders | expect(item).not.toHaveProperty('meter');
src/coordinators/trade-views/open-order.test.ts:225 | it L212: should read one more date of Marks for the page and none per Trade | expect(result.view.items.map((i) => (i as { meter?: { previous?: { tradingDate: string } } }).meter?.previous?.tradingDate)).toEqual(['2026-10-09', '2026-10-09', '2026-10-09']);
src/coordinators/daily-review/meter.test.ts:29 | it L24: should give each walked Trade its meter reading at the Review Date, with the session before as the earlier result | const meter = walk(opened).find((t) => t.tradeId === tradeId)!.meter!;
src/coordinators/daily-review/meter.test.ts:49 | it L37: should read one more date\ | expect(walk(result).map((t) => t.meter?.previous?.tradingDate)).toEqual([FRIDAY_DATE, FRIDAY_DATE, FRIDAY_DATE]);
src/coordinators/daily-review/meter.test.ts:64 | it L55: should value the session before from that date\ | expect(walk(result)[0]!.meter!.previous).toBeUndefined();
src/coordinators/daily-review/meter.test.ts:75 | it L70: should refresh the reading of every card that shares a saved Mark\ | const meterOf = (trades: ReturnType<typeof walk>, tradeId: string) => trades.find((t) => t.tradeId === tradeId)!.meter!;
src/coordinators/daily-review/meter.test.ts:89 | it L70: should refresh the reading of every card that shares a saved Mark\ | expect(trades.map((t) => t.meter)).toEqual(walk(reopened).map((t) => t.meter));
src/coordinators/daily-review/meter.test.ts:106 | it L97: should give a partly sold Trade the pressure share of its open Lots, apart from the meter share that counts the realized P&L | expect(item.meter!.now).toMatchObject({ kind: 'Value', value: { zone: 'Between' } });
src/coordinators/daily-review/meter.test.ts:107 | it L97: should give a partly sold Trade the pressure share of its open Lots, apart from the meter share that counts the realized P&L | const now = item.meter!.now;
src/coordinators/valuation/option-attention.test.ts:85 | (top level) | return { basis: walked.basis, cardBasis: card.trade.attention.basis, meter: walked.meter };
src/coordinators/trade-views/provisional.test.ts:215 | it L198: should give a Stop or Target crossed at a Provisional Price its crossed status, and record no Deviation | expect(item!.meter.now).toEqual({ kind: 'Value', value: containing({ pnl: Rational.of(-301n) }) });
src/coordinators/trade-views/provisional.test.ts:216 | it L198: should give a Stop or Target crossed at a Provisional Price its crossed status, and record no Deviation | expect(item!.meter.previous).toEqual(containing({ tradingDate: MONDAY, pnl: Rational.of(199n), direction: 'Down' }));
src/coordinators/trade-views/provisional.test.ts:261 | it L241: should give Trade Detail the same provisional valuation | expect(detail.current.provisional?.meter).toEqual(containing({ now: { kind: 'Value', value: containing({ pnl: Rational.of(-301n), zone: 'PastStop' }) }, previous: containing({ tradingDate: MONDAY, pnl: Rational.of(199n) 
src/coordinators/trade-views/replay-trade.test.ts:461 | it L447: should carry the meter reading on an Open Trade's replay, with the session before's result taken from the replay, and none on a Closed Trade's | expect(closed.meter).toBeUndefined();
```

```
$ grep -rnE "Settlement Due:" --include='*.test.ts' --include='*.test.tsx' --include='*.spec.ts' e2e tests src
e2e/d8p/states.spec.ts:58 | test L28: should show a Settlement Due Detail with Today selected and Settlement Due in the P&L card, then the expired put Closed via expiration with its Result rows | await expect(detail.pnlFigure(page)).toHaveText('Settlement Due: MNO Nov 20 $45 Put');
e2e/d7/settlement-due.spec.ts:48 | test L11: should show the Settlement Due panel on Friday and on Monday with the Trade Open and no current dollar figures on Monday, then record the expiration to Closed via expiration of 2 contracts, Fully held to expiration | await expect(detail.currentMarkedPnl(again)).toHaveText(`Settlement Due: ${PUT}`);
e2e/d7/settlement-due.spec.ts:51 | test L11: should show the Settlement Due panel on Friday and on Monday with the Trade Open and no current dollar figures on Monday, then record the expiration to Closed via expiration of 2 contracts, Fully held to expiration | await expect(detail.latestCloseValue(again, 'MNO')).toHaveText(`Settlement Due: ${PUT}`);
e2e/d7/responsive-a11y.spec.ts:72 | test L29: should keep a half-filled option Plan through 390 px and back, switching layout at 960 px, report no WCAG 2.1 AA violations on the option Plan, Execution and expiration forms, both payoff views in every state, option Detail with and without Settlement Due, and the Review settlement panel, and show Settlement Due and Not applicable as text with a table beside every chart | // Open Long Call Detail without Settlement Due: both payoff views have chart and table; the Current one offsets the realized amount.
e2e/d8r/responsive-a11y.spec.ts:122 | test L107: should fit Today, Plan and Risk and Position on an Open, a Settlement Due and a Closed Trade at 1280, 375 and 320 px, with no sideways scroll and no WCAG 2.1 AA violations, the greyed Closed Today included > test.step L112: Open: O-C3 at Thu 18:00 > test.step L122: Settlement Due: O-S2X at Mon 11-23 | await test.step('Settlement Due: O-S2X at Mon 11-23', async () => {
tests/integration/d9/lifetime.test.ts:60 | it L54: I9.5 should report R-DALE-U as Settlement Due with exposure outstanding before its Expiration is recorded | // The Detail reports the Settlement Due: the put's Expiration Fri 11-20 is past and unrecorded, still Open.
src/ui/calculation-words.test.ts:162 | it L159: should word SettlementDue at the label, figure and sentence lengths as decision 81 gives | expect(words(reason, 'figure')).toBe('Settlement Due: XYZ Nov 20 $55 Call');
src/ui/cockpit/rail/pnl.props.test.tsx:165 | it L159: should name the contract on the expiration day itself, with no Mark missing text on the card | expect(due.querySelector('.pnl-figure')?.textContent).toBe('Settlement Due: XYZ Nov 20 $55 Call');
src/ui/cockpit/rail/pnl.props.test.tsx:174 | it L170: should name the contract on a Settlement Due Detail, and show "Not available" on an incoherent one | expect(due.querySelector('.pnl-figure')?.textContent).toBe('Settlement Due: XYZ Nov 20 $55 Call');
src/ui/cockpit/drawers/payoff.test.tsx:79 | it L65: should state the value at expiration at the latest Mark through valueAtCloseText, as \ | expect(termIn("Value at expiration at MNO's latest Mark")).toBe('Settlement Due: MNO Nov 20 $45 Put');
src/ui/cockpit/drawers/plan-risk.test.tsx:118 | it L111: should word Risk to stop and Reward to target as Settlement Due on the expiration day, with no Mark missing text | expect(figures).toEqual(Array(4).fill('Settlement Due: XYZ Nov 20 $55 Call'));
src/ui/cockpit/drawers/plan-risk.test.tsx:267 | it L257: should show the expired note and no dated figures on a Settlement Due Trade whose current Mark is missing | expect(rowsOf(within(conditions).getByRole('table')).flatMap((cells) => cells.slice(1, 3))).toEqual(Array(4).fill('Settlement Due: XYZ Nov 20 $55 Call'));
src/ui/cockpit/drawers/plan-risk.test.tsx:280 | it L272: should show the Settlement Due reason in every Conditions cell on the expiration evening, as the note and the rail do | expect(rowsOf(within(conditions).getByRole('table')).flatMap((cells) => cells.slice(1, 3))).toEqual(Array(4).fill('Settlement Due: XYZ Nov 20 $55 Call'));
src/ui/screens/trade-detail/Payoff.test.tsx:115 | it L103: should word the value at expiration at the latest close by the module when the Underlying Mark is missing or the contract is past its settlement | expect(termIn("Value at expiration at MNO's latest Mark")).toBe('Settlement Due: MNO Nov 20 $45 Put');
src/app/bench-generator.test.ts:505 | it L458: should count the dataset from the stored records and expect the as-of Review: the walk the Open Trades, the owed group the other Trades with an Outstanding Debt, and the Settlement Due contracts | // Settlement Due: Open option Trades whose contract expires on the as-of date.
```

```
$ grep -rnE "at expiration, " --include='*.test.ts' --include='*.test.tsx' --include='*.spec.ts' e2e tests src
e2e/d8p/cockpit.spec.ts:10 | (top level) | // call from 3.20 to its 5.00 at expiration, +$180.00 (0.90R); the worst case is the call expiring worthless, 98.70 - 200.65 = -101.95 against 218.05.
tests/integration/d7/rejections.test.ts:48 | it L39: should reject an option Plan carrying each assessPlan issue with its typed code and leave the dump unchanged | // A Stop at 58.00 has a value of 3.00 at expiration, not below the 2.00 entry.
src/domain/trade-analysis/plan-option.test.ts:200 | it L200: should reject O-C with its Stop at XYZ 57.50 (value 2.50 at expiration, above the 2.00 entry) and O-P with its Stop at ABC 48.00 (value 2.00, above the 1.50 entry) as NoPositiveRisk naming the breakevens 57.00 and 48.50 | it('should reject O-C with its Stop at XYZ 57.50 (value 2.50 at expiration, above the 2.00 entry) and O-P with its Stop at ABC 48.00 (value 2.00, above the 1.50 entry) as NoPositiveRisk naming the breakevens 57.00 and 48
```

```
$ grep -rnE "pnlLine|pnlFigure|pnlCard|currentMarkedPnl\(" e2e --include='*.spec.ts'
e2e/d8p/cockpit.spec.ts:55 | test L37: should show the rail with W2, W3, W5 and W7, the tabs in W1 order moved by the arrow keys, each drawer holding its content once, and every condition with its status > test.step L42: the rail answers without opening a drawer (W2, W3, W5, W7) | await expect(detail.pnlCard(page)).toBeVisible();
e2e/d8p/cockpit.spec.ts:56 | test L37: should show the rail with W2, W3, W5 and W7, the tabs in W1 order moved by the arrow keys, each drawer holding its content once, and every condition with its status > test.step L42: the rail answers without opening a drawer (W2, W3, W5, W7) | await expect(detail.pnlFigure(page)).toHaveText('$218.05');
e2e/d8p/cockpit.spec.ts:57 | test L37: should show the rail with W2, W3, W5 and W7, the tabs in W1 order moved by the arrow keys, each drawer holding its content once, and every condition with its status > test.step L42: the rail answers without opening a drawer (W2, W3, W5, W7) | await expect(detail.pnlLine(page)).toHaveText('+$30.00 since Wed Oct 14');
e2e/d8p/cockpit.spec.ts:58 | test L37: should show the rail with W2, W3, W5 and W7, the tabs in W1 order moved by the arrow keys, each drawer holding its content once, and every condition with its status > test.step L42: the rail answers without opening a drawer (W2, W3, W5, W7) | await expect(detail.pnlCard(page)).toContainText('1 of 2 contracts open');
e2e/d8p/states.spec.ts:58 | test L28: should show a Settlement Due Detail with Today selected and Settlement Due in the P&L card, then the expired put Closed via expiration with its Result rows | await expect(detail.pnlFigure(page)).toHaveText('Settlement Due: MNO Nov 20 $45 Put');
e2e/d8p/states.spec.ts:59 | test L28: should show a Settlement Due Detail with Today selected and Settlement Due in the P&L card, then the expired put Closed via expiration with its Result rows | await expect(detail.pnlLine(page)).toHaveText('Trade P&L once the expiration is recorded');
e2e/d8p/states.spec.ts:87 | test L28: should show a Settlement Due Detail with Today selected and Settlement Due in the P&L card, then the expired put Closed via expiration with its Result rows | await expect(detail.pnlFigure(page)).toHaveText('$248.70');
e2e/d8p/states.spec.ts:88 | test L28: should show a Settlement Due Detail with Today selected and Settlement Due in the P&L card, then the expired put Closed via expiration with its Result rows | await expect(detail.pnlLine(page)).toHaveText('+0.69R realized, final');
e2e/d8p/states.spec.ts:129 | test L101: should show a Trade Closed by sale, a stock Trade and a Trade with two open lots each with its drawers and P&L card > test.step L123: Closed by sale: Today selected, the realized P&L and its R, the Result rows, nothing to record | await expect(detail.pnlFigure(page)).toHaveText('$398.00');
e2e/d8p/states.spec.ts:130 | test L101: should show a Trade Closed by sale, a stock Trade and a Trade with two open lots each with its drawers and P&L card > test.step L123: Closed by sale: Today selected, the realized P&L and its R, the Result rows, nothing to record | await expect(detail.pnlLine(page)).toHaveText('+1.99R realized, final');
e2e/d8p/states.spec.ts:151 | test L101: should show a Trade Closed by sale, a stock Trade and a Trade with two open lots each with its drawers and P&L card > test.step L123: Closed by sale: Today selected, the realized P&L and its R, the Result rows, nothing to record > test.step L144: a stock Trade: Today selected, all six drawers, no strike or expiration line, "100 of 100 shares open" | await expect(detail.pnlFigure(page)).toHaveText('$199.00');
e2e/d8p/states.spec.ts:152 | test L101: should show a Trade Closed by sale, a stock Trade and a Trade with two open lots each with its drawers and P&L card > test.step L123: Closed by sale: Today selected, the realized P&L and its R, the Result rows, nothing to record > test.step L144: a stock Trade: Today selected, all six drawers, no strike or expiration line, "100 of 100 shares open" | await expect(detail.pnlCard(page)).toContainText('100 of 100 shares open');
e2e/d8p/states.spec.ts:174 | test L101: should show a Trade Closed by sale, a stock Trade and a Trade with two open lots each with its drawers and P&L card > test.step L123: Closed by sale: Today selected, the realized P&L and its R, the Result rows, nothing to record > test.step L144: a stock Trade: Today selected, all six drawers, no strike or expiration line, "100 of 100 shares open" > test.step L164: a Trade with two open lots: the Position drawer lists both, and the P&L card counts the shares | await expect(detail.pnlFigure(page)).toHaveText('$180.00');
e2e/d8p/states.spec.ts:175 | test L101: should show a Trade Closed by sale, a stock Trade and a Trade with two open lots each with its drawers and P&L card > test.step L123: Closed by sale: Today selected, the realized P&L and its R, the Result rows, nothing to record > test.step L144: a stock Trade: Today selected, all six drawers, no strike or expiration line, "100 of 100 shares open" > test.step L164: a Trade with two open lots: the Position drawer lists both, and the P&L card counts the shares | await expect(detail.pnlCard(page)).toContainText('100 of 100 shares open');
e2e/d8p/states.spec.ts:198 | test L180: should show an incoherent Detail with the Facts cannot be replayed region, only Position, Plan and Risk and Journal, and Not available in the P&L card | await expect(detail.pnlFigure(page)).toHaveText('Not available');
e2e/d8p/states.spec.ts:199 | test L180: should show an incoherent Detail with the Facts cannot be replayed region, only Position, Plan and Risk and Journal, and Not available in the P&L card | await expect(detail.pnlLine(page)).toHaveText('Trade P&L');
e2e/d8p/states.spec.ts:200 | test L180: should show an incoherent Detail with the Facts cannot be replayed region, only Position, Plan and Risk and Journal, and Not available in the P&L card | await expect(detail.pnlCard(page)).not.toContainText('shares open');
e2e/d8p/responsive-a11y.spec.ts:83 | test L62: should fit every drawer at 1280, 375 and 320 px with no sideways scroll, no wrapped condition row, no WCAG 2.1 AA violations, and the replacements for the retired Summary-card checks > test.step L72: the rail at ${width} px | const figure = await detail.pnlFigure(page).evaluate((element) => {
e2e/d7/settlement-due.spec.ts:48 | test L11: should show the Settlement Due panel on Friday and on Monday with the Trade Open and no current dollar figures on Monday, then record the expiration to Closed via expiration of 2 contracts, Fully held to expiration | await expect(detail.currentMarkedPnl(again)).toHaveText(`Settlement Due: ${PUT}`);
e2e/d6/exit.spec.ts:67 | test L10: should keep T-A Open at 70 shares with one Lot Match and $55.90 realized after the first exit, close it at $248.00 and 0.99R after the second, and store the Sell Executions and the Close Reason fact with no Lot-Match record | await expect(detail.pnlFigure(again)).toContainText('$248.00');
e2e/d6/exit.spec.ts:68 | test L10: should keep T-A Open at 70 shares with one Lot Match and $55.90 realized after the first exit, close it at $248.00 and 0.99R after the second, and store the Sell Executions and the Close Reason fact with no Lot-Match record | await expect(detail.pnlLine(again)).toContainText('0.99R');
e2e/d6/responsive-a11y.spec.ts:173 | test L28: should keep a half-filled full exit through 390 px and back, switching layout at 960 px, report no WCAG 2.1 AA violations on the exit form, the Closed list in each state, Closed Detail, Open Detail with Lot Matches and the owed-reflection cards, say signed P&L and Closed via in text, and record a full exit by keyboard alone | await expect(detail.pnlFigure(page)).toHaveText(LOSS);
e2e/d8r/rail.spec.ts:14 | (top level) | await expect(detail.pnlCard(page).getByText(GONE)).toHaveCount(0);
e2e/d8r/rail.spec.ts:31 | test L20: should show each condition with its distance at Thu 18:00, then no dated line at Fri 12:00 and Thursday dated figures at Fri 18:00 > test.step L24: Thu 18:00 (W21): "Stop · $2.20 away" for the option condition and "Target · 2.10 away" for the Underlying one; the P&L card as today | await expect(detail.pnlFigure(page)).toHaveText('$218.05');
e2e/d8r/rail.spec.ts:32 | test L20: should show each condition with its distance at Thu 18:00, then no dated line at Fri 12:00 and Thursday dated figures at Fri 18:00 > test.step L24: Thu 18:00 (W21): "Stop · $2.20 away" for the option condition and "Target · 2.10 away" for the Underlying one; the P&L card as today | await expect(detail.pnlLine(page)).toHaveText('+$30.00 since Wed Oct 14');
e2e/d8r/rail.spec.ts:41 | test L20: should show each condition with its distance at Thu 18:00, then no dated line at Fri 12:00 and Thursday dated figures at Fri 18:00 > test.step L24: Thu 18:00 (W21): "Stop · $2.20 away" for the option condition and "Target · 2.10 away" for the Underlying one; the P&L card as today > test.step L37: Fri 12:00: no Friday Mark is due yet, so the rail has no dated line | await expect(detail.pnlLine(page)).not.toContainText(/ at the .* Marks?$/);
e2e/d8r/rail.spec.ts:48 | test L20: should show each condition with its distance at Thu 18:00, then no dated line at Fri 12:00 and Thursday dated figures at Fri 18:00 > test.step L24: Thu 18:00 (W21): "Stop · $2.20 away" for the option condition and "Target · 2.10 away" for the Underlying one; the P&L card as today > test.step L37: Fri 12:00: no Friday Mark is due yet, so the rail has no dated line > test.step L46: Fri 18:00, Friday closed with no Mark (W21, W22): Thursday\ | await expect(detail.pnlFigure(page)).not.toHaveText('$218.05');
e2e/d8r/rail.spec.ts:49 | test L20: should show each condition with its distance at Thu 18:00, then no dated line at Fri 12:00 and Thursday dated figures at Fri 18:00 > test.step L24: Thu 18:00 (W21): "Stop · $2.20 away" for the option condition and "Target · 2.10 away" for the Underlying one; the P&L card as today > test.step L37: Fri 12:00: no Friday Mark is due yet, so the rail has no dated line > test.step L46: Fri 18:00, Friday closed with no Mark (W21, W22): Thursday\ | await expect(detail.pnlCard(page).getByText('+$218.05 at the Thu Oct 15 Marks', { exact: true })).toBeVisible();
e2e/d8r/rail.spec.ts:50 | test L20: should show each condition with its distance at Thu 18:00, then no dated line at Fri 12:00 and Thursday dated figures at Fri 18:00 > test.step L24: Thu 18:00 (W21): "Stop · $2.20 away" for the option condition and "Target · 2.10 away" for the Underlying one; the P&L card as today > test.step L37: Fri 12:00: no Friday Mark is due yet, so the rail has no dated line > test.step L46: Fri 18:00, Friday closed with no Mark (W21, W22): Thursday\ | await expect(detail.pnlCard(page).getByText('Mark missing: XYZ Dec 18 $55 Call, Fri Oct 16', { exact: true })).toBeVisible();
e2e/d7p/layout.spec.ts:100 | test L87: should show Mark missing and Awaiting the close in full in an Open Detail at 320 and 375 px | await expect(detail.currentMarkedPnl(page)).toContainText(AWAITING_TUESDAY, LAUNCH);
e2e/d7p/layout.spec.ts:110 | test L87: should show Mark missing and Awaiting the close in full in an Open Detail at 320 and 375 px | await expect(detail.pnlCard(page)).toBeVisible(LAUNCH);
e2e/d4/breach-overrun.spec.ts:42 | test L11: should show Stop Breached with Risk to stop $0.00 and Stop Overrun $50.00 and no Deviation, then Awaiting the Tue Oct 13 close with no dated or At entry card on Today for the 40 shares | await expect(detail.currentMarkedPnl(page)).toHaveText('Awaiting the Tue Oct 13 close');
e2e/d4/expected-mark.spec.ts:32 | test L12: should show Missing with the stale Friday Mark as context and no current dollar figure at Tuesday noon, then Available for Oct 12 and not stale after Monday is entered | await expect(detail.currentMarkedPnl(page)).toHaveText('Mark missing: XYZ, Mon Oct 12');
e2e/d4/expected-mark.spec.ts:48 | test L12: should show Missing with the stale Friday Mark as context and no current dollar figure at Tuesday noon, then Available for Oct 12 and not stale after Monday is entered | await expect(detail.currentMarkedPnl(page)).toContainText('$199.00');
e2e/d4/correct-mark.spec.ts:29 | test L6: should show Corrected with the reason and +$130.00 on the Detail, with two revisions stored | await expect(detail.currentMarkedPnl(page)).toContainText('$130.00');
```

```
$ grep -rnE "marksTable|marksCell|marksHeadings" e2e --include='*.spec.ts'
e2e/d8p/states.spec.ts:48 | test L28: should show a Settlement Due Detail with Today selected and Settlement Due in the P&L card, then the expired put Closed via expiration with its Result rows | await expect(detail.marksHeadings(page)).toHaveText(['Today, Mon Nov 23', 'Yesterday, Fri Nov 20', 'Change']);
e2e/d8p/states.spec.ts:49 | test L28: should show a Settlement Due Detail with Today selected and Settlement Due in the P&L card, then the expired put Closed via expiration with its Result rows | await expect(detail.marksTable(page).locator('tbody th')).toHaveText(['MNO Mark', 'Put Mark']);
e2e/d8p/states.spec.ts:50 | test L28: should show a Settlement Due Detail with Today selected and Settlement Due in the P&L card, then the expired put Closed via expiration with its Result rows | await expect(detail.marksCell(page, 'Put Mark', 'Today')).toHaveText('Expired');
e2e/d8p/states.spec.ts:51 | test L28: should show a Settlement Due Detail with Today selected and Settlement Due in the P&L card, then the expired put Closed via expiration with its Result rows | await expect(detail.marksCell(page, 'Put Mark', 'Today')).toHaveAccessibleName('Expired Fri Nov 20');
e2e/d8p/states.spec.ts:52 | test L28: should show a Settlement Due Detail with Today selected and Settlement Due in the P&L card, then the expired put Closed via expiration with its Result rows | await expect(detail.marksCell(page, 'Put Mark', 'Change')).toHaveText('—');
e2e/d8p/states.spec.ts:80 | test L28: should show a Settlement Due Detail with Today selected and Settlement Due in the P&L card, then the expired put Closed via expiration with its Result rows | await expect(detail.marksHeadings(page).nth(1)).toHaveText('Expired Fri Nov 20');
e2e/d8p/states.spec.ts:81 | test L28: should show a Settlement Due Detail with Today selected and Settlement Due in the P&L card, then the expired put Closed via expiration with its Result rows | await expect(detail.marksCell(page, 'Put Mark', 'Today')).toHaveText('');
e2e/d8p/states.spec.ts:82 | test L28: should show a Settlement Due Detail with Today selected and Settlement Due in the P&L card, then the expired put Closed via expiration with its Result rows | await expect(detail.marksCell(page, 'MNO Mark', 'Today')).toHaveText('');
e2e/d8p/states.spec.ts:83 | test L28: should show a Settlement Due Detail with Today selected and Settlement Due in the P&L card, then the expired put Closed via expiration with its Result rows | await expect(detail.marksCell(page, 'Put Mark', 'Change')).toHaveText('—');
e2e/d8p/states.spec.ts:84 | test L28: should show a Settlement Due Detail with Today selected and Settlement Due in the P&L card, then the expired put Closed via expiration with its Result rows | await expect(detail.marksCell(page, 'Put Mark', 'Yesterday')).toHaveText('Expired');
e2e/d8p/states.spec.ts:85 | test L28: should show a Settlement Due Detail with Today selected and Settlement Due in the P&L card, then the expired put Closed via expiration with its Result rows | await expect(detail.marksCell(page, 'Put Mark', 'Yesterday')).toHaveAccessibleName('Expired Fri Nov 20');
e2e/d8p/states.spec.ts:155 | test L101: should show a Trade Closed by sale, a stock Trade and a Trade with two open lots each with its drawers and P&L card > test.step L123: Closed by sale: Today selected, the realized P&L and its R, the Result rows, nothing to record > test.step L144: a stock Trade: Today selected, all six drawers, no strike or expiration line, "100 of 100 shares open" | await expect(detail.marksTable(page)).toBeVisible();
e2e/d8p/states.spec.ts:156 | test L101: should show a Trade Closed by sale, a stock Trade and a Trade with two open lots each with its drawers and P&L card > test.step L123: Closed by sale: Today selected, the realized P&L and its R, the Result rows, nothing to record > test.step L144: a stock Trade: Today selected, all six drawers, no strike or expiration line, "100 of 100 shares open" | await expect(detail.marksCell(page, 'ABC Mark', 'Change')).toHaveText('—');
e2e/d8r/today.spec.ts:14 | test L8: should show the Marks table dated by the session at Thu 18:00, Fri 12:00 and Sat 10:00, with a note under it only when one applies > test.step L12: Thu 18:00: Today is Thursday, Yesterday Wednesday, each Instrument with its Marks and its change | await expect(detail.marksHeadings(page)).toHaveText(['Today, Thu Oct 15', 'Yesterday, Wed Oct 14', 'Change']);
e2e/d8r/today.spec.ts:15 | test L8: should show the Marks table dated by the session at Thu 18:00, Fri 12:00 and Sat 10:00, with a note under it only when one applies > test.step L12: Thu 18:00: Today is Thursday, Yesterday Wednesday, each Instrument with its Marks and its change | await expect(detail.marksTable(page).locator('tbody th')).toHaveText(['XYZ Mark', 'Call Mark']);
e2e/d8r/today.spec.ts:16 | test L8: should show the Marks table dated by the session at Thu 18:00, Fri 12:00 and Sat 10:00, with a note under it only when one applies > test.step L12: Thu 18:00: Today is Thursday, Yesterday Wednesday, each Instrument with its Marks and its change | await expect(detail.marksTable(page).locator('tbody tr').nth(0).locator('td')).toHaveText(['57.90', '57.40', '+0.50']);
e2e/d8r/today.spec.ts:17 | test L8: should show the Marks table dated by the session at Thu 18:00, Fri 12:00 and Sat 10:00, with a note under it only when one applies > test.step L12: Thu 18:00: Today is Thursday, Yesterday Wednesday, each Instrument with its Marks and its change | await expect(detail.marksTable(page).locator('tbody tr').nth(1).locator('td')).toHaveText(['$3.20', '$2.90', '+$0.30']);
e2e/d8r/today.spec.ts:29 | test L8: should show the Marks table dated by the session at Thu 18:00, Fri 12:00 and Sat 10:00, with a note under it only when one applies > test.step L12: Thu 18:00: Today is Thursday, Yesterday Wednesday, each Instrument with its Marks and its change > test.step L27: Fri 12:00: Friday has not closed, so every Today cell and Change read a dash and Thursday is Yesterday | await expect(detail.marksHeadings(page)).toHaveText(['Today, Fri Oct 16', 'Yesterday, Thu Oct 15', 'Change']);
e2e/d8r/today.spec.ts:30 | test L8: should show the Marks table dated by the session at Thu 18:00, Fri 12:00 and Sat 10:00, with a note under it only when one applies > test.step L12: Thu 18:00: Today is Thursday, Yesterday Wednesday, each Instrument with its Marks and its change > test.step L27: Fri 12:00: Friday has not closed, so every Today cell and Change read a dash and Thursday is Yesterday | await expect(detail.marksTable(page).locator('tbody tr').nth(0).locator('td')).toHaveText(['—', '57.90', '—']);
e2e/d8r/today.spec.ts:31 | test L8: should show the Marks table dated by the session at Thu 18:00, Fri 12:00 and Sat 10:00, with a note under it only when one applies > test.step L12: Thu 18:00: Today is Thursday, Yesterday Wednesday, each Instrument with its Marks and its change > test.step L27: Fri 12:00: Friday has not closed, so every Today cell and Change read a dash and Thursday is Yesterday | await expect(detail.marksTable(page).locator('tbody tr').nth(1).locator('td')).toHaveText(['—', '$3.20', '—']);
e2e/d8r/today.spec.ts:38 | test L8: should show the Marks table dated by the session at Thu 18:00, Fri 12:00 and Sat 10:00, with a note under it only when one applies > test.step L12: Thu 18:00: Today is Thursday, Yesterday Wednesday, each Instrument with its Marks and its change > test.step L27: Fri 12:00: Friday has not closed, so every Today cell and Change read a dash and Thursday is Yesterday > test.step L36: Sat 10:00: the next session heads Today, Friday is Yesterday, and Friday had no Marks so its column is dashes, never Thursday | await expect(detail.marksHeadings(page)).toHaveText(['Next session, Mon Oct 19', 'Yesterday, Fri Oct 16', 'Change']);
e2e/d8r/today.spec.ts:39 | test L8: should show the Marks table dated by the session at Thu 18:00, Fri 12:00 and Sat 10:00, with a note under it only when one applies > test.step L12: Thu 18:00: Today is Thursday, Yesterday Wednesday, each Instrument with its Marks and its change > test.step L27: Fri 12:00: Friday has not closed, so every Today cell and Change read a dash and Thursday is Yesterday > test.step L36: Sat 10:00: the next session heads Today, Friday is Yesterday, and Friday had no Marks so its column is dashes, never Thursday | await expect(detail.marksTable(page).locator('tbody tr').nth(0).locator('td')).toHaveText(['—', '—', '—']);
e2e/d8r/today.spec.ts:40 | test L8: should show the Marks table dated by the session at Thu 18:00, Fri 12:00 and Sat 10:00, with a note under it only when one applies > test.step L12: Thu 18:00: Today is Thursday, Yesterday Wednesday, each Instrument with its Marks and its change > test.step L27: Fri 12:00: Friday has not closed, so every Today cell and Change read a dash and Thursday is Yesterday > test.step L36: Sat 10:00: the next session heads Today, Friday is Yesterday, and Friday had no Marks so its column is dashes, never Thursday | await expect(detail.marksTable(page).locator('tbody tr').nth(1).locator('td')).toHaveText(['—', '—', '—']);
e2e/d8r/today.spec.ts:41 | test L8: should show the Marks table dated by the session at Thu 18:00, Fri 12:00 and Sat 10:00, with a note under it only when one applies > test.step L12: Thu 18:00: Today is Thursday, Yesterday Wednesday, each Instrument with its Marks and its change > test.step L27: Fri 12:00: Friday has not closed, so every Today cell and Change read a dash and Thursday is Yesterday > test.step L36: Sat 10:00: the next session heads Today, Friday is Yesterday, and Friday had no Marks so its column is dashes, never Thursday | await expect(detail.marksTable(page)).not.toContainText('57.90');
e2e/d8r/today.spec.ts:42 | test L8: should show the Marks table dated by the session at Thu 18:00, Fri 12:00 and Sat 10:00, with a note under it only when one applies > test.step L12: Thu 18:00: Today is Thursday, Yesterday Wednesday, each Instrument with its Marks and its change > test.step L27: Fri 12:00: Friday has not closed, so every Today cell and Change read a dash and Thursday is Yesterday > test.step L36: Sat 10:00: the next session heads Today, Friday is Yesterday, and Friday had no Marks so its column is dashes, never Thursday | await expect(detail.marksTable(page)).not.toContainText('3.20');
e2e/d8r/today.spec.ts:52 | test L48: should show dashes in both columns beside the No Marks yet note on Mon 10-12 12:00, before the first Marks | await expect(detail.marksHeadings(page)).toHaveText(['Today, Mon Oct 12', 'Yesterday, Fri Oct 9', 'Change']);
e2e/d8r/today.spec.ts:54 | test L48: should show dashes in both columns beside the No Marks yet note on Mon 10-12 12:00, before the first Marks | await expect(detail.marksTable(page).locator('tbody tr').nth(0).locator('td')).toHaveText(['—', '—', '—']);
e2e/d8r/today.spec.ts:55 | test L48: should show dashes in both columns beside the No Marks yet note on Mon 10-12 12:00, before the first Marks | await expect(detail.marksTable(page).locator('tbody tr').nth(1).locator('td')).toHaveText(['—', '—', '—']);
e2e/d8r/states.spec.ts:47 | test L35: should show K1 Closed by sale with "Exit Fri Nov 13", its final exit price, an empty Today column and the "Closed" stamp | await expect(detail.marksHeadings(page)).toHaveText(['Today, Mon Nov 23', 'Exit Fri Nov 13', 'Change']);
e2e/d8r/states.spec.ts:48 | test L35: should show K1 Closed by sale with "Exit Fri Nov 13", its final exit price, an empty Today column and the "Closed" stamp | await expect(detail.marksTable(page).locator('tbody th')).toHaveText(['NVDA Mark', 'Call Mark']);
e2e/d8r/states.spec.ts:49 | test L35: should show K1 Closed by sale with "Exit Fri Nov 13", its final exit price, an empty Today column and the "Closed" stamp | await expect(detail.marksCell(page, 'Call Mark', 'Yesterday')).toHaveText('$12.40');
e2e/d8r/states.spec.ts:50 | test L35: should show K1 Closed by sale with "Exit Fri Nov 13", its final exit price, an empty Today column and the "Closed" stamp | await expect(detail.marksCell(page, 'Call Mark', 'Today')).toHaveText('');
e2e/d8r/states.spec.ts:51 | test L35: should show K1 Closed by sale with "Exit Fri Nov 13", its final exit price, an empty Today column and the "Closed" stamp | await expect(detail.marksCell(page, 'NVDA Mark', 'Today')).toHaveText('');
e2e/d8r/states.spec.ts:52 | test L35: should show K1 Closed by sale with "Exit Fri Nov 13", its final exit price, an empty Today column and the "Closed" stamp | await expect(detail.marksCell(page, 'Call Mark', 'Change')).toHaveText('—');
e2e/d8r/states.spec.ts:53 | test L35: should show K1 Closed by sale with "Exit Fri Nov 13", its final exit price, an empty Today column and the "Closed" stamp | await expect(detail.marksCell(page, 'NVDA Mark', 'Change')).toHaveText('—');
e2e/d8r/states.spec.ts:55 | test L35: should show K1 Closed by sale with "Exit Fri Nov 13", its final exit price, an empty Today column and the "Closed" stamp | await expect(detail.marksCell(page, 'NVDA Mark', 'Yesterday')).toHaveText('—');
e2e/d8r/states.spec.ts:67 | test L60: should show a Planned Trade with Plan and Risk, Journal and Payoff only, opening on Plan and Risk, with no Today | await expect(detail.marksTable(page)).toHaveCount(0);
e2e/d8r/states.spec.ts:88 | test L71: should show an incoherent Detail with Position, Plan and Risk and Journal only, opening on Position, and no Today | await expect(detail.marksTable(page)).toHaveCount(0);
e2e/d8r/responsive-a11y.spec.ts:61 | (top level) | const table = detail.marksTable(page);
e2e/d4/expected-mark.spec.ts:38 | test L12: should show Missing with the stale Friday Mark as context and no current dollar figure at Tuesday noon, then Available for Oct 12 and not stale after Monday is entered | for (const column of ['Today', 'Yesterday', 'Change'] as const) await expect(detail.marksCell(page, 'XYZ Mark', column)).toHaveText('—');
e2e/d4/expected-mark.spec.ts:46 | test L12: should show Missing with the stale Friday Mark as context and no current dollar figure at Tuesday noon, then Available for Oct 12 and not stale after Monday is entered | await expect(detail.marksHeadings(page)).toHaveText(['Today, Tue Oct 13', 'Yesterday, Mon Oct 12', 'Change']);
e2e/d4/expected-mark.spec.ts:47 | test L12: should show Missing with the stale Friday Mark as context and no current dollar figure at Tuesday noon, then Available for Oct 12 and not stale after Monday is entered | await expect(detail.marksCell(page, 'XYZ Mark', 'Yesterday')).toHaveText('$52.00');
e2e/d4/expected-mark.spec.ts:54 | test L12: should show Missing with the stale Friday Mark as context and no current dollar figure at Tuesday noon, then Available for Oct 12 and not stale after Monday is entered | await expect(detail.marksCell(page, 'XYZ Mark', 'Yesterday')).toHaveText('$52.00');
e2e/d4/breach-overrun.spec.ts:21 | test L11: should show Stop Breached with Risk to stop $0.00 and Stop Overrun $50.00 and no Deviation, then Awaiting the Tue Oct 13 close with no dated or At entry card on Today for the 40 shares | await expect(detail.marksCell(page, 'XYZ Mark', 'Today')).toHaveText('$47.00');
e2e/d4/breach-overrun.spec.ts:52 | test L11: should show Stop Breached with Risk to stop $0.00 and Stop Overrun $50.00 and no Deviation, then Awaiting the Tue Oct 13 close with no dated or At entry card on Today for the 40 shares | await expect(detail.marksCell(page, 'XYZ Mark', 'Yesterday')).toHaveText('$47.00');
e2e/d4/runtime-failure.spec.ts:62 | test L7: should keep the Review, Open list, and Detail readable with no Mark entry or Save, and leave the stores unchanged | await expect(detail.marksCell(page, 'ABC Mark', 'Today')).toHaveText('—');
e2e/d4/responsive-a11y.spec.ts:193 | test L138: should report no WCAG 2.1 AA violations on the Review, the Action form, the Open list, and Detail in every evaluation state, with each state distinguishable by its words | await expect(detail.marksCell(page, 'ABC Mark', 'Today')).toHaveText('$27.50');
```

```
$ grep -rnE "T19:|T20:|T21:|15:59|16:0[0-9]|16:1[0-9]" e2e/d11 tests/integration/d11 e2e/d4/support.ts e2e/d9/support.ts
e2e/d11/review-diagnostics.spec.ts:106 | forBothWidths L104: should say some Marks are not published yet for an option quote stamped before the close, and leave that cell to type | // Mon Oct 12 is stamped after its close (16:00 EDT = 20:00Z); Tue Oct 13 only at 15:00 EDT, before its close.
e2e/d11/review-diagnostics.spec.ts:107 | forBothWidths L104: should say some Marks are not published yet for an option quote stamped before the close, and leave that cell to type | emulator.state.setOptionQuote(OPTION_SYMBOL, '2026-10-12', { bid: '2.00', ask: '2.20', last: '2.10', updated: Date.parse('2026-10-12T20:00:00Z') / 1000 });
e2e/d11/review-diagnostics.spec.ts:108 | forBothWidths L104: should say some Marks are not published yet for an option quote stamped before the close, and leave that cell to type | emulator.state.setOptionQuote(OPTION_SYMBOL, '2026-10-13', { bid: '1.00', ask: '1.20', last: '1.10', updated: Date.parse('2026-10-13T19:00:00Z') / 1000 });
e2e/d11/support.ts:18 |  | export const TUESDAY_1530 = '2026-10-13T19:30:00Z';
e2e/d11/support.ts:19 |  | export const TUESDAY_1620 = '2026-10-13T20:20:00Z';
e2e/d11/support.ts:20 |  | export const TUESDAY_1640 = '2026-10-13T20:40:00Z';
tests/integration/d11/replay-bars.test.ts:13 | (top level) | const WEDNESDAY_NOON = '2026-10-14T16:00:00Z';
tests/integration/d11/closing-stamp.test.ts:11 | (top level) | const CLOSE = '2026-10-12T20:00:00Z';
tests/integration/d11/closing-stamp.test.ts:21 | it L18: should not save a quote stamped before the close, and save the same key stamped at the close | w.emulator.state.setOptionQuote(CALL, REVIEW_DATE, quote('2026-10-12T19:59:59Z'));
tests/integration/d11/closing-stamp.test.ts:38 | it L18: should not save a quote stamped before the close, and save the same key stamped at the close | expect(stamped.resolutions).toMatchObject([{ instrumentKey: CALL, resolution: { kind: 'Available', mark: { price: '2.13', source: { provider: 'marketdata-app' }, observedAt: '2026-10-12T20:00:00.000Z' } } }]);
tests/integration/d11/closing-stamp.test.ts:45 | it L42: should save a quote stamped after the close | w.emulator.state.setOptionQuote(CALL, REVIEW_DATE, quote('2026-10-12T20:00:01Z'));
tests/integration/d11/closing-stamp.test.ts:50 | it L42: should save a quote stamped after the close | expect(result.resolutions).toMatchObject([{ resolution: { kind: 'Available', mark: { price: '2.13', observedAt: '2026-10-12T20:00:01.000Z' } } }]);
tests/integration/d11/closing-stamp.test.ts:55 | it L53: should refuse a recovery before the session completes, then save the close-stamped quote once it has | const w = await newWorld('2026-10-12T20:20:00Z');
tests/integration/d11/support.ts:133 |  | export const TUESDAY_NOON = '2026-10-13T16:00:00Z';
tests/integration/d11/provisional.test.ts:18 | (top level) | const WEDNESDAY_NOON = '2026-10-14T16:00:00Z';
tests/integration/d11/provisional.test.ts:19 | (top level) | const CLOSE = '2026-10-13T20:00:00Z';
tests/integration/d11/provisional.test.ts:20 | (top level) | const COMPLETED = '2026-10-13T20:31:00Z';
tests/integration/d11/provisional.test.ts:256 | it L242: should save the contract quote the provider stamps at the close as the session Mark in the next Review | expect(marksOf(opened).find((r) => r.instrumentKey === CALL)).toMatchObject({ task: null, resolution: { kind: 'Available', mark: { price: '2.5', observedAt: '2026-10-13T20:00:00.000Z', source: { provider: 'marketdata-app
tests/integration/d11/open-recovery.test.ts:82 | it L72: should open with a Manual task and the diagnostic when the provider has not published | w.emulator.state.setOptionQuote(call, REVIEW_DATE, { bid: '2.00', ask: '2.20', last: '2.10', updated: Date.parse('2026-10-12T19:30:00Z') / 1000 });
e2e/d4/support.ts:24 |  | export const MONDAY_1700 = '2026-10-12T21:00:00Z';
e2e/d4/support.ts:25 |  | export const TUESDAY_NOON = '2026-10-13T16:00:00Z';
e2e/d4/support.ts:26 |  | export const TUESDAY_1700 = '2026-10-13T21:00:00Z';
e2e/d4/support.ts:27 |  | export const FRIDAY_1700 = '2026-10-09T21:00:00Z';
tests/integration/d11/rebuild.test.ts:19 | (top level) | const WEDNESDAY_NOON = '2026-10-14T16:00:00Z';
tests/integration/d11/rebuild.test.ts:20 | (top level) | const CLOSE = { [MONDAY]: '2026-10-12T20:00:00Z', [TUESDAY]: '2026-10-13T20:00:00Z' } as const;
```

```
$ grep -rnE "change: \{ since|since: '|[.]change\)" --include='*.test.ts' --include='*.test.tsx' --include='*.spec.ts' e2e tests src
tests/integration/d8p/replay.test.ts:55 | it L39: I8P.1 Replay with a gap (AC-MARK-004, partial) | date: DATES.wed, held: q(1n), realized: q(9870n, 100n), tradePnl: q(18805n, 100n), change: { since: DATES.mon, dollars: q(16935n, 100n) },
tests/integration/d8p/replay.test.ts:56 | it L39: I8P.1 Replay with a gap (AC-MARK-004, partial) | marks: [{ instrument: XYZ, price: '57.4', change: { since: DATES.mon, dollars: q(140n, 100n) } }, { instrument: XYZ_DEC_CALL, price: '2.9', change: { since: DATES.mon, dollars: q(80n, 100n) } }],
tests/integration/d8p/replay.test.ts:59 | it L39: I8P.1 Replay with a gap (AC-MARK-004, partial) | date: DATES.thu, held: q(1n), realized: q(9870n, 100n), tradePnl: q(21805n, 100n), change: { since: DATES.wed, dollars: q(3000n, 100n) },
tests/integration/d8p/replay.test.ts:60 | it L39: I8P.1 Replay with a gap (AC-MARK-004, partial) | marks: [{ instrument: XYZ, price: '57.9', change: { since: DATES.wed, dollars: q(50n, 100n) } }, { instrument: XYZ_DEC_CALL, price: '3.2', change: { since: DATES.wed, dollars: q(30n, 100n) } }],
tests/integration/d9/estimates.test.ts:134 | it L122: I9.8 should give R-CORV-D Tue 11-10 estimates that are Unavailable for the missing Mark, and the next session no split from it | expect(wednesday.split).toMatchObject({ kind: 'Unavailable', reason: 'MarkMissing', session: '2026-11-10', since: '2026-11-09' });
tests/integration/d9/gaps.test.ts:37 | it L22: I9.2 should keep Tuesday Mark-dependent figures Unavailable with its two results, measure Wednesday from Monday, and never turn an acknowledgment into a price | expect(tuesday.change).toBeNull();
tests/integration/d9/gaps.test.ts:41 | it L22: I9.2 should keep Tuesday Mark-dependent figures Unavailable with its two results, measure Wednesday from Monday, and never turn an acknowledgment into a price | expect(wednesday.change && { since: wednesday.change.since, dollars: frac(wednesday.change.dollars) }).toEqual({ since: '2026-11-09', dollars: q(261n) });
tests/integration/d9/gaps.test.ts:53 | it L22: I9.2 should keep Tuesday Mark-dependent figures Unavailable with its two results, measure Wednesday from Monday, and never turn an acknowledgment into a price | expect(acknowledged.change).toBeNull();
tests/integration/d9/gaps.test.ts:56 | it L22: I9.2 should keep Tuesday Mark-dependent figures Unavailable with its two results, measure Wednesday from Monday, and never turn an acknowledgment into a price | expect(wednesdayAfter.change).toEqual(wednesday.change);
tests/integration/d8r/settlement.test.ts:19 | it L7: I8R.3 Settlement Due | expect(change).toEqual({ since: '2026-11-20', dollars: Rational.of(-5n, 4n) });
src/ui/cockpit/rail/pnl.props.test.tsx:34 | (top level) | { change: { since: '2026-10-12', dollars: Rational.of(16935n, 100n) } },
src/ui/cockpit/journal-cards.props.test.tsx:26 | (top level) | const session = (date: string, pnl: bigint, price: string, change: { since: string; dollars: bigint } | null, journal: readonly unknown[] = []) => ({
src/ui/cockpit/journal-cards.props.test.tsx:57 | (top level) | const flatFinal = (date: string, pnl: bigint, change: { since: string; dollars: bigint } | null) => ({
src/ui/cockpit/journal-cards.props.test.tsx:74 | it L70: should show one card per session, newest first, with its Trade P&L, change, Marks and items | session('2026-11-10', 100n, '53.20', { since: '2026-11-09', dollars: 90n }, [pc2Decline]),
src/ui/cockpit/journal-cards.props.test.tsx:75 | it L70: should show one card per session, newest first, with its Trade P&L, change, Marks and items | session('2026-11-11', -20n, '51.00', { since: '2026-11-10', dollars: -120n }),
src/ui/cockpit/journal-cards.props.test.tsx:108 | it L100: should merge back-to-back sessions without Marks into one card | session('2026-11-13', 30n, '52.50', { since: '2026-11-09', dollars: 20n }),
src/ui/cockpit/journal-cards.props.test.tsx:128 | it L127: should head a Closed Trade final session flat at its close as the final session with its Trade P&L, not as without Marks | show(replayOf([session('2026-10-12', 100n, '51.00', null), flatFinal('2026-10-13', 198n, { since: '2026-10-12', dollars: 98n })]));
src/ui/cockpit/journal-cards.props.test.tsx:155 | it L154: should show a final session with no Mark after an earlier marked session with no change line | show(replayOf([session('2026-10-12', 100n, '51.00', null), flatFinal('2026-10-13', 198n, { since: '2026-10-12', dollars: 98n })]));
src/ui/cockpit/journal-cards.props.test.tsx:223 | it L219: should show the Plan card and the card of the session not yet ended | replayOf([session('2026-11-09', 10n, '52.30', null), session('2026-11-11', 100n, '53.20', { since: '2026-11-09', dollars: 90n })], {
src/ui/cockpit/journal-cards.props.test.tsx:353 | it L348: should keep an owed reflection's Reflect now and Decline on its card, one form at a time | <JournalCards {...({ view, timeZone: ZONE, facade, replay: replayOf([session('2026-11-09', 10n, '52.30', null, [owedDebt('debt-1', 'pc-1', '2026-11-09T15:00:00Z')]), session('2026-11-10', 100n, '53.20', { since: '2026-11
src/ui/cockpit/replay/readout.props.test.ts:241 | it L238: should read the ratio with the odds and the Plan beside it in the Reward to risk row | expect(reward.change).toBe('(Plan 0.29 to 1 · 78% : 22%)');
src/ui/cockpit/replay/readout.props.test.ts:253 | it L244: should say under 1% : over 99% when a side is under one percent, with no about before it | expect(edge(5, 995, 1).change).toBe('(Plan 0.29 to 1 · under 1% : over 99%)');
src/ui/cockpit/replay/readout.props.test.ts:284 | it L281: should show down 150.00 since Fri Nov 13 under Trade P&L and under each Mark, and under no stake row, R-BREN-U Mon 11-16 | { ...brenGrid, date: '2026-11-16', change: { since, dollars: usd(-150) } },
src/ui/cockpit/replay/readout.props.test.ts:413 | it L412: should put a dollar sign on every price: BREN Mark $104.00 in the readout and BREN Mark: $101.80 in the hover | const mon = withMarks(session({ date: '2026-11-16', pnl: 520 }), [markOf(BREN_STOCK, '104.00', { since: '2026-11-13', dollars: usd(-1.5) }), markOf(BREN, '3.20')]);
src/ui/cockpit/replay/readout.props.test.ts:416 | it L412: should put a dollar sign on every price: BREN Mark $104.00 in the readout and BREN Mark: $101.80 in the hover | expect(props.sessions[0]!.readout.find((g) => g.title === 'Marks')!.rows[0]!.change).toBe('down $1.50 since Fri Nov 13');
src/ui/cockpit/replay/readout.props.test.ts:433 | it L421: should give every ratio two decimals: 2.00 to 1 for R-AXIO-U Plan and 0.10 to 1 for its Mon 11-16 | expect(reward.change).toBe('(Plan 2.00 to 1 · 33% : 67%)');
src/ui/cockpit/replay/since-line.test.tsx:24 | (top level) | change: { since, dollars: usd(-150) },
src/ui/cockpit/replay/since-line.test.tsx:32 | (top level) | ...withMarks(session({ date: '2026-11-17', held: 2, pnl: 1050 }), [markOf(BREN_STOCK, '104.10'), markOf(BREN, '4.09', { since: '2026-11-16', dollars: usd(1.09) })]),
src/ui/cockpit/replay/since-line.test.tsx:33 | (top level) | change: { since: '2026-11-16', dollars: usd(218) },
src/ui/cockpit/replay/since-line.test.tsx:53 | it L50: should say the move is not split, why, and the Mark real change | ...withMarks(session({ date: '2026-11-11', instrument: DALE, held: 2, pnl: 640 }), [markOf({ kind: 'Stock', symbol: 'DALE' }, '55.00'), markOf(DALE, '2.10', { since: '2026-11-09', dollars: usd(0.87) })]),
src/ui/cockpit/replay/since-line.test.tsx:54 | it L50: should say the move is not split, why, and the Mark real change | change: { since: '2026-11-09', dollars: usd(174) },
src/ui/cockpit/replay/since-line.test.tsx:55 | it L50: should say the move is not split, why, and the Mark real change | estimates: estimates({ split: { kind: 'Unavailable', reason: 'NoVolatilityFits', session: '2026-11-10', since: '2026-11-09', change: 0.87 } }),
src/ui/cockpit/replay/since-line.test.tsx:64 | it L50: should say the move is not split, why, and the Mark real change | ...withMarks(session({ date: '2026-11-11', instrument: DALE, held: 2, pnl: 640 }), [markOf({ kind: 'Stock', symbol: 'DALE' }, '55.00'), markOf(DALE, '2.10', { since: '2026-11-09', dollars: usd(0.87) })]),
src/ui/cockpit/replay/since-line.test.tsx:65 | it L50: should say the move is not split, why, and the Mark real change | change: { since: '2026-11-09', dollars: usd(174) },
src/ui/cockpit/replay/since-line.test.tsx:66 | it L50: should say the move is not split, why, and the Mark real change | estimates: estimates({ split: { kind: 'Unavailable', reason, session: '2026-11-10', since: '2026-11-09', change: 0.87 } }),
src/ui/cockpit/replay/since-line.test.tsx:84 | it L82: should read AXIO moved a share for stock, with no tag | ...withMarks(session({ date: '2026-11-16', instrument: AXIO, held: 200, pnl: 340 }), [markOf(AXIO, '61.40', { since: '2026-11-13', dollars: usd(1.4) })]),
src/ui/cockpit/replay/since-line.test.tsx:85 | it L82: should read AXIO moved a share for stock, with no tag | change: { since: '2026-11-13', dollars: usd(280) },
src/ui/cockpit/replay/since-line.test.tsx:94 | it L92: should leave the line out on a final session, which has no option Mark change to split | const final: Session = { ...session({ date: '2026-11-20', instrument: DALE, held: 0, pnl: 1200, final: { kind: 'Expired', contract: DALE } }), change: { since: '2026-11-19', dollars: usd(0) } };
src/ui/cockpit/drawers/today.props.test.ts:57 | (top level) | session('2026-10-15', [mark(MNO, '43.00', { since: '2026-10-14', amount: '0.50' }), mark(PUT, '3.20', { since: '2026-10-14', amount: '0.10' })]),
src/ui/cockpit/drawers/today.props.test.ts:134 | it L127: should show a change only against the compared session when an Instrument had no Mark then | session('2026-10-15', [mark(MNO, '43.00', { since: '2026-10-14', amount: '0.50' }), mark(PUT, '3.20', { since: '2026-10-13', amount: '0.20' })]),
src/ui/cockpit/drawers/today.props.test.ts:354 | it L319: should not show Expected Mark Date, Source, Saved or a Mark-missing link (gone) | settlementUnderlying: { today: point('2026-11-23', '51.00'), yesterday: point('2026-11-20', '52.00'), change: { since: '2026-11-20', dollars: rational('-1.00') } },
src/ui/cockpit/drawers/today.props.test.ts:356 | it L319: should not show Expected Mark Date, Source, Saved or a Mark-missing link (gone) | const replay: TodayReplay = { instruments: [MNO_STOCK, NOV_PUT], sessions: [session('2026-11-19', [mark(NOV_PUT, '0.70')]), session('2026-11-20', [mark(NOV_PUT, '0.80', { since: '2026-11-19', amount: '0.10' })])] };
src/ui/screens/NowBox.test.tsx:85 | (top level) | change: change === undefined ? null : { since: '2026-11-13', dollars: rational(change, 100n) },
src/ui/screens/ExitFormPlanCheck.test.tsx:297 | it L284: should say Leaves the Plan with each reason, changing as the quantity or price is typed | renderExitForm(planExitOf([stop('Breached'), target()], { heldPast: [{ conditionId: 'stop-1', line: 'Stop', since: '2026-11-09', sessions: 5 }] }));
src/ui/screens/TradeDetail.test.tsx:79 | (top level) | { ...empty, date: '2026-10-15', tradePnl: { kind: 'Value', value: Rational.of(250n) }, change: { since: '2026-10-12', dollars: Rational.of(200n) }, marks: [markOf('53.00')] },
src/ui/screens/ReviewOwed.test.tsx:241 | it L236: should say Never reached, or Reached with the date, from the card strip | return got.kind === 'ReflectionsOwed' && got.card.tradeId === 't-x' ? { ...got, card: { ...got.card, strip: { sessions: 3, stop: {}, target: { first: '2026-10-12', since: '2026-10-12', sessions: 1 } } } } : got;
src/ui/screens/ReplayStrip.test.tsx:59 | it L54: should show the strip more strongly when the Trade is past a line or an Exit is not carried out | renderStrip({ strip: { ...FIGURES, stop: { first: '2026-11-03', since: '2026-11-04', sessions: 2 } } });
src/ui/screens/ReplayStrip.test.tsx:62 | it L54: should show the strip more strongly when the Trade is past a line or an Exit is not carried out | renderStrip({ strip: { ...FIGURES, target: { first: '2026-11-03', since: '2026-11-04', sessions: 2 } } });
src/ui/screens/ReplayStrip.test.tsx:104 | it L103: should say how long the Trade has been past the Stop, or at the Target and when it was first reached | renderStrip({ strip: { ...FIGURES, stop: { first: '2026-11-03', since: '2026-11-09', sessions: 6 } } });
src/ui/screens/ReplayStrip.test.tsx:108 | it L103: should say how long the Trade has been past the Stop, or at the Target and when it was first reached | renderStrip({ strip: { ...FIGURES, target: { first: '2026-11-06', since: '2026-11-12', sessions: 1 } } });
src/ui/screens/ReplayStrip.test.tsx:113 | it L103: should say how long the Trade has been past the Stop, or at the Target and when it was first reached | renderStrip({ strip: { ...FIGURES, target: { first: '2026-11-12', since: '2026-11-12', sessions: 1 } } });
src/coordinators/daily-review/day.test.ts:170 | it L157: should give the change in Trade P&L over the Trades, and Unavailable while a Review Date Mark is Missing | expect(marked.day.change).toEqual({ kind: 'Value', dollars: Rational.of(-101n) });
src/coordinators/daily-review/day.test.ts:175 | it L157: should give the change in Trade P&L over the Trades, and Unavailable while a Review Date Mark is Missing | expect((await open(stack)).day.change).toEqual({ kind: 'Unavailable' });
src/coordinators/daily-review/day.test.ts:182 | it L157: should give the change in Trade P&L over the Trades, and Unavailable while a Review Date Mark is Missing | expect((await open(gap)).day.change).toEqual({ kind: 'Unavailable' });
src/coordinators/daily-review/day.test.ts:205 | it L199: should make the day change Unavailable when the calendar has no session before the Review Date for a Trade open before it | expect((await openWithoutPrevious(stack)).day.change).toEqual({ kind: 'Unavailable' });
src/coordinators/daily-review/day.test.ts:214 | it L199: should make the day change Unavailable when the calendar has no session before the Review Date for a Trade open before it | expect(freshOpen.day.change).toEqual({ kind: 'Value', dollars: Rational.of(99n) });
src/coordinators/daily-review/replay-strip.test.ts:29 | it L12: should count the sessions, the low and the high, and for the line a Trade is past its first crossing, the run since and the sessions in it | stop: { first: '2026-10-06', since: '2026-10-08', sessions: 3 },
src/coordinators/daily-review/plan-exit-facts.test.ts:44 | it L28: should carry on the Review card what the form needs to state the Plan exit, what is held, each headline condition and its status at the latest Marks, the Holds saved past a line, and the most recent Exit reason | heldPast: [{ conditionId: 'stop-1', line: 'Stop', since: '2026-10-06', sessions: 2 }],
src/coordinators/daily-review/pnl.test.ts:38 | it L32: should give its change since the session before | expect(walk(opened).find((t) => t.tradeId === tradeId)!.pnl?.change).toEqual({ kind: 'Value', dollars: Rational.of(-150n) });
src/coordinators/daily-review/pnl.test.ts:51 | it L41: should leave both Unavailable as the evaluation figures are | expect(pnl.change).toEqual({ kind: 'Unavailable' });
src/coordinators/trade-views/option-views.test.ts:616 | it L604: should give the Underlying's Marks at the Today and Yesterday columns with their change | expect(change).toEqual({ since: '2026-11-20', dollars: money('-1.25') });
src/coordinators/trade-views/replay-trade.test.ts:165 | it L135: should replay O-C3 from Monday to the Expected Mark Date Thursday with section 5's figures, both Instruments' Marks and the Tuesday gap | { instrument: XYZ, price: '57.4', change: { since: DATES.mon, dollars: q(140n, 100n) } },
src/coordinators/trade-views/replay-trade.test.ts:166 | it L135: should replay O-C3 from Monday to the Expected Mark Date Thursday with section 5's figures, both Instruments' Marks and the Tuesday gap | { instrument: CALL, price: '2.9', change: { since: DATES.mon, dollars: q(80n, 100n) } },
src/coordinators/trade-views/replay-trade.test.ts:168 | it L135: should replay O-C3 from Monday to the Expected Mark Date Thursday with section 5's figures, both Instruments' Marks and the Tuesday gap | expect(marks(3)[1]).toEqual({ instrument: CALL, price: '3.2', change: { since: DATES.wed, dollars: q(30n, 100n) } });
src/coordinators/trade-views/plan-exit-facts.test.ts:133 | it L117: should carry the same on Trade Detail | heldPast: [{ conditionId: 'stop-1', line: 'Stop', since: '2026-10-06', sessions: 2 }],
src/modules/journal/action-history.test.ts:45 | it L40: should return no earlier Actions when since is on or after the Review Date | const onDate = await journal.queryActions({ reviewDate: '2026-10-13', since: '2026-10-13' });
src/modules/journal/action-history.test.ts:46 | it L40: should return no earlier Actions when since is on or after the Review Date | const after = await journal.queryActions({ reviewDate: '2026-10-13', since: '2026-10-14' });
src/modules/journal/action-history.test.ts:47 | it L40: should return no earlier Actions when since is on or after the Review Date | const before = await journal.queryActions({ reviewDate: '2026-10-13', since: '2026-10-12' });
src/domain/trade-analysis/replay-estimates.test.ts:89 | it L87: should not split across a missing Mark, and measure the change from the last session that had one (R-CORV-D Wed 11-11, since 11-09) | expect(split).toMatchObject({ kind: 'Unavailable', reason: 'MarkMissing', session: '2026-11-10', since: '2026-11-09' });
src/domain/trade-analysis/replay-estimates.test.ts:90 | it L87: should not split across a missing Mark, and measure the change from the last session that had one (R-CORV-D Wed 11-11, since 11-09) | expect(split.kind === 'Unavailable' && split.change).toBeCloseTo(5.12 - 4.25, 12);
src/domain/trade-analysis/replay-estimates.test.ts:96 | it L92: should measure the not-split change from the last earlier session that had the option's Mark, even when its Underlying Mark is missing | expect(split).toMatchObject({ kind: 'Unavailable', reason: 'MarkMissing', session: '2026-11-10', since: '2026-11-10' });
src/domain/trade-analysis/replay-estimates.test.ts:97 | it L92: should measure the not-split change from the last earlier session that had the option's Mark, even when its Underlying Mark is missing | expect(split.kind === 'Unavailable' && split.change).toBeCloseTo(5.12 - 4.5, 12);
src/domain/trade-analysis/replay-estimates.test.ts:102 | it L99: should give the option Mark's real change when the later session has the option's Mark but no Underlying Mark | expect(split).toMatchObject({ kind: 'Unavailable', reason: 'MarkMissing', session: '2026-11-11', since: '2026-11-09' });
src/domain/trade-analysis/replay-estimates.test.ts:103 | it L99: should give the option Mark's real change when the later session has the option's Mark but no Underlying Mark | expect(split.kind === 'Unavailable' && split.change).toBeCloseTo(5.12 - 4.25, 12);
src/domain/trade-analysis/replay-series.test.ts:43 | it L38: should give O-C3's Monday session a Trade P&L of $18.70 with 2 contracts held and no change, as its first session with a figure | expect(monday.change).toBeNull();
src/domain/trade-analysis/replay-series.test.ts:50 | it L46: should give Tuesday Unavailable Mark missing naming the call, with no change and no value carried from Monday | expect(tuesday.change).toBeNull();
src/domain/trade-analysis/replay-series.test.ts:70 | it L63: should give each Mark its change since that Instrument's previous Mark, the call +$0.80 since Monday on Wednesday | { instrument: XYZ, change: { since: DATE.mon, dollars: q(140n, 100n) } },
src/domain/trade-analysis/replay-series.test.ts:71 | it L63: should give each Mark its change since that Instrument's previous Mark, the call +$0.80 since Monday on Wednesday | { instrument: CALL, change: { since: DATE.mon, dollars: q(80n, 100n) } },
src/domain/trade-analysis/replay-series.test.ts:73 | it L63: should give each Mark its change since that Instrument's previous Mark, the call +$0.80 since Monday on Wednesday | expect(changes(thursday!)[1]).toEqual({ instrument: CALL, change: { since: DATE.wed, dollars: q(30n, 100n) } });
src/domain/trade-analysis/replay-series.test.ts:122 | it L115: it should give that session an unavailable Trade P&L, not throw, when its frames lack the held Instrument's. | expect(tuesday!.change).toBeNull();
src/domain/plan-exit/plan-exit.test.ts:39 | it L38: should give Leaves with HeldPast, naming the line, the date it was reached and the sessions held, when a Hold was saved on an earlier Review Date while the condition was reached | const heldPast = [{ conditionId: 'stop-1', line: 'Stop' as const, since: '2026-11-09', sessions: 5 }]
src/domain/plan-exit/plan-exit.test.ts:40 | it L38: should give Leaves with HeldPast, naming the line, the date it was reached and the sessions held, when a Hold was saved on an earlier Review Date while the condition was reached | expect(measurePlanExit(sale({ heldPast }))).toEqual({ kind: 'Leaves', reasons: [{ kind: 'HeldPast', line: 'Stop', since: '2026-11-09', sessions: 5 }] })
src/domain/plan-exit/plan-exit.test.ts:42 | it L38: should give Leaves with HeldPast, naming the line, the date it was reached and the sessions held, when a Hold was saved on an earlier Review Date while the condition was reached | const other = [{ conditionId: 'target-1', line: 'Target' as const, since: '2026-11-02', sessions: 2 }]
src/domain/plan-exit/plan-exit.test.ts:54 | it L53: should give every reason that applies, together | const heldPast = [{ conditionId: 'stop-1', line: 'Stop' as const, since: '2026-11-09', sessions: 5 }]
src/domain/plan-exit/plan-exit.test.ts:57 | it L53: should give every reason that applies, together | reasons: [{ kind: 'HeldPast', line: 'Stop', since: '2026-11-09', sessions: 5 }, { kind: 'PartOnly', held: '200', sold: '50' }],
src/domain/plan-exit/plan-exit.test.ts:66 | it L64: should give one HeldPast for each reached line held past, the Stop before the Target | { conditionId: 'target-1', line: 'Target' as const, since: '2026-11-02', sessions: 2 },
src/domain/plan-exit/plan-exit.test.ts:67 | it L64: should give one HeldPast for each reached line held past, the Stop before the Target | { conditionId: 'stop-1', line: 'Stop' as const, since: '2026-11-09', sessions: 5 },
src/domain/plan-exit/plan-exit.test.ts:73 | it L64: should give one HeldPast for each reached line held past, the Stop before the Target | { kind: 'HeldPast', line: 'Stop', since: '2026-11-09', sessions: 5 },
src/domain/plan-exit/plan-exit.test.ts:74 | it L64: should give one HeldPast for each reached line held past, the Stop before the Target | { kind: 'HeldPast', line: 'Target', since: '2026-11-02', sessions: 2 },
```
