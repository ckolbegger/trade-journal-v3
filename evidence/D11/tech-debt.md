# D11 tech debt

Style-only ocr findings, Doubtful ocr findings that can't happen in the app today, and low critic defects. Reviewed with the user after the final gate.

| Source | Kind | Item |
|---|---|---|
| ocr T11.3 (`1f4dee2b`) | Doubtful, test infrastructure | The emulator's `startEmulator` promise has no path for the server's `error` event (`server.ts:128`); a bind failure surfaces as an unhandled error rather than a rejection. Still fails the test loudly. |
| ocr T11.3 (`1f4dee2b`) | Doubtful, test infrastructure | `listen(0)` could in theory return 5175 on a system whose ephemeral range includes it (`server.ts:130`); the test asserts it doesn't. |
| ocr T11.4-B2 (`77c2c645`) | Doubtful, adapter | A row with a non-numeric time stamp inside well-shaped columns is skipped with no diagnostic (`map.ts` `barsOf`, `quotesOf`), and a string `updated` in a bulk answer is labelled `Unsupported` (`latestStocksOf`). The provider's recorded answers carry numeric stamps; the key stays a gap and a Manual task. |
| ocr T11.7 (`745ec5dd`) | Doubtful, test | The credential migration test shows only that `tj-credentials` is unchanged, not that no copy reached the Workspace; `copySnapshot` never opens `tj-credentials`, and the export's exclusion is proven by T11.14. |
| ocr T11.8 (`5998073e`) | Doubtful, hardening | `getProviderConfiguration` dereferences `deps.pricing!` when a config head exists; only a composition without `pricing` (none in production) holding a restored head could reach it. |
| ocr T11.8-B5 (`0319e712`) | Doubtful, test | The configure race test's fallback release after 500 event-loop turns is a scheduling budget; both mutation checks failed within it. |
| ocr T11.10 (`4fc3e163`) | Doubtful, recover | The response filter uses the recovery's whole set of asked keys, so an over-broad answer could save a gap date from a span not sent in that call (still a real gap of the same Instrument). |

- **T11.22 (browser suite): the Price data confirmation has no accessible name.** `src/ui/price-data/PriceDataView.tsx`'s focus target `div.price-data-result` (tabindex -1) has no name, so `expectFocusOnNamed` fails; focus does land there and its text is the result. A `role="status"` or `aria-label` would let the shared helper apply. Low.
- **T11.23 audit: `AppShell.tsx:539`'s check for a missing Price data screen.** `main.tsx` always supplies it; only tests reach the other side. Copies the older optional Backup screen pattern. Low.
- **Critic-1 defect 2 (low): an overridden Mark's source is missing from the Marks grid's cell title and the Replay's session card.** Price History says "Manual · saved … . Overridden"; P185 says one form everywhere, and T11.18 case 2 says the session card says the same as Price History, so this is a gap in T11.18 case 2, not only polish.
- **Critic-1 defect 3 (low): two date formats in one Price History row.** "Manual · saved 2026-10-13 16:40" beside "Pricing provider · fetched Oct 14 4:00 PM". The plan contradicts itself: P185 gives "Manual · saved Oct 14 5:00 PM"; X1 keeps W33's format.
- **Critic-1 defect 4 (low): the Replay card's source is a `title` on a non-focusable `div`.** Not announced by screen readers, unreachable on touch; Price History carries the same source in its accessible name.
- **ocr T11.6.1 (`ed17aa1b`), Doubtful: a capacity basis reset keeps the engines it didn't re-measure** (`tools/capacity/measure-basis.ts`), and `project` accepts any measurement with finite figures, so a later one-engine refresh of a multi-engine basis could mix the old and new Close Review recipes. The basis holds only chromium today.
- **ocr T11.6.1 (`ed17aa1b`), style: nested ternaries for `outcome` and `bucket`** in `tools/capacity/measure-page.ts:670-671` (suppressed repo-wide). Low.
- **Critic-2 minor observations** (not defects; for review after the final gate):
  - Price data still says "Connected · key saved" after the provider refused the key; only the Review says so (W171). No spec requires a status change.
  - W171's "Check it on Price data" is plain text, not a link.
  - An option with no bid (`NoQuote`), or a symbol the provider has no data for, leaves an empty cell with no line above the grid; no word was planned for it.
  - A day with one override and one fetched Mark reopens with the grid expanded; an all-fetched day opens folded.
  - The Restore preview counts Marks but not Daily Bars (Bars travel inside the observation records).
  - **Test gap:** the browser case B11.5's `not.toContain(KEY)` over the downloaded backup can't fail, because the file is gzip-compressed; the critic's gunzip check showed the key absent. T11.32's canary grep and the T11.14 integration tests cover the export itself.
  - Price data at 320 px, Disabled: blank space above "Not connected…" (the empty confirmation area).
  - Not D11's: Price History's Trade P&L shows "$19.00" with no "+" beside "−$41.00".
- **ocr T11.24 (`64185682`), Doubtful: `fetchProvisional` gates on the context's `asOf`, not the live clock.** A Current read session opened before the close and used after it would still fetch; a quote stamped after the close is never held (A332), so only a wasted request. The buttons (T11.26, T11.27) disable by the clock.
- **ocr T11.24 (`64185682`), Doubtful: a negative `last` or `mid` would be held as a Provisional Price** (no price check on the provisional path; nothing is saved).
- **ocr T11.24 (`64185682`), test style: `provisional.test.ts` case 4 reads frames before `recover`,** so recover's own expiry of completed prices isn't shown separately.
- **T11.33-F1: the benchmark projection leaves Bars out.** `projectForDataset` (`tools/bench/restore-checks.ts`) prices the dataset's counts without its 21,770 Daily Bars, though `bytesPerBar` is now measured; the restored usage includes them, so the usage-to-projection ratio reads a few percent high (limit 1.10, D9.5's run 0.24).
- **T11.36 audit: `PriceStrip` (`src/ui/cockpit/replay/price-strip.tsx`) is rendered by nothing since T9AR.10** (older code); the only user of `drawStrip`'s `candles = true` default (T11.29). The Review route's `Provisional` variants (T11.31) are asked for by nothing on the Review; kept because I11.8 pins them.
- **Critic-3 minor observations** (for review after the final gate):
  - W179 shows "H $30.10 L $28.20"; the approved wording is "H 58.40 L 56.90" (no dollar signs), and no word change records it. Screen readers read "H" and "L" as letters.
  - Candles are hard to read at 1280 when the scale runs Stop to Target (a 1–2 px body); the session card and description carry the full Bar.
  - The Replay's hover card leaves out a Bar's high and low (not planned there).
  - The chart caption still says "one Mark per session" while candles are drawn.
  - No Change figure in the Trade page's Marks table while a price is provisional ("—").
  - Provisional figures stay between 16:00 and the session's completion beside "Available while the market is open." (T11.24 case 4).
  - At 1280 the Trade page's W157 line sits at the top of the right column, not above the P&L card.
  - Not D11's: after completion the Open list and Trade page say "Mon Oct 12 close" and "Stale context: $29.00 from Mon Oct 12 close" (a Mark called a close); the option Trade page shows Underlying figures without "$".
- **Critic-4 minor observations:**
  - The Trade page's "Get latest prices" and W157 line come before "Back to Trades" and the page heading, on screen and in reading order.
  - At 320, the Trade page's "Daily limit used up. Resets 9:30 AM." wraps beside the button.
  - The Marks cell "$27.20 at 10:00 AM · provisional" breaks over three lines at 320, leaving "·" alone.
  - Price History at 320: the Bar session's column is off-screen until scrolled, and its cells aren't focusable (high and low reach touch users only through the cell name).
- **Critic-5 minor observations:** a press on a single-Instrument Trade with no quote changes nothing and says nothing (A346: unlabelled); the option Open list at 375 cuts the Entry column until the table is scrolled (the page doesn't scroll sideways).
- **ocr T11.36-D7-B1 (`ca45deec`), Doubtful: the Review's key generation ref updates in a passive effect** (`ReviewView.tsx:127-130`), so an old-key answer between the commit and the flush could pass. The key changes only on Price data, a separate route, so no Review is mounted then.

## Review with the user (2026-12-01)

| Item | Decision |
|---|---|
| ocr T11.3, `startEmulator` has no `error` path | Dropped |
| ocr T11.3, `listen(0)` could return 5175 | Dropped |
| ocr T11.4-B2, a non-numeric time stamp is skipped silently | Dropped |
| ocr T11.7, migration test does not prove no key copy reached the Workspace | Dropped |
| ocr T11.8, `getProviderConfiguration` dereferences `deps.pricing!` | Dropped |
| ocr T11.8-B5, configure race test fallback after 500 turns | Dropped |
| ocr T11.10, recover filter uses the whole set of asked keys | Dropped |
| T11.22, the Price data confirmation has no accessible name | Kept: accessibility, fix before a wide release |
| Critic-1 defect 4, the Replay card's source is a `title` on a non-focusable `div` | Kept: accessibility, fix before a wide release (user rule, 2026-12-01) |
| Critic-4, Price History at 320: Bar session cells aren't focusable | Kept: accessibility, fix before a wide release (user rule, 2026-12-01) |
| T11.23 audit, `AppShell.tsx:539` checks for a missing Price data screen | Fix: always prune dead code |
| T11.36 audit, `PriceStrip` is rendered by nothing | Fix: always prune dead code (user rule, 2026-12-01) |
| T11.36 audit, the Review route's `Provisional` variants are asked for by nothing | Fix: always prune dead code (user rule, 2026-12-01) |
| AppShell, the matching check for a missing Backup screen | Fix: always prune dead code (user, 2026-12-01) |
| Critic-1 defect 2, an overridden Mark's source is missing from the Marks grid's cell title and the Replay's session card | Dropped: "Overridden" belongs only in Price History; the source need not show everywhere a price is used |
| Critic-1 defect 3, two date formats in one Price History row | Fix: both read "Oct 14 5:00 PM" (Manual · saved Oct 14 5:00 PM) |
| ocr T11.6.1, a capacity basis reset keeps engines it did not re-measure | Dropped |
| ocr T11.6.1, nested ternaries in `tools/capacity/measure-page.ts:670-671` | Kept |
| Critic-2, Price data still says "Connected · key saved" after the provider refused the key | Fix: Price data shows the refusal (wording to approve with the fix) |
| Critic-2, W171 "Check it on Price data" is plain text | Fix: make "Price data" a link |
| Critic-2, a Mark with no price from the provider leaves an empty cell with no line above the grid | Kept |
| Critic-2, a day with an override reopens with the grid expanded | Dropped |
| Critic-2, the Restore preview counts Marks but not Daily Bars | Dropped |
| Critic-2 test gap, B11.5's `not.toContain(KEY)` over the gzip backup can't fail | Fix: remove the check (covered by T11.32 and T11.14) |
| Critic-2, Price data at 320 px, Disabled: blank space above "Not connected…" | Kept: accessibility (320 px reflow), fix before a wide release |
| Critic-4, at 320 "Daily limit used up. Resets 9:30 AM." wraps beside the button | Kept: accessibility (320 px reflow), fix before a wide release (user rule, 2026-12-01) |
| Critic-4, the Marks cell "$27.20 at 10:00 AM · provisional" leaves "·" alone at 320 | Kept: accessibility (320 px reflow), fix before a wide release (user rule, 2026-12-01) |
| Critic-2 (not D11's), Price History's Trade P&L shows "$19.00" with no "+" | Fix: show "+$19.00" |
| ocr T11.24, `fetchProvisional` gates on the context's `asOf`, not the live clock | Dropped |
| ocr T11.24, a negative `last` or `mid` would be held as a Provisional Price | Dropped |
| ocr T11.24, `provisional.test.ts` case 4 reads frames before `recover` | Dropped |
| T11.33-F1, the benchmark projection leaves Bars out | Fix: include Daily Bars in the projection |
| Critic-3, W179 shows "$" signs; no word change recorded it | Wording: keep the "$", recorded in word-decisions.md. The screen-reader part ("H", "L" read as letters) Kept: accessibility |
| Critic-3, candles hard to read at 1280 when the scale runs Stop to Target | Kept |
| Critic-3, the Replay's hover card leaves out a Bar's high and low | Dropped |
| Critic-3, the chart caption still says "one Mark per session" | Dropped |
| Critic-3, no Change figure in the Trade page's Marks table while a price is provisional | Fix: show Change against the last Mark while provisional |
| Critic-3, provisional figures stay between 16:00 and completion beside "Available while the market is open." | Dropped |
| Critic-3, at 1280 the Trade page's W157 line sits at the top of the right column, not above the P&L card | Fix: the line directly above the P&L card |
| Critic-4, "Get latest prices" and the W157 line come before "Back to Trades" and the heading | Fix: after the heading, with the item above (also settles the reading order, an accessibility point) |
| Critic-3 (not D11's), a Mark called a close: "Mon Oct 12 close", "Stale context: $29.00 from Mon Oct 12 close" | Kept |
| Critic-3 (not D11's), the option Trade page shows Underlying figures without "$" | Dropped: matches W179 (no "$" on an option Trade's Underlying) |
| Critic-5, a press on a single-Instrument Trade with no quote changes nothing and says nothing | Kept (with the empty-cell item: word both together) |
| Critic-5, the option Open list at 375 cuts the Entry column until the table is scrolled | Dropped |
