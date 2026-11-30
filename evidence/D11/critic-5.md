# D11 critic-5 report

## 1. Header

- **Date and time:** 2026-11-30, about 21:25 to 21:48 UTC
- **Commit:** 079c9a43, branch claude-opus-5.5
- **Versions:** Node v26.12.0, Chromium 153.0.8010.12 (headless, run through Playwright 1.63.0)
- **Servers:**
  - The app: `npm run build:faults`, then `npm run preview:faults` on port 5175 only.
  - The pricing provider: the Marketdata.app emulator (`startEmulator({ token: KEY })`) on an OS-assigned 127.0.0.1 port, reached through `window.__tjProviderBase` via `launchD11`. The real provider was never contacted; the canary `KEY` was the only key used.
  - All servers are stopped: port 5175 is free and no script process is left.
- **Files:** `git status --short` is empty, so no tracked file was edited and nothing was committed. Scratch scripts (`c115*.ts`, `c116.ts`), JSON logs and screenshots are in `/Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5/test-results/critic-d11-5/`.
- **Helper note:** a script stopped at a strict-mode locator error (`main article` matched 4 elements) and its browser kept Node alive until the 10-minute timeout. That was my script's fault, not a helper failure. I re-ran the part it never reached. Every helper worked.

## 2. Results

| Flow | Result | Key observations |
|---|---|---|
| **C11.5** Get latest prices during the session, push past a Stop, cross the close, open the Review | **PASS**, with defects 1 and 2 | **Before any press:** opening the Open list and Trade page asked the provider for nothing. The button was enabled (`aria-disabled="false"`).<br>**List press at Tue 10:00:** one request with `symbols=ABC,DEF`. The line "Prices at 9:55 AM · provisional" appeared once, above the table (the oldest of the 9:55 and 9:58 quotes). ABC showed "−$41.00 · −0.21R" (29.60) and DEF "+$69.00 · +0.35R" (40.70). Focus stayed on the button.<br>**Stores:** the IndexedDB dump was byte-identical before and after each press.<br>**Past the Stop:** with ABC quoted at 27.40 (10:57), the Trade page showed "Prices at 10:57 AM · provisional", "−$261.00", "Stop · Breached · $0.60 past", "Stop breached: ABC's price is $27.40 at 10:57 AM · provisional, at or below $28.00", and the Marks cell "$27.40 at 10:57 AM · provisional". The Open list row then read "Stop breached" and "−$261.00 · −1.31R".<br>**Failed presses:** a 500 showed "Couldn't get prices. Try again later." (W176), and a 429 showed "Daily limit used up. Resets 9:30 AM." (W177). Both kept the earlier figures. One dropped connection was retried and the retry succeeded (two GETs in the log). Repeated drops gave W176.<br>**Reload:** figures went back to Mark-based ("Mark missing: ABC, Mon Oct 12", or "−$101.00 · −0.51R" after the Monday Review).<br>**Across the close:** a press at 15:59 gave "$27.20 at 3:58 PM · provisional". With no reload, at 16:00:30 the button changed to disabled with "Available while the market is open." (W174). The provisional figures stayed at 16:10 (known), and at 16:40 they were gone ("Mark missing: ABC, Tue Oct 13").<br>**Review at 16:40:** "All Marks fetched." It used the close (ABC $27.30, "−$271.00 · −1.36R", "Past Stop"), never the provisional $27.20; "Day so far: −$190.00".<br>**Breach not carried over:** in a second run the provisional price was past the Stop (27.40) but the close was above it (28.50). The Review showed "75% to Stop", "Inside its lines. The Plan says hold.", and stored no Deviation. The only Tue Mark saved was 28.5, `observedAt` 20:00Z.<br>**Option quote stamped before the close (15:50):** not saved. The Review showed "Some Marks aren't published yet. Type them, or reopen later." (W159) and "Mark missing for XYZ Nov 20 $55 Call on Tue Oct 13".<br>**No provider:** the button is disabled, with the link "Connect Price data first." (W175).<br>**W178:** with the underlying quoted and the option not, the Trade page Marks cell read "$2.00 · mark as of Oct 12" and the Open list row "P&L −$0.65 · 0.00R · mark as of Oct 12".<br>**Narrow layout:** no page-level sideways scroll at 1280, 375 or 320 on the Open list or the Trade page, provisional or not. |
| **C11.6** Replay with candles, close-only sessions and a gap; switch off and on; Price History high and low; 375 wide; screen reader | **PASS** | **Chart:** Mon Oct 12 is a candle (class `candle down`), Tue Oct 13 (typed) a point, Wed Oct 14 a "No Mark" gap with no candle or point, Thu Oct 15 a candle (`candle up`).<br>**Session cards:** "ABC Bar: Open $29.20 · High $30.40 · Low $28.60 · Close $29.00" and "Open $28.40 · High $30.10 · Low $28.20 · Close $29.80". Tue and Wed have no Bar row.<br>**Switch:** "Candles" (`aria-pressed="true"`). A click turned it off: 0 candles, 3 points, gap kept, focus stayed on the switch. Space turned it back on: 2 candles, focus kept.<br>**Price History:** the cell titles read "Pricing provider · close of Oct 15. H $30.10 L $28.20" and "Pricing provider · close of Oct 12. H $30.40 L $28.60". The Manual cell read "Manual · saved 2026-10-13 16:40", with nothing added.<br>**Narrow layout:** no page-level sideways scroll at 375, 320 or 1280 in the Replay or Price History.<br>**Screen reader (ariaSnapshot):**<br>- The switch is announced as `button "Candles" [pressed]`, and not pressed after it is turned off.<br>- The session buttons Mon and Thu are described "Candle · Open $29.20 · High $30.40 · Low $28.60 · Close $29.00" and "Candle · Open $28.40 · High $30.10 · Low $28.20 · Close $29.80". Tue and Wed have no description.<br>- The Bar session's Mark cell is announced `cell "$29.80. Pricing provider · close of Oct 15. H $30.10 L $28.20"`, and the Mon one likewise. The Wed cell is `cell "No Mark"`. |

## 3. Overall: PASS

Both flows meet their pass conditions. Two moderate defects contradict the specs and should be fixed.

**Defect 1 (moderate): after a press, the Trade page's "Needs you" names the session still in progress as missing its Mark, and drops the real missing day.**

- **Steps:**
  1. Connected Workspace with ABC, no Mark yet for Mon Oct 12 (no Review opened).
  2. Clock at Tue Oct 13 10:00; open ABC's Trade page. "Needs you" reads "Mark missing for ABC on Mon Oct 12".
  3. Quote ABC at 29.50 and press "Get latest prices".
- **Expected:** the missing Mark is still named with its exact date, Mon Oct 12. ui-contract: "Missing expected evidence shows the exact Instrument/date". Tue Oct 13 has not closed, so it has no Mark to be missing (market-data spec: "A Manual Mark can't be saved for a session that has not completed").
- **Actual:**
  - "Needs you" changes to the link "Mark missing for ABC on Tue Oct 13", next to the provisional "−$51.00".
  - The link opens `/review?trade=…&instrument=ABC`, which is the Review of **Mon Oct 12** and says "Mark missing for ABC on Mon Oct 12". The Trade page's date is wrong.
  - The Marks table still shows "—" under "Yesterday, Mon Oct 12".
  - Seen three times, at 1280, 375 and 320 (screenshots `115e-abc-trade-320-viewport.png`, `115c-p1-trade-monmissing.png`). It does not happen when Monday's Mark exists.
- **Likely cause:** the provisional frame is "dated the as-of exchange date" (A346).

**Defect 2 (moderate): the Open list's single provisional line misstates the price time of some rows and covers rows that are not provisional.**

- **Steps:**
  1. At 10:00, press on the Open list (ABC at 9:55, DEF at 9:58).
  2. Open ABC's Trade page, quote ABC 27.40 at 10:57, and press there.
  3. Return to the list.
  - Separately: press with only ABC quoted.
- **Expected:**
  - trade-views spec: "Every figure so valued is labelled provisional with the prices' time".
  - ui-contract: a provisional figure "is labelled provisional with the prices' observation time".
  - A346: a Trade is labelled "with the oldest of those prices' times", and "a Trade with none keeps its Mark-based figures and no label".
- **Actual:**
  - One line above the table, "Prices at 9:58 AM · provisional", while ABC's row ("−$261.00 · −1.31R", "Stop breached") is valued from the 10:57 price.
  - With only ABC quoted, DEF's Mark-based "+$99.00 · +0.50R" sits under "Prices at 9:40 AM · provisional" with nothing telling it apart from ABC's provisional row.
  - The rows' accessible names do not contain "provisional" at all, for example "P&L −$251.00, past the Stop by $50.00 … Down from −$101.00 on Mon Oct 12."
  - `TradeList.tsx` takes the oldest `pricesAt` across all rows for the one line.

## 4. Minor observations

- **A press on a single-Instrument Trade with no quote gives no feedback.** On DEF's page the request went out and nothing changed: no words, and "—" in Today's Mark cell. A346 says such a Trade stays unlabelled. W178 and T11.27 case 3 ("W178 beside an Instrument with no current price") could be read as wanting "mark as of Oct 12" there. Recorded as an observation, not a defect, because A346 is explicit.
- **A Bar's low below the Stop gives no warning.** In the second C11.5 run, Tuesday's Bar low (27.50) was below the Stop (28.00) while the close (28.50) was above it. The Review said "Inside its lines". This is Stop Discipline from Bars, which is D12 and out of scope.
- **The option Open list at 375 scrolls inside the table region.** The Entry column is cut off at the right edge until the table is scrolled; the page itself does not scroll sideways.
- **Already in tech debt, seen again:**
  - W179 shows "H $30.10 L $28.20", with dollar signs.
  - The Mon candle body is about 1.5 px tall at 1280.
  - Provisional figures stay between 16:00 and the session's completion.
  - "Get latest prices" and the provisional line come before "Back to Trades".
  - W176 and W177 wrap beside the button at 320.
  - The Marks cell "$27.20 at 10:00 AM · provisional" breaks over three lines at 320.
  - Price History cells are not focusable.
  - Underlying prices on the option page show no "$" (not D11's).
- **Screenshot artifacts, not defects:** full-page screenshots crop the Replay dialog and show the fixed bottom navigation mid-page.
