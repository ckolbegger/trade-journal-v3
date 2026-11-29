# D11 critic-1 report

## 1. Header

- **Date and time:** Sun 2026-11-29, 07:55 to 08:06 EST.
- **Commit:** HEAD is `cb5e0530`, not the `5e612ddd` the brief names. `git diff --name-only 5e612ddd HEAD` lists only files under `evidence/` and `plan/`, so the app code is the same as at `5e612ddd`.
- **Versions:** Node v26.12.0, Playwright 1.63.0, Chromium 153.0.8010.12.
- **Servers:**
  - The app: `npm run build:faults`, then `npm run preview:faults -- --port 5175 --strictPort`, on 5175 only.
  - The pricing provider: the Marketdata.app emulator (`startEmulator({ token: KEY })`) on an OS-assigned port, reached through `window.__tjProviderBase` (`launchD11`).
  - Every server I started is stopped, and port 5175 is free.
  - Only the canary `KEY` and one made-up wrong canary key were used. `.env.local` was never opened.
- **Files:** no tracked file was edited and nothing was committed (`git status --short` is empty). Scratch scripts, profiles, screenshots and the backup file are under `test-results/critic-d11-1/`, which is git-ignored.
- **Helpers:** `ABC_DEF_D11.build`, `CONNECTED.build` and `OPTION_CONNECTED.build` were used only to reach a starting state, and `probe` only to read stored state. Every flow action was done by role and label: connecting on Price data, Review, Edit, typing, Save Marks, Save Hold, Download backup, Choose backup file, Replace entire journal, re-entering the key.

## 2. Results

| Flow | Result | Key observations |
|---|---|---|
| C11.1 Connect, open the Review after the close, check each fetched Mark and its source | PASS | **Price data, not connected:** "Not connected. Marks are typed by hand.", the "API key" field (type password, autocomplete off), "Stays on this device. Never shown again or backed up.", and "Save key". Nothing was sent to the provider on Save. **After Save key:** "Connected · key saved", with "Replace key" and "Disconnect". Focus moves to that status line, the field is empty, and the key is nowhere in the page. **Review, Tue Oct 13 at 16:40:** the Marks step is folded and done, saying "All Marks fetched.", and the Review opens at "Next: ABC". It made one GET per stock (`/v1/stocks/candles/D/ABC/?from=2026-10-12&amp;to=2026-10-13`, and the same for DEF), with the key in a Bearer header and never in a URL. **Grid cell titles:** "Pricing provider · fetched Oct 12 4:00 PM" and "Pricing provider · fetched Oct 13 4:00 PM". **Figures:** ABC $29.00 then $29.50, change "+$0.50 (+1.7%)"; DEF $41.00 then $41.50, "+$0.50 (+1.2%)"; "Day so far: +$100.00". **Price History:** cells are named "$29.50. Pricing provider · fetched Oct 13 4:00 PM" and "$29.00. Pricing provider · fetched Oct 12 4:00 PM". **Session timing:** at 15:30 and at 16:20 the Review stays on Mon Oct 12 and asks only for `2026-10-12`. **Accessibility:** axe is clean on Price data (both states) and on the Review at 1280 and 375. No sideways scroll at 375 or 320. |
| C11.2 Override a fetched Mark, reopen the Review the next day after a recovery, read Price History | PASS | **While editing:** typing 29.60 over ABC Tue Oct 13 shows "Your price replaces the pricing provider's for this day." and "Save Marks (1)". No reason or question is asked and no dialog opens. **After the save:** "marks for tue oct 13 · 2 of 2 saved". Stored: revision 2, `source: "Manual"`, `intention: "ManualOverride"`, superseding the provider revision. **Wed 10:00, the provider's Tue close changed to 29.90:** the Review is still for Tue Oct 13, ABC shows 29.60, and no request is made. **Wed 16:40:** one GET per stock for 2026-10-14 only; "All Marks fetched."; "Day so far: +$90.00" (ABC +$60 from 29.60, DEF +$30). **Price History:** "$30.20. Pricing provider · fetched Oct 14 4:00 PM", "$29.60. Manual · saved 2026-10-13 16:40. Overridden", "$29.00. Pricing provider · fetched Oct 12 4:00 PM". Trade P&amp;L $19.00, −$41.00, −$101.00. **Replay:** "+$60.00 since Tue Oct 13". **Mark editor for an earlier session's fetched Mark:** "$29.00 · Pricing provider · fetched Oct 12 4:00 PM" with "Correct", and no provider id shown. No sideways scroll at 375 or 320 (grid, Price History, Replay). |
| C11.3 Make the provider fail, then answer 429, complete the Review by hand | PASS | **Two scripted 500s:** "Couldn't reach the pricing provider. Type the Marks." above the grid, cells empty and editable. **Then one 429:** "The pricing provider's daily limit is used up. Type the Marks.", after a single GET (recovery stopped). **Completed by hand from the 429 state:** typed 29.50 and 41.50, pressed "Save Marks (2)", then "Save Hold" twice. The Review shows "Complete", "You chose Hold ABC, DEF", "Next Review Wed Oct 14, after the close." Stored as `source: "Manual"`, `InitialManual`. **Other states:** a 500 on ABC only gives W158 with DEF fetched (41.50). Offline gives W158. The option case (`OPTION_CONNECTED`, Tue quote stamped 15:00) gives "Some Marks aren't published yet. Type them, or reopen later.", the Mon option Mark "$2.10" titled "Pricing provider · fetched Oct 12 4:15 PM", and the Tue cell empty. A wrong key gives "The pricing provider refused the API key. Check it on Price data." At 375 and 320 each diagnostic line sits above the grid with no clipping. axe is clean on the W160 Review. |
| C11.4 Back up with a key, restore, re-enter the key | PASS | **Backup:** a gzip `.tjbackup`. Unzipped (24,519 chars) it holds no canary and no credential field. "credentials" appears only in the `exclusions` list. It does hold 4 `bars` arrays, `providerConfig: 1` and 9 `marketdata-app` provenance entries. **Restore preview:** "Price data needs your API key again after the Restore." after "No updates needed. / No repairs needed." (Marks 4 / 4). **Restore:** zero provider calls; "Restore complete"; the `tj-credentials` store is empty. **Price data afterwards:** "Needs your API key again", an empty field, "Save key", no key in the page. **Wed 16:40 Review in this state:** no request; cells empty to type, with no diagnostic line (minor observation 3). **After re-entering the key:** "Connected · key saved" with focus on it; the Review fetches 2026-10-14 only and says "All Marks fetched."; Price History keeps the restored "Pricing provider · fetched Oct 12/13 4:00 PM" sources. **Disconnect:** "Disconnected. Key removed.", with focus on it and the credential count at 0. No sideways scroll at 375 or 320 (preview, Needs Setup). |

**Provider name on screen:** I searched visible text, `title`, `aria-label` and `placeholder` for `/marketdata/i` on the Trades list, Price data, Backup, the Review (folded and grid), the Trade page, Price History and the Replay. There were no hits. About shows only the capability names `MarketData.recover (Provider)`, `MarketData.configureProvider` and `MarketData.getProviderConfiguration`, which are module names, not the provider's name.

## 3. Overall: PASS, with 1 moderate and 3 low defects

Every flow met its pass condition and there is no high defect. The rule I applied is the plan's run rule (decision 116, carried by P138): a high defect or a FAIL stops the run; moderate and low defects go to tech debt.

### Defects

**1. The source says "fetched" with the session's close time, not the time the price was fetched. (Moderate)**
- **Steps (C11.1):** connect on Tue Oct 13 at 16:40 and open the Review, which fetches Mon Oct 12 and Tue Oct 13. Hover or read the grid cells and Price History.
- **Expected:** "fetched &lt;time&gt;" should give when the price was fetched. W167 reads "Pricing provider · fetched Oct 14 4:16 PM". `specs/design/market-data.md` line 70 separates observation time ("when evidence was observed") from save time ("durable provenance").
- **Actual:** "Pricing provider · fetched Oct 12 4:00 PM" for a Mark fetched Tue Oct 13 at 4:40 PM (stored `observedAt` 2026-10-12T20:00Z, `savedAt` 2026-10-13T20:40Z). Every stock Mark reads "fetched … 4:00 PM", a time no fetch could happen, since the Review opens at 4:30.
- **Note:** this follows the plan's own figure source (A332: a candle-seeded Mark's `observedAt` is the close instant; T11.17 and T11.18 show `observedAt`). Fixing it means choosing either different wording (for example "close of Oct 12") or `savedAt` as the source. That is a decision for the user.

**2. An overridden Mark's source is missing from the Marks grid and the Replay's session cards. (Low)**
- **Steps (C11.2):** override ABC Tue Oct 13 with 29.60. Next day, open the Review grid (Edit) and the Replay.
- **Expected:** P185 says a Mark's source is said in one form everywhere it shows, and names Price History, the Replay's session cards and the Marks grid's cell title. T11.18 case 2: "say the same on the Replay's session card for each Instrument's Mark".
- **Actual:**
  - Price History says "Manual · saved 2026-10-13 16:40. Overridden".
  - The grid cell "ABC Mark, Tue Oct 13" has no title, and neither does the Replay card row "ABC Mark $29.60".
  - Fetched Mark cells beside them do carry W167.
  - The unit test is named "nothing added for a typed one", which contradicts "the same words … as Price History".

**3. Two date formats in one Price History row. (Low)**
- **Steps:** Price History after C11.2.
- **Expected:** P185 gives one form: "Manual · saved Oct 14 5:00 PM" alongside "Pricing provider · fetched Oct 14 4:16 PM". Note that X1 in the same breakdown says the Manual words stay as W33, so the plan contradicts itself here.
- **Actual:** "Manual · saved 2026-10-13 16:40. Overridden" sits next to "Pricing provider · fetched Oct 14 4:00 PM".

**4. The Replay card's source can only be read with a mouse. (Low)**
- **Steps:** open the Replay (`?replay=open`) and read the session card row "ABC Mark".
- **Expected:** W167 should reach the trader on every input method. Price History puts the source in the cell's accessible name ("$29.50. Pricing provider · fetched Oct 13 4:00 PM").
- **Actual:**
  - The source is only a `title` on a `div` that can't take focus.
  - The ARIA snapshot reads just "term: ABC Mark / definition: $29.50". In the full accessibility tree it is a description on a generic node, which screen readers usually don't announce.
  - On touch there is no hover, so at 375 and 320 the source can't be reached at all.
- **Why Low:** the same source is available, and announced, in Price History.

## 4. Minor observations

1. **A refused key still reads as connected.** Any key saves as "Connected · key saved", including one the provider later refuses. After W171 sends the trader to Price data, the page still says "Connected · key saved". `specs/` define no "refused" state, so this is not a defect.
2. **W171 has no link.** "Check it on Price data." is plain text. W175 is specified as a link; W171 is not.
3. **No reason given in Needs Setup.** After a Restore (Needs Setup), the Review fetches nothing and shows empty cells with no line saying why. A339 lists a `NeedsSetup` diagnostic, but no screen words are planned for it.
4. **Price data never names the provider.** Section 1.7 and A333 say the provider choice shows the adapter's display name. With one adapter no choice appears, so the trader isn't told which service the key is for.
5. **The earlier-session Mark editor says the source twice:** in its heading ("ABC Mark, Mon Oct 12 · Pricing provider · fetched Oct 12 4:00 PM") and again in its body ("$29.00 · Pricing provider · fetched Oct 12 4:00 PM").
6. **Offline preflights reached the emulator.** With Playwright's offline mode on, two CORS preflights (`OPTIONS`) still arrived; no GET was sent and W158 showed. This looks like a quirk of the browser's offline emulation, but it means I can't claim zero provider contact offline.
7. **Price History at 320 scrolls inside its card.** The Mon Oct 12 column is clipped and scrolls within the table; the page itself has no sideways scroll. This predates D11.
8. **One message covers two causes.** In the option case the Underlying XYZ had no candles (404 `no_data`), and that is covered by the same W159 line as the option's early quote.
9. **One of my own runs was wrong, not the app.** In my first C11.3 run, leftover scripted 500s were used up by the "429" open, so it showed W158. A clean rerun showed W160 as expected, and the table quotes that rerun.
