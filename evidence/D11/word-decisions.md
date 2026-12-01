# D11 word decisions

Word-only changes (decision 122): no decision number, revision or tag.

| Date | Where | Before | After | Why |
|---|---|---|---|---|
| 2026-11-28 | Breakdown P185, a fetched Mark's source | "Marketdata.app · fetched Oct 14 4:16 PM" | "Pricing provider · fetched Oct 14 4:16 PM" | P185 quoted the pre-approval wording; W167 as approved (the user: screen words name no provider). |
| 2026-11-29 | W167 and P185, a fetched Mark's source (Marks grid cell title, Price History, Replay session card, Mark editor) | "Pricing provider · fetched Oct 14 4:16 PM" | "Pricing provider · close of Oct 14" | Q5 (b), the user: the time shown is the session's close (`observedAt`), not the fetch, so the words say so. Critic-1 defect 1. |
| 2026-11-29 | W181, W182, W183, W184, W185 (new), the Price data page | none (T11.16 wrote them) | "Price data changed elsewhere. This is how it stands now."; "The key was not saved."; "The key was not removed."; "Enter your API key."; "This pricing provider is not installed." | Q4 (a), the user approved them as written; Disconnect stays shown only while a key is saved. |
| 2026-12-01 | W179, Price History, a Bar session's Mark cell (hover text and screen-reader label) | "H 58.40 L 56.90" | "H $30.10 L $28.20" on a stock Trade's cells; no "$" on an option Trade's Underlying (as T11.29 built it) | The user, D11 tech debt review: keep the "$", matching the cell's own price form. Critic-3 observation. |
| 2026-12-01 | X1 and W33, a Manual Mark's source in Price History | "Manual · saved 2026-10-13 16:40" | "Manual · saved Oct 13 4:40 PM" | The user, D11 tech debt review: one date style in a row, P185's own form (T11.36-D5). |
| 2026-12-01 | W171, the Marks step | "Check it on Price data." (plain text) | the same words, "Price data" a link | The user, D11 tech debt review (T11.36-D8). |
