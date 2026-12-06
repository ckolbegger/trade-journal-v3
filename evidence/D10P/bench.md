# D10P benchmark (decision 114)

## Run of record: passed

After the gate closed (critic-1, no defects), one run, alone, on port 4175, in this worktree, at `27e4dc96`, on the cached dataset (generator 10, schema 8). Full report: `evidence/D10P/bench-run.md` (written by `npm run bench:run -- --out evidence/D10P/bench-run.md`). Logs: the session scratchpad's `bench/` folder (not committed).

| Step | Exit | Result |
|---|---|---|
| `npm run build:bench` | 0 | built |
| `npm run bench:generate` | 0 | cached dataset reused (generator 10, schema 8, 22,922,271 bytes) |
| `npm run bench:setup` | 0 | 105 s (prepare 96.6 s, apply 6.4 s; 0 issues, 0 repairs) |
| `npm run measure:capacity` | 0 | 116 s |
| `npm run bench:verify-capacity` | 0 | restored usage 249,095,907 = 0.299 × the projection 834,176,684 (limit 1.10); second Restore peak 471,757,870 = 0.497 × M 949,534,724 (limit below 3); usage 1.048 × the baseline 237,712,380 (limit 1.50); required quota 2,848,604,172 = 3 × M, schema 8 |
| `npm run bench:run -- --out evidence/D10P/bench-run.md` | 0 | cold start p95 254.4 ms (budget 2,500); warm switch p95 143.8 ms (budget 1,500); every equality check holds (Open list 200 rows before, after and in each of the 30 cold starts; first Closed page 50; due reflections 487 with 99 Close Reviews; walk 200 and owed group 99; the settlement family). Disclosed, not gated: open the first card median 658.1 ms (p95 672.5); Save Marks on the Marks step median 438.0 ms; warm Action saves 268.6–319.2 ms; cold Action saves 271.3–325.2 ms; one export 23.5 s, one verification 13.8 s. |

**Result: passed.** Every command exits 0 and every budget and limit holds.

**Against D11** (`evidence/D11/bench.md`, at `99a605cd`, same dataset): cold p95 254.4 ms (D11 254.7), warm p95 143.8 ms (D11 140.9); open the first card median 658.1 ms (D11 668.3); Save Marks median 438.0 ms (D11 420.7); restored usage 0.299 × the projection (D11 0.291), 1.048 × the baseline (D11 1.015). The benchmark's profile is Mark-only, so the held reading's extra date of Marks (P194) is read only where a row is past an expiration whose session is not the session before; the Open list's 200 rows and the walk are equal to the expected ones.

Note: the first attempt's `bench:generate` was reported as exit 1 in 0 s with no log written. The command never ran: the session's script had ended before it, so the shell call was refused. Nothing was measured. The run above ran all six steps from the start.
