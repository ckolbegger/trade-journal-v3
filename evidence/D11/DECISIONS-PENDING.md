# D11 decisions pending

## Q1 — When T11.2.5 records the provider (raised by the user, answered 2026-11-28)

**Raised by the user** on 2026-11-28, asking why the recording needed set times. T11.2.5 was to run after 16:30 ET on a trading day (Monday 2026-11-30) with fetches at 16:20 and 16:35, blocking T11.3, T11.4, T11.5, T11.10 and T11.19 until then.

**Answer (the user, 2026-11-28):** "yes, record it now and drop the timed fetches". Recorded as decision 145, plan revision 136. The recording ran the same evening (`provider-check.md`, "Recording of 2026-11-28"). Status: answered.

## Q2 — A contract with no bid (answered 2026-11-28)

T11.2.5 found that the provider sends a contract with no bid as bid 0 and a mid of half the ask. Asked whether to keep U7 (no bid or no ask, no Mark; the trader types it) or save that mid.

**Answer (the user, 2026-11-28):** "keep the plan, no Mark without a bid". U7 and A329 stand; T11.4 treats a bid or ask of 0 (or absent) as none, returns no observation and a `NoQuote` diagnostic. No decision number or revision: it confirms the plan. Status: answered.
