# D11 critic-3 report

## 1. Header

- **Date:** Sun 2026-11-29, 22:50 EST.
- **Commit:** the worktree is at HEAD `d17768b5`. The task named `22f81dd1`, but `git diff --stat 22f81dd1 HEAD` changes only `evidence/` and one line of `plan/`. The code and tests I ran are the same as at `22f81dd1`.
- **Versions:** Node v26.12.0, Playwright 1.63.0, Chromium 153.0.8010.12 (channel `chromium`).
- **Servers:**
  - I ran `npm run build:faults`, then `npm run preview:faults` on http://localhost:5175 only. I stopped it afterwards and port 5175 is free.
  - The emulator came from `startEmulator({token: KEY})`, one per script, on an OS-assigned port. Each was closed when its script ended.
  - The real pricing provider was never contacted, and `.env.local` was never opened.
- **No tracked file edited:** `git status --short` is empty. Scratch scripts, profiles and screenshots are in `/Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5/test-results/critic-d11-3/`.
- **What the helpers did:** `CONNECTED`, `OPTION_CONNECTED`, `buildCandleTrade` and `openReview` only brought each flow to its starting point (opening the earlier day's Review). I pressed every button and read every screen the flows name myself, by role and label. No helper failed.

## 2. Results

| Flow | Result | Key observations |
|---|---|---|
| C11.5, 1280 and 375 (stock) | PASS, with defects 1 and 2 | **Before any press:** Tue Oct 13 10:00, Open list showed "Get latest prices" (`aria-disabled="false"`), nothing provisional, and **0** requests to the emulator.<br>**Press 1, ABC 28.40 at 9:50:** "Prices at 9:50 AM · provisional" appears once, above the table. ABC shows "−$161.00 · −0.81R". DEF stays "+$99.00 · +0.50R" with no label. One request, `symbols=ABC,DEF`. Focus stayed on the button.<br>**Price pushed past the Stop, 27.50 at 9:59:** "Prices at 9:59 AM · provisional", ABC "Stop breached", "−$251.00 · −1.26R" (checked by hand).<br>**Trade page:** opened already showing the held prices from the list. Its own press (27.20 at 10:00) asked only `symbols=ABC` and showed "Prices at 10:00 AM · provisional", "−$281.00", "Stop · Breached · $0.80 past", "Target · $8.80 away", "Stop breached: ABC's Mark is $27.20, at or below $28.00", and in the Marks table "$27.20 at 10:00 AM · provisional". Back on the list, ABC read "−$281.00 · −1.41R".<br>**Nothing stored:** a full IndexedDB dump before and after all presses was identical.<br>**Reload:** figures were Mark-based again ("−$101.00 · −0.51R") and nothing said provisional.<br>**Failures:** a 500 gave "Couldn't get prices. Try again later." A 429 gave "Daily limit used up. Resets 9:30 AM."<br>**Across the close (Open list and Trade page kept open):**<br>• 15:59: prices still shown, button on.<br>• 16:10: button off with "Available while the market is open.", provisional figures still shown (T11.24 case 4 keeps them until the session completes).<br>• 16:40: provisional figures gone. Rows read "Mark missing: ABC, Tue Oct 13 …"; the Trade page read "−$101.00 at the Mon Oct 12 Mark".<br>**Review at 16:40:** made only two candle requests, for ABC and DEF. It showed "All Marks fetched.", "ABC $27.60 −$1.40", "Past Stop", "−$241.00 · −1.21R", "Day so far: −$90.00" (all correct), and no provisional figure.<br>**Narrow layout:** no sideways page scroll at 375 or 320 on the list or the Trade page. |
| C11.5, option (AC-MARK-007's "stamped before the close"), 1280 | PASS | **Press on the Open list:** asked `stocks/quotes symbols=XYZ` and `options/quotes/XYZ261120C00055000/`, so the Underlying is fetched too. With no option quote the row read "+$39.35 · +0.10R · mark as of Oct 12" (W178). With one it read "+$199.35 · +0.50R".<br>**Trade page:** "Prices at 9:58 AM · provisional" (the older of the two price times), "56.00 at 9:58 AM · provisional", "$3.00 at 9:59 AM · provisional".<br>**Review at 16:40, option quote stamped 15:50:** "Some Marks aren't published yet. Type them, or reopen later." and "Mark missing for XYZ Nov 20 $55 Call on Tue Oct 13". The early quote was not saved; it became a typing task. |
| C11.6, 1280, 375 and 320 | PASS | **Replay:** Mon and Thu are candles (`candle down`, `candle up`), Tue is a point, Wed is a gap ("No Mark" band). Session cards list "ABC Bar: Open $29.20 · High $30.40 · Low $28.60 · Close $29.00" (Mon) and "Open $28.40 · High $30.10 · Low $28.20 · Close $29.80" (Thu); Tue and Wed have no Bar row.<br>**Switch:** "Candles" starts pressed. Space turns it off, a click turns it back on, and focus stays on it both times. Off: no candles and the descriptions are gone. On: both come back. It is visible and there is no sideways scroll at 375 and 320.<br>**Price History:** the Bar cells have title "Pricing provider · close of Oct 15. H $30.10 L $28.20" and "… close of Oct 12. H $30.40 L $28.60". The typed cell has "Manual · saved 2026-10-13 16:40" and no high or low. No page overflow at 375 or 320; the table scrolls inside its card.<br>**Screen reader (aria snapshot):**<br>• the switch: `button "Candles" [pressed]`, so "Candles, toggle button, pressed / not pressed";<br>• each candle: on its session button, `button "Mon Oct 12"` with description "Candle · Open $29.20 · High $30.40 · Low $28.60 · Close $29.00" (Thu likewise; Tue and Wed have none);<br>• the Bar session's Mark: `cell "$29.80. Pricing provider · close of Oct 15. H $30.10 L $28.20"`, and the same pattern for Oct 12.<br>• the chart itself: `img "ABC Marks and Trade P&L by session"`. |

## 3. Overall: PASS, with two moderate defects

**Defect 1 (moderate): on narrow screens the Trade page's Marks table hides the provisional price after a press.**
- **Steps:**
  1. Use the CONNECTED setup and open Monday's Review at Tue 10:00.
  2. Open ABC's Trade page at 375 wide. Before the press the Marks table fits: scrollWidth 301, clientWidth 301.
  3. Script ABC 27.50 at 9:59 and press "Get latest prices".
- **Expected:** the Instrument's price reads in W157's form, "$27.50 at 9:59 AM · provisional", where the page shows its Mark (T11.27 case 3). The UI contract says every figure has a readable textual equivalent.
- **Actual:** the wider price cell makes the table overflow (scrollWidth 400, clientWidth 301). `src/ui/cockpit/drawers/today.tsx:23` (`element.scrollLeft = element.scrollWidth`) then scrolls it all the way right:
  - at 375, scrollLeft is 99 and the cell shows only "t 10:00 AM · provisional";
  - at 320, scrollLeft is 154 and it shows only "AM · provisional".
  - The price and the "ABC Mark" row label are both out of view.
  - At 1280 it fits (scrollLeft 0).
- **Screenshots:** `test-results/critic-d11-3/c115-marks-320.png`, `c115-375-G-at320.png`.

**Defect 2 (moderate): the Trade page calls a provisional price a Mark.**
- **Steps:** at 1280 and at 375, during the session, press "Get latest prices" on ABC's Trade page with the price below the Stop.
- **Expected:** `specs/glossary.md` line 132 says a Provisional Price is "never a Mark". `specs/design/ui-contract.md` (the paragraph beginning "A Provisional Price, and every figure worked out from one, is labelled provisional…") says such figures are labelled provisional.
- **Actual:** "Needs you" says "Stop breached: ABC's Mark is $27.50, at or below $28.00". The line has no provisional label, and the provider's latest price is called ABC's Mark. The Marks table also puts it in the "ABC Mark" row under "Today, Tue Oct 13". The page's single W157 line above does say provisional.
- **Note:** the plan's own browser case, `e2e/d11/provisional.spec.ts`, expects this exact sentence, so the clash is between the plan and the specs.

## 4. Minor observations

- **W179 has dollar signs.** The approved wording is "H 58.40 L 56.90". The screen shows "H $30.10 L $28.20", and the evidence does not list this as a wording change (`new-words.md` holds no W179 entry). Screen readers read "H" and "L" as single letters.
- **Candles are hard to read at 1280.** The price scale runs from the Stop to the Target, so Monday's candle is about 14 px tall with a 1–2 px body and looks like a "+". The session card and the candle's description carry the full open, high, low and close.
- **The Replay's hover card leaves out the Bar.** Hovering a Bar session shows "Mon Oct 12 / ABC Mark: $29.00 / …" but not the high and low, which only Price History shows. The plan does not call for it there.
- **The chart's caption still says "one Mark per session"** while candles are drawn.
- **No change figure while provisional.** The Trade page's Marks table shows "—" under Change while the price is provisional ($27.50 against Monday's $29.00).
- **Provisional figures stay on screen after the close.** Between 16:00 and the session's completion (seen at 16:10) the list and Trade page still show them, with "Stop breached", next to "Available while the market is open." This follows T11.24 case 4.
- **Line placement at 1280.** On the Trade page the W157 line sits at the top of the right-hand column, not directly above the P&L card on the left.
- **Not D11's:**
  - after the session completes, the Open list and Trade page say "Mon Oct 12 close +$99.00" and "Stale context: $29.00 from Mon Oct 12 close", calling a Mark a "close";
  - the option Trade page shows the Underlying's figures without "$" ("8.00 away", "56.00"), while the Review shows "$54.00".
- **Already recorded, not counted:** the two date formats in Price History and the Replay card's source on a non-focusable element are both in `evidence/D11/tech-debt.md`.
