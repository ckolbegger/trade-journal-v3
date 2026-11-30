# D11 critic-4 report

## 1. Header

- **When:** Sun 2026-11-29, 23:24 to 23:45 EST.
- **Commit:** `c61f4e1d` (branch `claude-opus-5.5`).
- **Versions:** Node v26.12.0, Playwright 1.63.0, Chromium 153.0.8010.12 (full build, headless, timezone America/New_York).
- **Servers:**
  - `npm run build:faults`, then `npm run preview:faults` on port 5175 only.
  - One Marketdata.app emulator per script (`startEmulator({ token: KEY })`, OS-assigned port), reached through `window.__tjProviderBase` via `launchD11`.
  - Every server is stopped: nothing listens on 5175, and no script, preview or browser process is left.
- **Files:** No tracked file was edited and nothing was committed (`git status --short` is empty). Scripts, profiles, logs and screenshots are under `/Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5/test-results/critic-d11-4/` (git-ignored).
- **Key and provider:** Only the canary `KEY` was used, and the real provider was never contacted.
- **Disclosure:** one early shell command of mine included `cat .env.local`, by mistake. The permission system blocked it, it never ran, and `.env.local` was never read.
- **Setup helpers used:**
  - `CONNECTED`, `OPTION_CONNECTED` and `ABC_DEF_D11`, each built once with `profileAt` and copied per run.
  - `launchD11`, `openApp`, `setCloses` and `buildCandleTrade`.
  - `probe` and `workspaceOf`, for reading stored state.
  - Every press, navigation, switch and hover was done by role and label. No helper failed.

## 2. Results

| Flow | Result | Key observations |
|---|---|---|
| C11.5 at 1280, 375, 320 | **FAIL** (defect 1) | **Open list, Tue Oct 13 10:00, after Monday's Review fetched Mon's Marks** ("All Marks fetched."): ABC "−$101.00 · −0.51R", DEF "+$99.00 · +0.50R". Nothing provisional, button enabled, no quote request.<br>**Press 1** (ABC 29.50 at 9:55, DEF 41.20 at 9:50): one request, `symbols=ABC,DEF`. "Prices at 9:50 AM · provisional" appears once, above the table. ABC "−$51.00 · −0.26R", DEF "+$119.00 · +0.60R". Focus stays on the button.<br>**Price pushed past the Stop** (ABC 27.50 at 10:00), press 2: "Prices at 10:00 AM · provisional", ABC "−$251.00 · −1.26R" with "Stop breached". The row's meter label reads "P&L −$251.00, past the Stop by $50.00 … Down from −$101.00 on Mon Oct 12".<br>**Trade page:** the prices carry over on arrival. After its own press (27.20): "−$281.00", "Stop · Breached · $0.80 past", the alert "Stop breached: ABC's price is $27.20 at 10:00 AM · provisional, at or below $28.00", Marks cell "$27.20 at 10:00 AM · provisional", and "Where the price sits" reads "now $27.20". **The Conditions meter stays Mark-based (defect 1).**<br>**Errors:** a 500 gives "Couldn't get prices. Try again later."; a 429 gives "Daily limit used up. Resets 9:30 AM.". The last figures are kept both times.<br>**Across the close (page left open):** 15:59 button enabled; 16:10 disabled with "Available while the market is open.", provisional figures still shown (already in tech debt); 16:40 both the Open list and the Trade page drop to Mark-based ("Mark missing: ABC, Tue Oct 13", "−$101.00 at the Mon Oct 12 Mark").<br>**Review at 16:40:** fetches the Tue candles. "All Marks fetched.", "ABC $27.80 −$1.20", ABC "−$221.00 · −1.11R", Past Stop. DEF "+$159.00", "Day so far: −$60.00". The Review uses the close, not the provisional price.<br>**Nothing stored:** the probe showed no store changed between before the press and 16:40 (AC-MARK-007). The stored Tue Marks are 27.8 and 41.6, `ProviderInitial`, observed 20:00Z.<br>**Option Trade (XYZ call):** with only the Underlying quoted, the Open list shows "+$99.35 · +0.25R · mark as of Oct 12" (W178), and the Trade page "CALL MARK $2.50 · mark as of Oct 12". Once the option is quoted: "$3.10 at 10:00 AM · provisional", "$219.35". Requests: bulk `XYZ`, plus the option quote.<br>**No provider set up (W175):** button disabled, link "Connect Price data first." goes to `/price-data` ("Price data" heading). Zero requests, at 1280 and 320.<br>**Layout:** no sideways scroll on any screen at 375 or 320. "Marketdata" appears in no captured screen text. |
| C11.6 at 1280, 375, 320 | PASS | **Replay of ABC** (Mon Bar, Tue typed, Wed gap, Thu Bar): 2 candles (Mon `down`, Thu `up`), 2 points (Tue Mark and the current-session ring), 1 "No Mark" gap.<br>**Session table:** "ABC Bar Open $29.20 · High $30.40 · Low $28.60 · Close $29.00" and "… Open $28.40 · High $30.10 · Low $28.20 · Close $29.80". No Bar row for Tue or Wed.<br>**Candles switch:** `aria-pressed=true` at open. Off: 0 candles, 3 points, gap kept, focus stays on the switch. On: 2 candles again. Session table text unchanged.<br>**Screen reader, switch:** "Candles, toggle button, pressed / not pressed".<br>**Screen reader, candles:** the session buttons "Mon Oct 12" and "Thu Oct 15" carry the description "Candle · Open $29.20 · High $30.40 · Low $28.60 · Close $29.00" (and Thu's). Tue and Wed have none, and the descriptions go away while the switch is off. The chart is an img "ABC Marks and Trade P&L by session".<br>**Screen reader, the Bar session's Mark in Price History:** cell named "$29.80. Pricing provider · close of Oct 15. H $30.10 L $28.20", `title` "Pricing provider · close of Oct 15. H $30.10 L $28.20". The Manual cell is "$29.40. Manual · saved 2026-10-13 16:40", with no high or low. Headless Chromium draws no `title` tooltip, so these are the attribute and the cell name I read.<br>**Layout:** no sideways scroll at 375 or 320. |

## 3. Overall: **FAIL**

### Defects

**1. The Trade page's Conditions meter stays on the Mark while every other figure on the page is provisional. Severity: High.**

- **Steps:**
  1. Start from `CONNECTED` at Tue Oct 13 10:00, 1280 wide, with Monday's Marks fetched through the Review.
  2. Open ABC's Trade page.
  3. Script ABC's latest quote at 27.50 (Stop is $28.00) and press "Get latest prices" on that page.
- **Expected:** T11.27 case 2 says the page should "show W157's line and each figure, Stop and Target status from the provisional valuation, once each". The Open list's meter does follow the price ("P&L −$251.00, past the Stop by $50.00 …").
- **Actual:**
  - The Conditions list says "Stop · Breached · $0.50 past", the P&L says "−$251.00", and "Where the price sits" says "now $27.50".
  - The meter right above them still has the accessible name "P&L −$101.00, 50% of the way to the Stop. Stop −$201.00, Target +$599.00."
  - Its marker is drawn halfway between entry and Stop, at ABC $29.00 (Monday's Mark), inside the lines. It is pixel-identical to the meter after a reload, which is Mark-based.
  - It reproduces whether the press happens on the Open list or on the Trade page itself. Screenshots: `test-results/critic-d11-4/c115d/conditions-after-trade-press.png` and `c115c-1280/conditions-markbased.png`.
- **Why High:** a figure is wrong. A screen-reader user hears "P&L −$101.00, 50% of the way to the Stop" on a Trade the page calls breached at −$251.00. A sighted trader sees the marker inside the lines next to "Breached".

## 4. Minor observations

None of these is a defect. Several are already in `evidence/D11/tech-debt.md` and are listed only so they aren't re-raised.

1. **Button placement on the Trade page.** "Get latest prices" and the W157 line come before the "State of play" region. That puts them ahead of "Back to Trades" and the page heading, both on screen and in reading order, at every width.
2. **Error text wrapping at 320.** On the Trade page, "Daily limit used up. Resets 9:30 AM." runs inline beside the button and wraps under it ("Daily limit used" / "up. Resets 9:30 AM.").
3. **Marks cell wrapping at 320 and 375.** "$27.20 at 10:00 AM · provisional" breaks over three lines, leaving the "·" alone on one line at 320.
4. **The Open list's line uses the oldest time across all rows.** After press 1 it said "Prices at 9:50 AM" (DEF's time) while ABC's price was from 9:55. This is consistent with T11.25 case 3 ("the oldest of those prices' times").
5. **Option Underlying without "$".** On the option Trade page the Underlying's provisional price reads "57.80 at 10:00 AM · provisional", while W157's form is "$57.80 at …". This matches the page's existing Underlying format, which critic-3 recorded as not D11's.
6. **Already in tech debt:**
   - provisional figures stay between 16:00 and the session's completion;
   - W179 shows "$" signs, and "H" and "L" are read as letters;
   - the caption still says "one Mark per session" while candles are drawn;
   - the Replay's hover card has no high or low (I saw "ABC Mark: $29.00 / Bought 100 at $30.00 / Trade P&L: −$101.00 · −0.51R");
   - candles are thin at 1280 (Mon's body measured 1.5 px tall), and Thu's candle sits largely under the current-session ring;
   - "Mon Oct 12 close" and "Stale context: $29.00 from Mon Oct 12 close" call a Mark a close (not D11's).
7. **Price History at 320.** The Price History table scrolls inside its own box, and the Mon Oct 12 column (a Bar session) is off-screen until scrolled. Its cells aren't focusable, so the high and low reach touch users only through the cell name.
8. **Duplicated request lines are not duplicate requests.** Each provider call shows as an `OPTIONS` preflight plus a `GET`, so there is exactly one request per press and per Review fetch. Two presses during a slow fetch giving one request is covered by B11.7, and I didn't repeat it.
