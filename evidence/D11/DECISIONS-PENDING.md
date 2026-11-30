# D11 decisions pending

## Q1 — When T11.2.5 records the provider (raised by the user, answered 2026-11-28)

**Raised by the user** on 2026-11-28, asking why the recording needed set times. T11.2.5 was to run after 16:30 ET on a trading day (Monday 2026-11-30) with fetches at 16:20 and 16:35, blocking T11.3, T11.4, T11.5, T11.10 and T11.19 until then.

**Answer (the user, 2026-11-28):** "yes, record it now and drop the timed fetches". Recorded as decision 145, plan revision 136. The recording ran the same evening (`provider-check.md`, "Recording of 2026-11-28"). Status: answered.

## Q2 — A contract with no bid (answered 2026-11-28)

T11.2.5 found that the provider sends a contract with no bid as bid 0 and a mid of half the ask. Asked whether to keep U7 (no bid or no ask, no Mark; the trader types it) or save that mid.

**Answer (the user, 2026-11-28):** "keep the plan, no Mark without a bid". U7 and A329 stand; T11.4 treats a bid or ask of 0 (or absent) as none, returns no observation and a `NoQuote` diagnostic. No decision number or revision: it confirms the plan. Status: answered.

## Q3 — The storage-size measurement can no longer build its sample journal (asked 2026-11-28)

**Task:** T11.6.1 (paused). **Status:** answered 2026-11-29.

**Plainly:** the app works out how much device storage a mature journal needs by building a large sample journal (the measurement profile, decision 18) and weighing it; at schema 8 that figure must be measured again. The tool that builds the sample can't finish any more, because D9.5 changed the rules it relies on: a sale can no longer decline its reflection, a Close Review is always deferred and owed later, and a Hold on a Trade whose Plan no longer holds owes a reason. The sample's recipe still asks for about 16,000 Close Reviews completed at the sale and 3,700 declined at the sale, and 15,000 sale reflections declined, which the app now refuses.

**Options:**
- **(a) Update the recipe to today's rules (recommended).** Same number of Trades, sales and Close Reviews; the Close Reviews are all owed at the sale and then answered, declined or left outstanding in the same proportions; sale reflections are completed, with a departure reason where the sale leaves the Plan; Holds that need a reason get one. About 100 lines in the measuring tool (`tools/capacity/`), a note on the profile in the plan, then the measurement (about 20 minutes). The storage figure stays a real measurement. Plan revision.
- **(b) Keep the schema-7 figure and add an estimate** for schema 8's extra empty fields. Quick, but the figure stops being measured and the drift from D9.5's rules stays hidden.
- **(c) Leave it failing until later** (for example the final gate). Every test run until then reports the storage check as failing, which hides a real failure if one appears.

**Recommendation:** (a).

**Meanwhile:** T11.6's own bug fixes, T11.6.2 (the schema 8 test journals, which doesn't depend on this measurement), and every other unblocked task go on; the storage check is recorded as a known failure in each run until T11.6.1 lands.

**Answer (the user, 2026-11-29):** "I accept your recommendations for Q3": option (a). Recorded as decision 146, plan revision 137. T11.6.1 resumes.

## Q4 — Price data page: words the plan didn't give, and Disconnect in Needs Setup (queued 2026-11-29)

**Task:** T11.16 (its words wait on this; the page becomes visible with T11.16-F1). **Status:** answered 2026-11-29.

**Plainly:** the Price data page needed messages the plan's wording table (W161 to W166, W172) doesn't cover, so T11.16 wrote these:
- When the setup changed elsewhere (case 8, the conflict): "Price data changed elsewhere. This is how it stands now."
- When the key was saved in part (the revision landed, the key didn't): "The key was not saved." / "The key was not removed."
- When a save is refused: "Enter your API key." (empty key) and "This pricing provider is not installed."

And in Needs Setup with no key on this device the page offers only "Save key" (case 4); "Disconnect" shows whenever a key is saved (T11.16-B2). A trader in Needs Setup who wants to stop has no "Disconnect" until they save a key.

**Options:**
- **(a) Approve the words as written, and keep Disconnect only while a key is saved (recommended).** Needs Setup already means "no key on this device", so Disconnect there would only change the label from Needs Setup to Not connected.
- **(b) Approve the words, and add Disconnect in Needs Setup too.**
- **(c) Give different words.**

**Recommendation:** (a).

**Answer (the user, 2026-11-29):** "I accept your recommendations for … Q4": option (a). Word-only (decision 122): W181, W182, W183, W184 and W185 added to the wording table, recorded in `word-decisions.md`. Disconnect stays shown only while a key is saved, as built (no change).

## Q5 — "Pricing provider · fetched <time>" shows the close, not the fetch (critic-1 defect 1, asked 2026-11-29)

**Task:** T11.23, the Part A gate (paused); every Part B task waits on it. **Status:** answered 2026-11-29.

**Plainly:** a fetched Mark's source reads "Pricing provider · fetched Oct 12 4:00 PM", where 4:00 PM is the session's close, not when the app fetched it (the Review fetched it on Oct 13 at 4:40 PM). The approved wording W167 is "Pricing provider · fetched Oct 14 4:16 PM", an example time after the close, so it reads as the fetch time; but the plan's figure source is `observedAt`, which A332 sets to the close instant for a daily candle (an option quote's stamp is the close too). The words show in four places: the Marks grid's cell title, Price History, the Replay's session card and the Mark editor. The specs separate the two times ("Observation time states when evidence was observed; save time … record durable provenance", `specs/design/market-data.md`).

**Options:**
- **(a) Keep the words, show the fetch time (`savedAt`) (recommended).** "Pricing provider · fetched Oct 13 4:40 PM". Matches W167's example and "fetched". One bug task (T11.23-B1), a full run, then critic-2.
- **(b) Keep the close time, change the words** to say it, e.g. "Pricing provider · close of Oct 12". New words; a word-only decision; same bug task, run and critic-2.
- **(c) Keep it as is.** The critic's moderate defect stays open; per the gate rule it would need your approval to close the gate with it.

**Recommendation:** (a).

**Answer (the user, 2026-11-29):** "Q5 - (b)". Keep the close time and change the words: W167 becomes "Pricing provider · close of Oct 14" (date only, from `observedAt`). Word-only (decision 122), recorded in `word-decisions.md`. Bug task T11.23-B1 changes the four places, then a quick run, a full run and critic-2.

## Q6 — Critic-4 found a high defect at the final gate (T11.36), answered

Critic-4 (`evidence/D11/critic-4.md`) failed C11.5: after "Get latest prices", the Trade page's Conditions meter keeps the Mark-based P&L (−$101.00, "50% of the way to the Stop") beside a list that says the Stop is breached at −$251.00. The handoff stops the run on a high defect. Recommendation: fix it as T11.36-B3 (a failing test first; the meter takes the provisional valuation as the rest of the page does), then one full run and critic-5, the third and last critic for this gate.

**Answer (user, 2026-11-30):** "Please do" — fix as T11.36-B3, then one full run and critic-5.

## Q7 — The third critic (critic-5) left two moderate defects at the final gate, answered

`evidence/D11/critic-5.md`. No critic remains for this gate.
1. After a press, with an earlier Mark missing, the Trade page's "Needs you" names today (Tue Oct 13, still open) as missing instead of the real day (Mon Oct 12).
2. The Open list's single "Prices at … · provisional" line takes the oldest time across all rows: a row valued from a later price sits under an earlier time, and an unpriced row looks provisional. Rows' accessible names don't say "provisional". The plan (T11.26) chose one line; the specs label each figure with its prices' time.

**Answer (user, 2026-11-30):** "Yes, please go ahead with B5 and B6". B5: the missing-Mark date comes from the Mark history, never from the provisional prices. B6: the one line counts only provisional rows, with the latest of their times; each provisional row carries a short "provisional" word, in its accessible name too. Then one full run; no fourth critic.

## Q8 — The benchmark's last step still looks for the old Review page, answered

`evidence/D11/bench.md`. Every capacity step passed its limits. `bench:run` failed exactly as at D9.5 (Q18): `tools/bench-run.ts` waits for the "Review status" block D9.5 removed, so the Review-open time (AC-PERF-001) is not measured. The tag waits for the answer (decision 114).
1. Follow-on T11.36-F2 (tools only): `bench-run.ts` reads the new Review page for its due-reflection comparison and Review-open timing; then one more benchmark run.
2. Keep it as tech debt (it is already there from D9.5) and tag without a Review-open measurement.

**Answer (user, 2026-11-30):** "Option 1, fix the benchmark script now". T11.36-F2, then one more benchmark run.
