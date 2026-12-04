# New screen words (D11)

Words a task chose that the approved list (W157 to W180) does not hold. Offline and failure words are screen words: they say "pricing provider" or nothing about it, never a provider's name.

| Where | Words | Why |
|---|---|---|
| T11.26 Open list, the button while the device is offline | "Offline. Prices need a connection." | A341 leaves the offline words to the task; W174 and W175 do not fit (the market is open and a provider is connected). |
| T11.27 Trade page, after a press whose re-read of the page failed | "Couldn't refresh the page. These are the earlier figures." | The same screen state as T11.26's, for the page (A341 leaves the words to the task). |
| T11.26 Open list, after a press whose re-read of the list failed | "Couldn't refresh the list. These are the earlier figures." | The task's screen states: a failed re-read keeps the last figures and says so. Same plain form as W176. |
| Replay session card, a Bar session's row (T11.29) | "BREN Bar" · "Open $57.10 · High $58.40 · Low $56.90 · Close $57.80" | The data table's open, high, low and close (T11.29 case 2); "$" kept by the Replay's rule (W58). |
| Replay chart, a candle's accessible description (T11.29) | "Candle · Open $57.10 · High $58.40 · Low $56.90 · Close $57.80" | T11.29 case 3. |
| T11.36-B2 Trade page, Needs you, a Stop or Target crossed on a Provisional Price | Before: "Stop breached: ABC's Mark is $27.50, at or below $28.00". After: "Stop breached: ABC's price is $27.50 at 9:59 AM · provisional, at or below $28.00" (an option: "the option's price is $3.70 at 9:59 AM · provisional, at or above $3.60") | The glossary says a Provisional Price is never a Mark, and the UI contract labels every figure worked out from one provisional. W157's "at 9:59 AM · provisional" is reused. The Mark-based sentence is unchanged. The Open list shows only the "Stop breached" badge, with no price, so it needed no change. The specs win over the plan's B11.7 text. |
| T11.36-B6 Open list, a row valued from Provisional Prices | Before: the row's figure alone ("−$251.00 · −1.26R"), under one line "Prices at 9:58 AM · provisional" that took the oldest time of the provisional rows. After: "−$251.00 · −1.26R · provisional" on each provisional row (a row with no price says nothing), and the line takes the latest time of the provisional rows | The specs label each figure valued from a price as provisional (critic-5 defect 2, Q7). The word is W157's own "provisional"; the line keeps W157's form. |

## Proposed after the tech debt review (2026-12-01), for the user's wording review

| Where | Words | Task |
|---|---|---|
| Price data, the status while the pricing provider has refused the key (until reload) | "Connected · the pricing provider refused this key" (in place of "Connected · key saved") | T11.36-D7 |
| Trade page Marks table, Change while today's price is provisional | the table's existing signed figure, e.g. "+$4.80" (no new words) | T11.36-D11 |

Reviewed with the user on 2026-12-03: every word above is decided; the outcomes are in `word-decisions.md`.
