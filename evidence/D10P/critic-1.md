# D10P critic-1 report

## 1. Header

- **Date and time:** Sat Dec 5 2026, about 19:44 to 20:08 EST.
- **Commit:** `61dd7a32` on branch `claude-opus-5.5`.
- **Versions:** Node v26.12.0; Chromium 153.0.8010.12 (Playwright `channel: 'chromium'`).
- **Servers:**
  - `npm run build:faults`, then served with `vite preview --outDir dist-faults --port 5175 --strictPort`.
  - Every run went through `.claude/scripts/with-browser-lock.sh`.
  - Ports 5175, 9341 and 9342 were free before the session and are free after it. Every preview server and every `startEmulator({ token: KEY })` instance was stopped.
- **Comparison build:** to check that groups 1 to 3 left other screens as they were, I also built the tag `claude-opus-5.5-d11`. I extracted it with `git archive` into `test-results/critic-d10p-1/d11src/` (git-ignored, `DEV_PORT=5175` passed as an environment variable, `.env.local` never opened) and ran the same scripts against it on port 5175, under the lock.
- **Files:** no tracked file was edited and nothing was committed. `git status` shows only ` M evidence/D10P/structural.md`, which was already modified before this session.
- **Where things are:** scripts, logs, extracted texts and screenshots are in `/Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5/test-results/critic-d10p-1/`.
- **Helpers:** every support helper I used worked from a plain Node script. Saved setups were built through `profileAt(dir)` and copied per width.

## 2. Results

| Flow | Result | Key observations (1280, 375 and 320 wide unless noted) |
|---|---|---|
| **1. Since line and Changes, D11's book** (ABC Mon Mark 29.00; Provisional Price 27.50) | PASS | **Tue 10:00 before the press:** "−$101.00", no since line, Change "—". **After "Get latest prices":** "−$251.00" over "−$150.00 since Mon Oct 12". Marks table "$27.50 at 9:40 AM · provisional / $29.00 / −$1.50". Meter: "…Down from −$101.00 on Mon Oct 12.", with its tick. Labelled by "Prices at 9:40 AM · provisional". Focus stays on the button. **16:20:** button disabled ("Available while the market is open."), "−$101.00", no line, nothing provisional. **16:40:** "Mark missing: ABC, Tue Oct 13", no line. **Tue Marks saved (ABC 28.50):** "−$151.00" over "−$50.00 since Mon Oct 12", Change −$0.50. **Wed 10:00 provisional (29.00):** "+$50.00 since Tue Oct 13". **Wed Marks saved:** "+$100.00 since Tue Oct 13". No sideways scroll anywhere. |
| **1b. A Trade whose session before has no Mark** (DEF: Tue Mark acknowledged unavailable) | PASS | **Wed 10:00 provisional:** "$99.00", no since line, no tick, Change "—". **Wed Marks saved:** "$149.00", no line, no tick ("P&amp;L +$149.00, 25% of the way to the Target. …" with no "Up/Down from"), Change "—". The Open row has no tick either. For comparison, the D11 build showed "+$50.00 since Mon Oct 12" here, so this is the intended Q19 change. |
| **2. Open list order and note** (DEF Provisional Price 37.50) | PASS | **Before the press:** ABC &gt; DEF under "In the Review's order". **After:** DEF &gt; ABC. DEF reads "P&amp;L −$251.00 · −1.26R · provisional" with "Stop breached", ABC "−$81.00 · −0.41R · provisional". The note is W186, "In the Review's order, at the latest prices". **16:20 and 16:40:** ABC &gt; DEF under W52. **Tue Marks saved (DEF 37.50):** DEF &gt; ABC under W52. **Review after the press:** cards unchanged and Mark-based, with no "provisional" text. |
| **3. MNO puts while settlement is due, at Friday's Marks** | PASS | **Fri 11:00 provisional:** meter "P&amp;L +$238.70, 96% of the way to the Target…" under "Prices at 10:40 AM · provisional". No Settlement Due panel at 16:20. **Fri 16:40:** the Settlement Due panel shows, beside the empty track "Mark missing: MNO Nov 20 $45 Put, Fri Nov 20 Stop −$351.30, Target +$248.70.". **After Friday's Marks are saved (put $0.00, MNO 46.00):** Detail's meter name and title read "P&amp;L +$248.70, past the Target by $0.00. Stop −$351.30, Target +$248.70.", with no visible text, beside the panel. The Open row's meter has the same name. Axe passes. No sideways scroll. |
| **4. Held reading, Mon Nov 23 17:00 and Tue Nov 24 after the close, then recording the Expiration** | PASS | On both days, Detail, the Open row and the Review card each name the meter "P&amp;L +$248.70, past the Target by $0.00. Stop −$351.30, Target +$248.70. At expiration, Fri Nov 20.", with no tick. The P&amp;L reads "Settlement Due: MNO Nov 20 $45 Put". Axe passes on all three screens. The D11 build showed "Settlement Due: … Session before +$248.70 on Fri Nov 20." with a tick here, so the change is the intended one. **Record expiration from Detail:** focus moves to the "Expiration recorded" heading; Realized "+$248.70", "+0.69R". The Closed Detail has no meter; the Open list reads "No open trades."; the Closed list row reads "Closed via expiration · Fully held to expiration". |
| **5. Groups 1 to 3 left every other screen as it was** (texts at 1280 compared with the D11 build) | PASS | Identical text: Trade Detail in every drawer, with the Replay's Plan column, for Planned (PLN), Open stock (AXIO, PLN), Open option (BREN, CORV, DALE), Closed (AXIO) and an incoherent Trade (XYZ, "Facts can't be replayed"). Identical: the entry, option entry ("Buy to open 1 CORV Nov 20 $80 Put @ $5.50"), partial-exit, closing-exit and Expiration receipts; the Review cards, including the owed reflection "Buy to open 1 CORV Nov 20 $80 Put @ $5.50", the Closed card "How it ended: sold all 200 shares, Fri Nov 13. Target Reached." and the expiration line "Expiration Fri Nov 20 · 5 sessions · with DALE at $53.70 then: −$1,353.00". Expected differences only: Restore's repair line now reads "XYZ (Long 60 shares @ $50.10): lifecycle recorded Planned, facts say Open. It will be corrected." (D11: "Long 100 shares @ $50.00"), which is O2 (a); the Planned list row of that Trade follows its facts (A370). Restore's preview at 320 wide has no sideways scroll. |

## 3. Overall: PASS

**Defects:** none. Every pass condition held at all three widths. Every difference from the D11 build is one of the four planned changes, O2 (a), or A370.

## 4. Minor observations

Each of the first three was checked against the D11 build and looks the same there, so none comes from this prefactor.

1. **Wrongly dated note under the Marks table.** At Wed 10:00, while DEF is valued from a Provisional Price, the note reads "Mark acknowledged unavailable for DEF on Wed Oct 14: your acknowledgment, not a price". The acknowledgment was for Tue Oct 13. It looks like the note takes the valuation date, not the date that was acknowledged.
2. **DEF's Open row repeats its figure** at Wed 10:00 provisional: "+$99.00 · +0.50R Mon Oct 12 close +$99.00 · +0.50R · provisional". "· provisional" ends up after the dated Mark figure, and the row says "close" for a Mark.
3. **Order of tied journal cards changes between runs.** In the Replay's newest session, a closing sale's Position Change Reflection and its owed Close Review share the same time (11:00). Their order changed from one run to another, on both builds.
4. **Settlement Due panel beside a P&amp;L figure.** On Fri 16:40 after the Marks are saved, and on Sat Nov 21, Detail shows the panel while the P&amp;L reads "$248.70". On Fri 16:40 before the Marks are saved, the P&amp;L reads "Settlement Due: …". This was not compared with the D11 build; on that build, Detail at Mon Nov 23 and Tue Nov 24 reads "Settlement Due: …" as it does now.
5. **The "Prices at" line** reads "Prices at 9:40 AM · provisional" when ABC's price was observed at 9:35 and DEF's at 9:40. It shows the latest of the rows' times.
6. **Not run:**
   - T10P.19's case for an Open row whose Trade held nothing at the earlier close.
   - Axe on the since-line and Open-order screens; axe ran only on the meter flows (3 and 4).
   - `expectSignedFiguresWhole`; I checked the 320-wide screenshots by eye instead.
