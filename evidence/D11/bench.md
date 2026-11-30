# D11 benchmark (decision 114)

Run once after the T11.36 gate closed, alone, on port 4175, in this worktree, at `5a9120c8`, on T11.33's regenerated dataset (generator 10, schema 8). Logs: the session scratchpad's `bench/` folder (not committed).

| Step | Exit | Result |
|---|---|---|
| `npm run build:bench` | 0 | built |
| `npm run bench:generate` | 0 | cached dataset reused (generator 10) |
| `npm run bench:setup` | 0 | 119 s |
| `npm run measure:capacity` | 0 | 123 s |
| `npm run bench:verify-capacity` | 0 | restored usage 277,714,390 = 0.335 × the projection 828,188,781 (limit 1.10); second Restore peak 489,298,441 = 0.515 × M 949,534,724 (limit below 3); usage 1.168 × the baseline 237,712,380 (limit 1.50); required quota 2,848,604,172 = 3 × M, schema 8 |
| `npm run bench:run` | **1** | Open list (200 rows) and first Closed page (50 rows) equal their expected rows; then `compareDueReflections` (`tools/bench-run.ts:283`) timed out after 60 s waiting for the region "Review status", which D9.5 removed. The same failure as D9.5's Q18, recorded then as tech debt (`evidence/D95/tech-debt.md`). No Review-open figure was measured (AC-PERF-001, A326). |

**Result: failed** (the benchmark tool, not a budget). Per decision 114, no fix was started; asked of the user as Q8.

Note: the restored usage, 277,714,390, is 16.8% above the 237,712,380 measured on the same dataset at T11.33 (1.168 × the baseline, limit 1.50). The dataset and its digest are unchanged; the code differs by Part B's later tasks and the gate's fixes, none of which changes stored records, so this is likely the engine's usage estimate varying between runs.
