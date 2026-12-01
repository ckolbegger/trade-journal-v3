# D11 benchmark (decision 114)

## Run of record: passed

After the user's answer to Q8 (fix the benchmark script now: T11.36-F2, T11.36-F3, T11.36-F2-B1), one more run, alone, on port 4175, in this worktree, at `99a605cd`, on T11.33's regenerated dataset (generator 10, schema 8). Full report: `evidence/D11/bench-run.md` (written by `npm run bench:run -- --out evidence/D11/bench-run.md`). Logs: the session scratchpad's `bench/` folder (not committed).

| Step | Exit | Result |
|---|---|---|
| `npm run build:bench` | 0 | built |
| `npm run bench:generate` | 0 | cached dataset reused (generator 10) |
| `npm run bench:setup` | 0 | 108 s |
| `npm run measure:capacity` | 0 | 115 s |
| `npm run bench:verify-capacity` | 0 | restored usage 241,274,942 = 0.291 × the projection 828,188,781 (limit 1.10); second Restore peak 494,085,467 = 0.520 × M 949,534,724 (limit below 3); usage 1.015 × the baseline 237,712,380 (limit 1.50); required quota 2,848,604,172 = 3 × M, schema 8 |
| `npm run bench:run -- --out evidence/D11/bench-run.md` | 0 | cold start p95 254.7 ms (budget 2,500); warm switch p95 140.9 ms (budget 1,500); every equality check holds (Open list 200 rows, first Closed page 50, due reflections 487 with 99 Close Reviews on 243 Trades, walk 200 and owed group 99, settlement 4). Disclosed, not gated: open the first card median 668.3 ms (p95 684.8); Save Marks on the Marks step median 420.7 ms; warm Action saves 276.6–330.3 ms; cold Action saves 262.5–307.2 ms; one export 23.2 s, one verification 13.5 s. |

**Result: passed.** Every command exits 0 and every budget and limit holds.

Note: the first run's restored usage (277.7 MB, below) and this run's (241.3 MB) on the same dataset differ by 15%; T11.33's measurement was 237.7 MB. No stored record changed between them, so this is the engine's usage estimate varying between runs; every run is within its limits.

## First run (history): failed

At `5a9120c8`, after the T11.36 gate closed. Capacity steps passed (restored usage 277,714,390 = 0.335 × the projection; second Restore peak 0.515 × M; 1.168 × the baseline). `bench:run` exit 1: `compareDueReflections` (`tools/bench-run.ts:283`) waited 60 s for the "Review status" region D9.5 removed, the same failure as D9.5's Q18. Asked of the user as Q8.

Note (2026-12-01): T11.36-D10 (`03bab9cb`) made the projection count the dataset's 21,770 Daily Bars. The ratios above were taken before it, so the usage-to-projection ratio here reads a few percent higher than a run after it would. The benchmark was not rerun.
