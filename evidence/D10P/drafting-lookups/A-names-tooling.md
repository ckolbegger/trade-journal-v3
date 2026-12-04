# Lookup A: the D10 prefactor's names against the project tooling

Run 2026-12-04 on branch claude-opus-5.5, HEAD 0f3db764 (no code change since tag claude-opus-5.5-d11). Read-only: `git status --porcelain` printed nothing before and after. Scratch fixtures only under /private/tmp/claude-501/s/295736308739/scratchpad/lookups/tmp/.

## Summary table (question 1)

| Script | How it maps a task ID / deliverable | T10P.n / D10P | Verdict |
|---|---|---|---|
| `.claude/scripts/tdd.sh` | :9-10 regex `^T([0-9]+)([A-Z][A-Z0-9]*)?\.` then `evidence/D%02d%s/tdd-log.md`; per-task file `evidence/D10P/tdd-log/<task>.md` (:12) | T10P.1, T10P.3-B1, T10P.12-F1, T10P.4-D1 all -> evidence/D10P (tested below) | Works as is (evidence/D10P/tdd-log.md must exist first, :11) |
| `.claude/scripts/ocr-record.sh` | :21-23 same regex, `printf 'evidence/D%02d%s'`; :52 `##` heading for a task, `###` for an ID with a hyphen | all four forms -> evidence/D10P; sub-tasks get `###` | Works as is (evidence/D10P/ must exist, :24) |
| `.claude/scripts/full-suite.sh` | :51-57 `current_folder`: `^D0*([0-9]+)([A-Za-z0-9]*)$` -> `e2e/d<n><suffix lower>` | `--current-folder evidence/D10P` prints `e2e/d10p` | Works as is; the full tier needs the package.json change (question 3) |
| `.claude/scripts/run-complete.sh` | :14-21 reads only `<evidence-dir>/suite-runs/<label>-*.txt`; no ID parsing | n/a | Works as is |
| `.claude/scripts/acceptance-commands.sh` | :9-13 takes the breakdown path as an argument (any name); :63-98 recognises `npm run test:integration -- <filter>`, literal `npm run test:e2e[:1-4]`, `npx playwright test <args>` | path-based; `npm run test:integration -- d10p` and `npx playwright test e2e/d10p` are recognised forms | Works as is (a `test:e2e:5` would NOT be recognised: :71 lists :1..:4 literally) |
| `.claude/scripts/it-titles.sh` | no task or deliverable ID; lists Vitest cases under a dir | n/a | Works as is |
| `.claude/scripts/progress-sync.sh` | :22-27 breakdown = first `plan/$d-*.md` (not `*handoff.md`) holding a Progress table; :40 commit ID regex `^T[0-9][0-9A-Z]*(\.[0-9]+)+(-[A-Z][0-9]+)*`; :56 prefix `^T[0-9][0-9A-Z]*\.` | IDs parse (T10P.1, T10P.3-B1, T10P.12-F1, T10P.4-D1, prefix `T10P.`). But `progress-sync.sh D10P` globs `plan/D10P-*.md` and does NOT find `plan/D10-prefactor-trade-analysis-and-valuation.md` (exit 1) | Needs a change, or a different breakdown file name (below) |
| `.claude/scripts/status.sh` | :17-23 same glob `plan/$d-*.md`; :64-68 decisions file `evidence/$d/`, fallback without hyphen (D09A-R -> D09AR) or dot (D09.5 -> D95) | `status.sh D10P` exits 1 "no breakdown plan/D10P-*.md". `status.sh D10-prefactor` finds the breakdown but reads `evidence/D10-prefactor/DECISIONS-PENDING.md` (the hyphen fallback gives `evidence/D10prefactor`), so open questions in evidence/D10P are silently missed | Needs a change, or a different breakdown file name |
| `.claude/hooks/*` | filter-test-output.sh, guard-shell-writes.sh, side-project-check.sh, summarize-test-log.sh: none parses a task ID or deliverable (grep below) | n/a | Works as is |

### The file-name problem, and a second one it causes for D10 itself

Simulated in a scratch root (STATUS_ROOT) with `plan/D10-prefactor-design.md` (no table), `plan/D10-prefactor-trade-analysis-and-valuation.md` (Progress table, T10P.1), a stand-in D10 breakdown `plan/D10-spreads.md` (T10.1) and `evidence/D10P/DECISIONS-PENDING.md` (Q1):

```
$ STATUS_ROOT=<sim> bash .claude/scripts/status.sh D10P / D10-prefactor / D10; then the breakdown renamed to plan/D10P-trade-analysis-and-valuation.md and D10P, D10 rerun
--- status.sh D10P
status.sh: no breakdown plan/D10P-*.md in /private/tmp/claude-501/s/295736308739/scratchpad/lookups/tmp/sim
--- status.sh D10-prefactor
Open tasks (D10-prefactor):
  T10P.1 | wave — | lane — | Not started | F 0, B 0
Open questions:
  no decisions file (/private/tmp/claude-501/s/295736308739/scratchpad/lookups/tmp/sim/evidence/D10-prefactor/DECISIONS-PENDING.md)
1 open task(s), 0 open question(s)
--- status.sh D10
Open tasks (D10):
  T10P.1 | wave — | lane — | Not started | F 0, B 0
Open questions:
  no decisions file (/private/tmp/claude-501/s/295736308739/scratchpad/lookups/tmp/sim/evidence/D10/DECISIONS-PENDING.md)
1 open task(s), 0 open question(s)
--- with plan/D10P-trade-analysis-and-valuation.md
Open tasks (D10P):
  T10P.1 | wave — | lane — | Not started | F 0, B 0
Open questions:
  Q1. One
1 open task(s), 1 open question(s)
--- status.sh D10
Open tasks (D10):
  T10.1 | wave — | lane — | Not started | F 0, B 0
```

Findings:
- With the planned name, `status.sh D10P` and `progress-sync.sh D10P` cannot find the breakdown.
- `status.sh D10-prefactor` finds it but misses evidence/D10P's questions.
- Later, for D10 itself: `status.sh D10` and `progress-sync.sh D10` glob `plan/D10-*.md` and take the first file (sorted) holding a Progress table, so they read the **prefactor's** breakdown whenever D10's breakdown name sorts after `D10-prefactor-` (any name from "q" on). progress-sync would then try to match D10's T10.n commits against the prefactor's table.
- Precedent: the D7S prefactor (plan/D07S-prefactor-mark-to-market-valuation.md, evidence/D07SP) has the same mismatch today: `status.sh D07SP` exits 1; `status.sh D07S-prefactor` reads the table but looks in `evidence/D07S-prefactor/`. It never mattered because status.sh (2026-11-15, 16d30e61) and progress-sync.sh (2026-11-28, 70a3f214) were written after D7SP closed (2026-11-11, 27970527). `status.sh D07S` picks D7S's file only because "option-" sorts before "prefactor-". D08P avoided all this by naming its breakdown `plan/D08P-trade-detail-cockpit.md` (`status.sh D08P` works).

### Options (recommendation first)

1. **Name the breakdown `plan/D10P-trade-analysis-and-valuation.md`** (D08P's precedent `plan/D08P-trade-detail-cockpit.md`; also D05R, D09A-R, D09R2). Every script then works as is with `D10P`, and `status.sh D10` never sees it. Cost: departs from the path the drafting handoff names (plan/D10-prefactor-drafting-handoff.md:12) and from the D06/D07/D07S `-prefactor-` file names, so it needs the user's say-so.
2. **Keep `plan/D10-prefactor-trade-analysis-and-valuation.md` and change status.sh (:18) and progress-sync.sh (:23)**: when `$d` has the form `D<nn>P` and no `plan/$d-*.md` holds a Progress table, look in `plan/D<nn>-prefactor-*.md` (handoffs excluded); and for a plain `D<nn>`, skip `plan/D<nn>-prefactor-*.md` so D10 never reads the prefactor's table. The decisions file then works unchanged (`evidence/D10P`). Each change needs a status.test.sh / progress-sync.test.sh case, as T95.1 (34f94054) added case 17.
3. Invoke as `status.sh D10-prefactor`: not recommended; needs a third evidence-folder fallback (`D<nn>-prefactor` -> `D<nn>P`) and still leaves the D10 collision.

### Precedent: D9.5's P163 (plan/D09.5-daily-review-redesign.md:63)

```
$ grep -n "P163" plan/D09.5-daily-review-redesign.md | head -30
5:Status: **agreed by the user, 2026-11-22** (plan decision 126, revision 115). The nine questions in section 11 are answered (U13, U14, U15, U16, U17, U18, U19, U20, U21), the spec text in section 11.1 is agreed and made in `specs/`, and the words W82 through W155 are approved. Numbering continued from D9R2: P163, A300 and W82; the next are P175, A328 and W156.
63:| P163 | **Names.** Tasks are `T95.n`, integration cases `I95.n`, browser cases `B95.n`, critic flows `C95.n`. Evidence is under `evidence/D95/`, browser tests under `e2e/d95/`, Node integration under `tests/integration/d95/`. Reason: `tdd.sh` reads `T9.5.1` as D9's task 5 and writes into `evidence/D09`, and `T9.5` is an existing D9 task; `full-suite.sh` cannot map `evidence/D09.5` to a browser folder. `T95.1` maps to `evidence/D95` and `e2e/d95` with no script change. Only `status.sh D09.5` needs teaching (T95.1). Rejected: a letter suffix such as `T9H`, which reads as a rework of D9. |
237:| N3 | `status.sh`'s evidence folder | `.claude/scripts/status.sh`, `status.test.sh` | P163 | T95.1 |
```

What P163 did: it **chose names** (T95.n, I95.n, B95.n, C95.n; evidence/D95, e2e/d95, tests/integration/d95) so tdd.sh and full-suite.sh needed no change (T9.5.1 would have gone to evidence/D09 and collided with D9's T9.5; evidence/D09.5 has no e2e mapping). The only script change was status.sh, made by **T95.1** (commit 34f94054, row N3 at :237): when `evidence/D09.5/` is absent, read the folder of its digits without the leading zero and the dot (`evidence/D95`), plus status.test.sh case 17. The plan-file glob was not touched (plan/D09.5-*.md already matched). Separately, spec-reading-lists.py was taught the tag "D9.5" in 9d447125 (question 2).

```
$ git show --stat --format='%h %s' 34f94054 | head; git show 34f94054 -- .claude/scripts/status.sh
34f94054 T95.1: status.sh D09.5 reads evidence/D95

 .claude/scripts/status.sh      |  4 ++++
 .claude/scripts/status.test.sh | 17 ++++++++++++++++-
 2 files changed, 20 insertions(+), 1 deletion(-)
commit 34f9405419bc7267d3539cdd1fa2c4aa9e65b40c
Author: Chris Kolbegger <chris@kolbegger.com>
Date:   Sun Nov 22 13:17:19 2026 -0500

    T95.1: status.sh D09.5 reads evidence/D95
    
    A deliverable named with a dot reads the evidence folder of its digits without the leading zero and the dot, when the named folder is absent. The hyphen rule is unchanged. New status.test.sh case 17.
    
    Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

diff --git a/.claude/scripts/status.sh b/.claude/scripts/status.sh
index b0dbeded..5c18b457 100755
--- a/.claude/scripts/status.sh
+++ b/.claude/scripts/status.sh
@@ -3,6 +3,8 @@
 # not Done or Withdrawn, or every row with --all (task, wave, lane, status, and how many follow-up F and bug
 # B tasks the Commits cell names; "—" for a Wave or Lane column the table lacks), then every question in evidence/<Dnn>/DECISIONS-PENDING.md without an answer, then the counts.
 # For a name with a hyphen (D09A-R) the folder without it (evidence/D09AR) is read when the named one is absent.
+# For a name with a dot (D09.5) the folder of its digits without the leading zero and the dot (evidence/D95) is read
+# when the named one is absent.
 # A "**Answer" line answers the question whose section it sits in; a "**Qn answer" line answers Qn.
 # STATUS_ROOT overrides the repository root (used by the tests). Writes no file.
 # A missing breakdown or Progress table exits 1 naming the file; a missing decisions file prints
@@ -62,6 +64,8 @@ else echo "  none"; fi
 dec="$root/evidence/$d/DECISIONS-PENDING.md"
 # A deliverable named with a hyphen (D09A-R) keeps its evidence in the folder without it (D09AR).
 [[ -f $dec || $d != *-* ]] || { alt="$root/evidence/${d//-/}/DECISIONS-PENDING.md"; [[ -f $alt ]] && dec=$alt; }
+# A deliverable named with a dot (D09.5) keeps its evidence in the folder of its digits, no leading zero (D95).
+if [[ ! -f $dec && $d == *.* ]]; then alt=${d//./}; alt="$root/evidence/${alt/#D0/D}/DECISIONS-PENDING.md"; [[ -f $alt ]] && dec=$alt; fi
 nq=0
 echo "Open questions:"
 if [[ ! -f $dec ]]; then
```

### Commands and outputs (question 1)

Scripts read in full (`cat -n`): status.sh (89 lines), ocr-record.sh (65), full-suite.sh (186), acceptance-commands.sh (122), tdd.sh (27), progress-sync.sh (92), run-complete.sh (35), it-titles.sh (40), spec-reading-lists.py (64); hooks grepped. Key lines:
- status.sh:17-23 `for f in "$root"/plan/"$d"-*.md; do [[ $f == *handoff.md ]] && continue ... done`; :64-68 decisions-file fallbacks.
- progress-sync.sh:22-27 same glob; :40 `match(rest, /^T[0-9][0-9A-Z]*(\.[0-9]+)+(-[A-Z][0-9]+)*/)`; :56 `match(t, /^T[0-9][0-9A-Z]*\./)`.
- tdd.sh:9 `'^T([0-9]+)([A-Z][A-Z0-9]*)?\.'`; :10 `printf 'evidence/D%02d%s/tdd-log.md'`.
- ocr-record.sh:21 `^T([0-9]+)([A-Z][A-Z0-9]*)?\.[0-9]`; :23 `printf 'evidence/D%02d%s'`.
- full-suite.sh:51-57 `[[ "$name" =~ ^D0*([0-9]+)([A-Za-z0-9]*)$ ]]` -> `e2e/d<n><suffix lowercased>`.

```
$ TMPDIR=<scratch> bash .claude/scripts/status.sh D07SP 2>&1 | head -5
status.sh: no breakdown plan/D07SP-*.md in /Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5
[exit ]
```

```
$ TMPDIR=<scratch> bash .claude/scripts/progress-sync.sh D07SP 2>&1 | tail -3
progress-sync.sh: no breakdown with a Progress table, plan/D07SP-*.md in /Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5
[exit ]
```

```
$ TMPDIR=<scratch> bash .claude/scripts/status.sh D07S-prefactor 2>&1 | head -5
Open tasks (D07S-prefactor):
  none
Open questions:
  no decisions file (/Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5/evidence/D07S-prefactor/DECISIONS-PENDING.md)
0 open task(s), 0 open question(s)
[exit ]
```

```
$ TMPDIR=<scratch> bash .claude/scripts/progress-sync.sh D07S-prefactor 2>&1 | tail -3
T7SP.14: add `ab8d771d`
T7SP.15: add `27970527`
(dry run: --write adds these)
[exit ]
```

```
$ TMPDIR=<scratch> bash .claude/scripts/status.sh D07S 2>&1 | head -5
Open tasks (D07S):
  none
Open questions:
  no decisions file (/Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5/evidence/D07S/DECISIONS-PENDING.md)
0 open task(s), 0 open question(s)
[exit ]
```

```
$ TMPDIR=<scratch> bash .claude/scripts/progress-sync.sh D07S 2>&1 | tail -3
T7S.14: add `3449773c`, `4cd9101c`
T7S.17: add `795159cd`
(dry run: --write adds these)
[exit ]
```

```
$ TMPDIR=<scratch> bash .claude/scripts/status.sh D08P 2>&1 | head -5
Open tasks (D08P):
  T8P.23 | wave 2 | lane — | In progress: critic-1 at `05ca870f` (FAIL, B1–B8 done, `d15649d1` to `dc4aff42`); merge run 11; critic-2 at `b11aa7ab` (FAIL, revisions 97 and 98, B9–B13 and B13-B1 done, `61a27c87` to `0a146e03`); merge run 12; critic-3 at `0d251d22` (FAIL, revision 99); B14 `49cb92bf`, B14-B1 `c48ec4e3`. **Done**: the checkpoint closes under revision 99 | F 0, B 1
Open questions:
  no decisions file (/Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5/evidence/D08P/DECISIONS-PENDING.md)
1 open task(s), 0 open question(s)
[exit ]
```

```
$ TMPDIR=<scratch> bash .claude/scripts/progress-sync.sh D08P 2>&1 | tail -3
T8P.25: add `d76e506b`
T8P.26: add `ec4c4501`, `5ba87fb1`, `1628b0c8`; B1 `d0c8d373`, `582602ce`; B5 `55d0cf59`
(dry run: --write adds these)
[exit ]
```

```
$ TMPDIR=<scratch> bash .claude/scripts/status.sh D09.5 2>&1 | head -5
Open tasks (D09.5):
  none
Open questions:
  none
0 open task(s), 0 open question(s)
[exit ]
```

```
$ TMPDIR=<scratch> bash .claude/scripts/progress-sync.sh D09.5 2>&1 | tail -3
nothing to add
[exit ]
```

```
$ TMPDIR=<scratch> bash .claude/scripts/status.sh D09A-R 2>&1 | head -5
Open tasks (D09A-R):
  none
Open questions:
  none
0 open task(s), 0 open question(s)
[exit ]
```

```
$ TMPDIR=<scratch> bash .claude/scripts/progress-sync.sh D09A-R 2>&1 | tail -3
T9AR.15: add D1 `93dbec7e`; D1-S1 `b8351ccb`
T9AR.23: add S1 `a4ed6c9d`
(dry run: --write adds these)
[exit ]
```

```
$ TMPDIR=<scratch> bash .claude/scripts/status.sh D09R2 2>&1 | head -5
Open tasks (D09R2):
  none
Open questions:
  none
0 open task(s), 0 open question(s)
[exit ]
```

```
$ TMPDIR=<scratch> bash .claude/scripts/progress-sync.sh D09R2 2>&1 | tail -3
nothing to add
[exit ]
```

```
$ TMPDIR=<scratch> bash .claude/scripts/status.sh D10P 2>&1 | head -5
status.sh: no breakdown plan/D10P-*.md in /Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5
[exit ]
```

```
$ TMPDIR=<scratch> bash .claude/scripts/progress-sync.sh D10P 2>&1 | tail -3
progress-sync.sh: no breakdown with a Progress table, plan/D10P-*.md in /Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5
[exit ]
```

```
$ TMPDIR=<scratch> bash .claude/scripts/status.sh D10-prefactor 2>&1 | head -5
status.sh: no Progress table in /Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5/plan/D10-prefactor-design.md
[exit ]
```

```
$ TMPDIR=<scratch> bash .claude/scripts/progress-sync.sh D10-prefactor 2>&1 | tail -3
progress-sync.sh: no breakdown with a Progress table, plan/D10-prefactor-*.md in /Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5
[exit ]
```

```
$ TMPDIR=<scratch> bash .claude/scripts/status.sh D10 2>&1 | head -5
status.sh: no Progress table in /Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5/plan/D10-prefactor-design.md
[exit ]
```

```
$ TMPDIR=<scratch> bash .claude/scripts/progress-sync.sh D10 2>&1 | tail -3
progress-sync.sh: no breakdown with a Progress table, plan/D10-*.md in /Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5
[exit ]
```

```
$ for e in evidence/D10P evidence/D07SP evidence/D95 evidence/D09AR evidence/D09R2 evidence/D08P; do bash .claude/scripts/full-suite.sh --current-folder $e; done
e2e/d10p
e2e/d7sp
e2e/d95
e2e/d9ar
e2e/d9r2
e2e/d8p
```

```
$ zsh: tdd.sh:9-10's regex and printf over T10P.1 T10P.3-B1 T10P.12-F1 T10P.4-D1 T7SP.3 T95.6 T9AR.15
T10P.1 -> evidence/D10P
T10P.3-B1 -> evidence/D10P
T10P.12-F1 -> evidence/D10P
T10P.4-D1 -> evidence/D10P
T7SP.3 -> evidence/D07SP
T95.6 -> evidence/D95
T9AR.15 -> evidence/D09AR
```

```
$ bash: ocr-record.sh:21-23 and :52 over T10P.1 T10P.3-B1 T10P.12-F1 T10P.4-D1
T10P.1 -> evidence/D10P (heading ##)
T10P.3-B1 -> evidence/D10P (heading ###)
T10P.12-F1 -> evidence/D10P (heading ###)
T10P.4-D1 -> evidence/D10P (heading ###)
```

```
$ awk: progress-sync.sh:36,40 over "feat(x): T10P.1 a" "fix(x): T10P.3-B1 b" "test(x): T10P.12-F1 c" "feat(x): T10P.4-D1 d"; and :56's prefix over T10P.1
T10P.1
T10P.3-B1
T10P.12-F1
T10P.4-D1
prefix T10P.
```

Note: status.sh's counter (:39-47) counts only F and B follow-ons; a `T10P.4-D1` in a Commits cell counts as neither (as D9AR's D1 today). progress-sync.sh gives `T10P.4-D1` its own row if one exists, else files it under T10P.4 as "D1" (progress-sync.test.sh:6-7, :46-47).

Supported forms in the .test.sh files:
```
$ grep -n -E "D[0-9]{2}[A-Z.-]|T[0-9]+[A-Z]*[0-9]*\.[0-9]|plan/D" .claude/scripts/*.test.sh | head -150

.claude/scripts/ocr-record.test.sh:8:# from the task ID (T5R.1 -> D05R, T2.2 -> D02) and an ID it cannot read is refused; 7 an existing copy with other
.claude/scripts/ocr-record.test.sh:29:  printf '# Structural\n\n## T9.1\n\nNotes one.\n\n### T9.1-B1\n\nNotes B1.\n\n## T9.2\n\nNotes two.\n' >"$t/$1/evidence/$2/structural.md"
.claude/scripts/ocr-record.test.sh:35:  out=$(RECORD_ROOT="$t/one" "$rec" T9.1 "$t/clean.json" 2>&1); code=$?
.claude/scripts/ocr-record.test.sh:37:  cmp -s "$t/clean.json" "$t/one/evidence/D09/ocr/T9.1-12345678.json" || bad "raw file not copied under the head's hash"
.claude/scripts/ocr-record.test.sh:38:  want_text=$(printf '## T9.1\n\nNotes one.\n\nocr of T9.1 (session abcdef01): complete, 3 files, no findings. `evidence/D09/ocr/T9.1-12345678.json`.\n\n### T9.1-B1')
.claude/scripts/ocr-record.test.sh:45:  out=$(RECORD_ROOT="$t/two" "$rec" T9.2 "$t/found.json" 2>&1); code=$?
.claude/scripts/ocr-record.test.sh:48:  RECORD_ROOT="$t/two" "$rec" T9.2 "$t/found.json" "$t/table.md" >/dev/null 2>&1 || bad "run with a table failed"
.claude/scripts/ocr-record.test.sh:49:  want_text=$(printf 'Notes two.\n\nocr of T9.2 (session abcdef01): complete, 3 files, 2 findings. `evidence/D09/ocr/T9.2-12345678.json`.\n\n| Severity | Claim |\n|---|---|\n| high | x |')
.claude/scripts/ocr-record.test.sh:56:  out=$(RECORD_ROOT="$t/three" "$rec" T9.1 "$t/partial.json" 2>&1); code=$?
.claude/scripts/ocr-record.test.sh:58:  out=$(RECORD_ROOT="$t/three" "$rec" T9.1 "$t/failed.json" 2>&1); code=$?
.claude/scripts/ocr-record.test.sh:65:  RECORD_ROOT="$t/four" "$rec" T9.1 "$t/clean4.json" >/dev/null 2>&1
.claude/scripts/ocr-record.test.sh:67:  out=$(RECORD_ROOT="$t/four" "$rec" T9.1 "$t/clean4.json" 2>&1); code=$?
.claude/scripts/ocr-record.test.sh:73:  RECORD_ROOT="$t/five" "$rec" T9.3 "$t/clean5.json" >/dev/null 2>&1 || bad "new task heading run failed"
.claude/scripts/ocr-record.test.sh:74:  RECORD_ROOT="$t/five" "$rec" T9.3-B1 "$t/clean5.json" >/dev/null 2>&1 || bad "new sub-task heading run failed"
.claude/scripts/ocr-record.test.sh:76:  want_text=$(printf 'Notes two.\n\n## T9.3\n\nocr of T9.3 (session abcdef01): complete, 3 files, no findings. `evidence/D09/ocr/T9.3-12345678.json`.\n\n### T9.3-B1\n\nocr of T9.3-B1 ')
.claude/scripts/ocr-record.test.sh:81:  mkdir -p "$t/six/evidence/D05R" "$t/six/evidence/D02"; ocrjson "$t/clean6.json" complete 0 0 $H
.claude/scripts/ocr-record.test.sh:82:  RECORD_ROOT="$t/six" "$rec" T5R.1 "$t/clean6.json" >/dev/null 2>&1 && [[ -f "$t/six/evidence/D05R/ocr/T5R.1-12345678.json" ]] || bad "T5R.1 did not go to D05R"
.claude/scripts/ocr-record.test.sh:83:  RECORD_ROOT="$t/six" "$rec" T2.2-B1 "$t/clean6.json" >/dev/null 2>&1 && [[ -f "$t/six/evidence/D02/ocr/T2.2-B1-12345678.json" ]] || bad "T2.2-B1 did not go to D02"
.claude/scripts/ocr-record.test.sh:90:  mkdir -p "$t/seven/evidence/D09/ocr"; echo other >"$t/seven/evidence/D09/ocr/T9.1-12345678.json"
.claude/scripts/ocr-record.test.sh:91:  out=$(RECORD_ROOT="$t/seven" "$rec" T9.1 "$t/clean7.json" 2>&1); code=$?
.claude/scripts/ocr-record.test.sh:92:  [[ $code == 2 && $out == *"other content"* && $(cat "$t/seven/evidence/D09/ocr/T9.1-12345678.json") == other ]] || bad "existing copy with other content not refused (exit $code): $out"
.claude/scripts/progress-sync.test.sh:6:# dry run changes nothing, and a table under a later heading is left alone; 2 each commit goes to the row with the longest matching ID (T9.10 not to T9.1, a T9.16-D1
.claude/scripts/progress-sync.test.sh:7:# row takes T9.16-D1, T9.17-D1 goes to T9.17, T9.66.5 is its own row); 3 evidence, plan and words commits are not
.claude/scripts/progress-sync.test.sh:24:  { printf '# D99\n\n## 11. Progress\n\n| Task | Level | Status | Commits |\n|---|---|---|---|\n'; printf '%s\n' "$@"; printf '\n## 12. After\n\n| T9.1 | x | y | z |\n'; } >"$d/plan/D99-fixture.md"
.claude/scripts/progress-sync.test.sh:28:row() { grep -m1 "^| $2 |" "$t/$1/plan/D99-fixture.md"; }
.claude/scripts/progress-sync.test.sh:31:  mkrepo one '| T9.1 | Full | Done | |'
.claude/scripts/progress-sync.test.sh:32:  a=$(c one 'feat(x): T9.1 the task'); b=$(c one 'fix(x): T9.1-B1 first fix'); e=$(c one 'test(x): T9.1-F1 follow-on'); f=$(c one 'fix(x): T9.1-B1 again'); g=$(c one 'fix(x): T9.1 more')
.claude/scripts/progress-sync.test.sh:33:  before=$(cat "$t/one/plan/D99-fixture.md")
.claude/scripts/progress-sync.test.sh:35:  [[ $code == 0 && $out == *"T9.1: fill"* && $(cat "$t/one/plan/D99-fixture.md") == "$before" ]] || bad "dry run wrong or changed the file (exit $code): $out"
.claude/scripts/progress-sync.test.sh:37:  [[ $(row one T9.1) == "| T9.1 | Full | Done | \`$a\`, \`$g\`; B1 \`$b\`, \`$f\`; F1 \`$e\` |" ]] || bad "filled cell wrong: $(row one T9.1)"
.claude/scripts/progress-sync.test.sh:38:  [[ $(tail -1 "$t/one/plan/D99-fixture.md") == "| T9.1 | x | y | z |" ]] || bad "a table under a later heading was changed"
.claude/scripts/progress-sync.test.sh:42:  mkrepo two '| T9.1 | Full | Done | |' '| T9.10 | Full | Done | |' '| T9.16 | Full | Done | |' '| T9.16-D1 | Full | Done | |' '| T9.17 | Full | Done | |' '| T9.66 | Full | Done | |' '| T9.66.5 | Full | Done | |'
.claude/scripts/progress-sync.test.sh:43:  a=$(c two 'feat(x): T9.10 ten'); b=$(c two 'feat(x): T9.16-D1 decision'); e=$(c two 'feat(x): T9.17-D1 decision'); f=$(c two 'refactor(x): T9.66.5 item 5'); g=$(c two 'feat(x): T9.1 one')
.claude/scripts/progress-sync.test.sh:45:  [[ $(row two T9.1) == *"| \`$g\` |" && $(row two T9.10) == *"| \`$a\` |" ]] || bad "T9.10 and T9.1 mixed: $(row two T9.1) / $(row two T9.10)"
.claude/scripts/progress-sync.test.sh:46:  [[ $(row two T9.16-D1) == *"| \`$b\` |" && $(row two T9.16) == *"| |" ]] || bad "T9.16-D1 not in its own row: $(row two T9.16-D1) / $(row two T9.16)"
.claude/scripts/progress-sync.test.sh:47:  [[ $(row two T9.17) == *"| D1 \`$e\` |" ]] || bad "T9.17-D1 not in T9.17: $(row two T9.17)"
.claude/scripts/progress-sync.test.sh:48:  [[ $(row two T9.66.5) == *"| \`$f\` |" && $(row two T9.66) == *"| |" ]] || bad "T9.66.5 not its own row: $(row two T9.66.5) / $(row two T9.66)"
.claude/scripts/progress-sync.test.sh:52:  mkrepo three '| T9.1 | Full | Done | |'
.claude/scripts/progress-sync.test.sh:53:  c three 'evidence(D99): T9.1 done' >/dev/null; c three 'plan(r1): T9.1 note' >/dev/null; c three 'words(D99): T9.1 word' >/dev/null
.claude/scripts/progress-sync.test.sh:55:  [[ $out == *"nothing to add"* && $(row three T9.1) == *"| |" ]] || bad "evidence, plan or words commits counted: $out"
.claude/scripts/progress-sync.test.sh:59:  mkrepo four '| T9.1 | Full | Done | (the user) `aaaaaaaa`; B1 by hand |'
.claude/scripts/progress-sync.test.sh:60:  a=$(c four 'feat(x): T9.1 the task'); b=$(c four 'fix(x): T9.1-B1 fix')
.claude/scripts/progress-sync.test.sh:61:  sed -i.bak "s/aaaaaaaa/$a/" "$t/four/plan/D99-fixture.md"
.claude/scripts/progress-sync.test.sh:63:  [[ $(row four T9.1) == "| T9.1 | Full | Done | (the user) \`$a\`; B1 by hand; B1 \`$b\` |" ]] || bad "existing cell not kept with only the missing group added: $(row four T9.1) ($out)"
.claude/scripts/progress-sync.test.sh:67:  mkrepo five '| T9.1 | Full | Done | |'
.claude/scripts/progress-sync.test.sh:68:  c five 'feat(x): T9.1 the task' >/dev/null; c five 'fix(x): T9.1-B1 fix' >/dev/null
.claude/scripts/progress-sync.test.sh:70:  before=$(cat "$t/five/plan/D99-fixture.md")
.claude/scripts/progress-sync.test.sh:72:  [[ $code == 0 && $out == *"nothing to add"* && $(cat "$t/five/plan/D99-fixture.md") == "$before" ]] || bad "second run changed something (exit $code): $out"
.claude/scripts/progress-sync.test.sh:76:  mkrepo six '| T9.1 | Full | Done | |'
.claude/scripts/progress-sync.test.sh:77:  a=$(c six 'feat(x): T9.4 no row'); c six 'feat(x): T8.1 other deliverable' >/dev/null
.claude/scripts/progress-sync.test.sh:78:  before=$(cat "$t/six/plan/D99-fixture.md")
.claude/scripts/progress-sync.test.sh:80:  [[ $out == *"no row for: T9.4 $a"* && $out != *"T8.1"* && $(cat "$t/six/plan/D99-fixture.md") == "$before" ]] || bad "unmatched commit not reported, or a row added: $out"
.claude/scripts/progress-sync.test.sh:86:  [[ $code == 1 && $out == *"plan/D99-"* ]] || bad "missing breakdown not named (exit $code): $out"
.claude/scripts/status.test.sh:8:# 8 IDs written with the task prefix (T9.2-F1) count the same as bare ones; 9 a bare "**Answer" counts only
.claude/scripts/status.test.sh:14:# 14 a deliverable named with a hyphen (D98-R) reads the evidence folder named without it (D98R);
.claude/scripts/status.test.sh:16:# Wave and Lane columns prints "—" for them; 17 a deliverable named with a dot (D99.5) reads the evidence
.claude/scripts/status.test.sh:32:    printf '%s\n' "$@"; } >"$d/plan/D99-fixture.md"
.claude/scripts/status.test.sh:43:  mkfix one '| T9.1 | 2 | WR | Done | `abc` |' '| T9.2 | 3 | UB | In progress from `def` | `ghi` |' '| T9.3 | — | — | Withdrawn (decision 1) | |' '| T9.4 | 1 | FM | Done (includes T9.2-B1) | `jkl` |'
.claude/scripts/status.test.sh:47:  [[ "$out" == *"T9.2"* && "$out" == *"wave 3"* && "$out" == *"lane UB"* && "$out" == *"In progress from"* ]] || bad "open row missing its wave, lane or status: $out"
.claude/scripts/status.test.sh:48:  [[ "$out" != *"T9.1"* && "$out" != *"T9.3"* && "$out" != *"T9.4"* ]] || bad "a finished row was listed: $out"
.claude/scripts/status.test.sh:55:  mkfix cnt '| T9.5 | 1 | A | Paused | `b1b1b1b1`; B1 `aaaa`, B2 and F1 `bbbb`, F1-B1 `cccc`; F2 `dddd`, B1 `eeee` |'
.claude/scripts/status.test.sh:61:  mkfix ans '| T9.6 | 1 | A | Done | `x` |'
.claude/scripts/status.test.sh:73:  mkfix many '| T9.7 | 2 | A | Paused | `x` |'
.claude/scripts/status.test.sh:74:  mv "$t/many/plan/D99-fixture.md" "$t/many/plan/D99-zeta-breakdown.md"
.claude/scripts/status.test.sh:75:  printf '# Handoff\n\nNotes without a table.\n' >"$t/many/plan/D99-implementing-handoff.md"
.claude/scripts/status.test.sh:76:  printf '# Handoff\n' >"$t/many/plan/D99-handoff.md"
.claude/scripts/status.test.sh:77:  printf '# Notes\n\nNo Progress heading here.\n' >"$t/many/plan/D99-alpha-notes.md"
.claude/scripts/status.test.sh:79:  [[ $code == 0 && "$out" == *"T9.7"* ]] || bad "breakdown holding the Progress table not picked among handoff files (exit $code): $out"
.claude/scripts/status.test.sh:83:  mkfix late '| T9.8 | 2 | A | Paused | `x` |'
.claude/scripts/status.test.sh:84:  printf '\n## 12. Later\n\n| Task | Wave | Lane | Status | Commits |\n|---|---|---|---|---|\n| T9.90 | 1 | B | Paused | `y` |\n\n### 12.1 Sub\n\n| Task | Wave | Lane | Status | Commits |\n|---|---|---|---|---|\n| T9.91 | 1 | B | Paused | `z` |\n' >>"$t/late/plan/D99-fixture.md"
.claude/scripts/status.test.sh:86:  [[ "$out" == *"T9.8 "* && "$out" != *"T9.90"* && "$out" != *"T9.91"* && "$out" == *"1 open task"* ]] || bad "rows under a later heading were listed as open tasks: $out"
.claude/scripts/status.test.sh:90:  mkfix pre '| T9.2 | 1 | A | Paused | `abc`; T9.2-F1, T9.2-B1, T9.2-F1-B1 |'
.claude/scripts/status.test.sh:93:  mkfix mix '| T9.3 | 1 | A | Paused | T9.3-F1 `def`, F1, B1, T9.3-B1, F1-B1, T9.3-F1-B1 |'
.claude/scripts/status.test.sh:99:  mkfix sec '| T9.6 | 1 | A | Done | `x` |'
.claude/scripts/status.test.sh:103:  mkfix lab '| T9.6 | 1 | A | Done | `x` |'
.claude/scripts/status.test.sh:113:    mkfix unr '| T9.6 | 1 | A | Done | `x` |'
.claude/scripts/status.test.sh:119:    mkfix nodec '| T9.6 | 1 | A | Done | `x` |'
.claude/scripts/status.test.sh:127:  mkfix prose '| T9.7 | 2 | A | Paused | `x` |'
.claude/scripts/status.test.sh:128:  mv "$t/prose/plan/D99-fixture.md" "$t/prose/plan/D99-zeta-breakdown.md"
.claude/scripts/status.test.sh:129:  printf '# Notes\n\n## 4. Progress\n\nProse only, no table.\n\n## 5. Other\n' >"$t/prose/plan/D99-alpha-notes.md"
.claude/scripts/status.test.sh:131:  [[ $code == 0 && "$out" == *"T9.7"* ]] || bad "file with a Progress heading but no table was picked over the one with a table (exit $code): $out"
.claude/scripts/status.test.sh:132:  mkfix only '| T9.7 | 2 | A | Paused | `x` |'
.claude/scripts/status.test.sh:133:  printf '# Notes\n\n## 4. Progress\n\nProse only.\n' >"$t/only/plan/D99-fixture.md"
.claude/scripts/status.test.sh:135:  [[ $code == 1 && "$out" == *"D99-fixture.md"* ]] || bad "no file with a Progress table should exit 1 naming a file (exit $code): $out"
.claude/scripts/status.test.sh:139:  mkfix pfx '| T9.8 | 1 | A | Paused | T8P.23-B1, T7S.4-F1, D7-Retro-F3, T9.2-B2, T8P.23-B1, F3 |'
.claude/scripts/status.test.sh:145:  mkfix txt '| T9.2 | 1 | A | Paused | abc T9.2-F1-B1 |'
.claude/scripts/status.test.sh:148:  mkfix txt2 '| T9.3 | 1 | A | Paused | `a1b2c3d` fixed in abc T9.2-F1-B1, then see D7-Retro-F3 and xy T8P.23-B1; also F2, plus B4 and zz F2-B1, T9.9-F4-B2 again T9.2-F1-B1 |'
.claude/scripts/status.test.sh:151:  mkfix real '| T8.9 | 1 | WR | Paused | `c8815d65`; F1 `8de26d7d`, F1-B1 and F1-B2 `a656ccc5`; B2 `d85e5c57`, B3 `c1b3b8c7`, B6 `c2e505f5`, B7 `b1ca23af`, B8 `58f845f9`, B9 and B11 `53a54f99`, B10 `8dd43e59`, B12 and B13 `114bcda1`, B14 `4935b752` (B1 moved to T8.11; B4 and B5 closed by Q11) |'
.claude/scripts/status.test.sh:153:  [[ "$out" == *"F 1, B 16"* ]] || bad "real D08 T8.9 cell wrongly counted (want F 1, B 16): $out"
.claude/scripts/status.test.sh:157:  d="$t/hy"; mkdir -p "$d/plan" "$d/evidence/D98R"
.claude/scripts/status.test.sh:158:  printf '# D98-R\n\n## 11. Progress\n\n| Task | Wave | Lane | Status | Commits |\n|---|---|---|---|---|\n| T98R.1 | 1 | A | Paused | `x` |\n' >"$d/plan/D98-R-fixture.md"
.claude/scripts/status.test.sh:159:  printf '## Q1. One — open\n\nText.\n' >"$d/evidence/D98R/DECISIONS-PENDING.md"
.claude/scripts/status.test.sh:160:  out=$(STATUS_ROOT="$d" "$st" D98-R 2>&1); code=$?
.claude/scripts/status.test.sh:162:  rm -r "$d/evidence/D98R"
.claude/scripts/status.test.sh:163:  out=$(STATUS_ROOT="$d" "$st" D98-R 2>&1); code=$?
.claude/scripts/status.test.sh:168:  mkfix all '| T9.1 | 1 | A | Done | `abc` |' '| T9.2 | 1 | A | Withdrawn (decision 1) | |' '| T9.3 | 2 | B | Not started | |'
.claude/scripts/status.test.sh:170:  [[ $code == 0 && "$out" == *"All tasks (D99):"* && "$out" == *"T9.1 | wave 1 | lane A | Done"* && "$out" == *"T9.2 |"* && "$out" == *"T9.3 |"* && "$out" == *"3 task(s)"* ]] || bad "--all did not list every row (exit $code): $out"
.claude/scripts/status.test.sh:172:  [[ "$out" == *"Open tasks (D99):"* && "$out" != *"T9.1 |"* && "$out" == *"1 open task(s)"* ]] || bad "without --all, Done rows were listed: $out"
.claude/scripts/status.test.sh:177:  printf '# D99\n\n## 14. Progress\n\n| Task | Level | Status | Commits |\n|---|---|---|---|\n| T99.1 | Full | Not started | |\n' >"$d/plan/D99-fixture.md"
.claude/scripts/status.test.sh:180:  [[ $code == 0 && "$out" == *"T99.1 | wave — | lane — | Not started | F 0, B 0"* ]] || bad "a table without Wave and Lane did not print — for them (exit $code): $out"
.claude/scripts/status.test.sh:185:  printf '# D99.5\n\n## 14. Progress\n\n| Task | Wave | Lane | Status | Commits |\n|---|---|---|---|---|\n| T995.1 | 1 | A | Paused | `x` |\n' >"$d/plan/D99.5-fixture.md"
.claude/scripts/status.test.sh:187:  out=$(STATUS_ROOT="$d" "$st" D99.5 2>&1); code=$?
.claude/scripts/status.test.sh:190:  out=$(STATUS_ROOT="$d" "$st" D99.5 2>&1); code=$?
.claude/scripts/status.test.sh:192:  mkdir -p "$d/evidence/D99.5"; printf '## Q2. Two — open\n\nText.\n' >"$d/evidence/D99.5/DECISIONS-PENDING.md"
.claude/scripts/status.test.sh:193:  out=$(STATUS_ROOT="$d" "$st" D99.5 2>&1)
.claude/scripts/status.test.sh:194:  [[ "$out" == *"Q2."* ]] || bad "the named folder (D99.5) was not preferred when present: $out"
```

Hooks:
```
$ for f in .claude/hooks/*; do echo "=== $f"; cat -n $f | grep -n -E "T\[|T[0-9]|evidence|D[0-9]|Dnn|task"; done

=== .claude/hooks/filter-test-output.sh
4:     4	# Left alone: commands that already redirect or tee their output (evidence capture),
=== .claude/hooks/guard-shell-writes.sh
7:     7	#     tee into a project path outside evidence/; a project path is one whose first
19:    19	# Allowed: writes under evidence/, untracked folders such as test-results/ and dist*/,
49:    49	  jq -n --arg r "Blocked by .claude/hooks/guard-shell-writes.sh: $1 ${2-Use the Edit or Write tool to change project files. Shell writes are allowed only under evidence/, untracked folders and temporary directories.}" \
227:   227	tops=$(git -C "$root" ls-files 2>/dev/null | cut -d/ -f1 | sort -u | grep -vx evidence)
=== .claude/hooks/side-project-check.sh
5:     5	# A side project is research, design, a prototype, an audit or a page that is not a task of
6:     6	# the current deliverable (D8 retro, finding 4). Prints nothing when no lock exists.
10:    10	{"hookSpecificOutput":{"hookEventName":"UserPromptSubmit","additionalContext":"Side-project check (a deliverable session holds .claude/session.lock). Before acting on this prompt, decide whether it asks for a side project: research, design, a prototype, an audit, or a page or report that is not a task of the current deliverable. Answers to pending questions, status questions, and instructions about the deliverable, its tasks, evidence or tooling are not side projects. If it is a side project, start nothing yet. Ask the user, in one short message, whether to (a) start it in a new session, giving a ready-to-paste prompt for that session, or (b) do it in this session, in a background agent that writes its result to a file and returns only the file path and a summary of at most 10 lines. Then act on the answer."}}
=== .claude/hooks/summarize-test-log.sh
```

Tags: `git tag -l '*d10*'` prints only `antigravity-neon-d10-complete` (not this worktree's prefix), so `claude-opus-5.5-pre-d10p` and `claude-opus-5.5-d10p` are free; precedents `claude-opus-5.5-pre-d7sp`, `-d7sp`, `-pre-d8p`, `-d08p` exist.

Script history:
```
$ git log --diff-filter=A ... (creation) and git log --format='%h %ad %s' --date=short -- .claude/scripts/{status,tdd,ocr-record,progress-sync,full-suite}.sh | head -40
status.sh: 16d30e61 2026-11-15 feat(tooling): D8-Retro-1a status script for open tasks and questions
progress-sync.sh: 70a3f214 2026-11-28 chore(tooling): ocr-record.sh and progress-sync.sh, with tests (D9.5 retro, Q5 change 1)
ocr-record.sh: 70a3f214 2026-11-28 chore(tooling): ocr-record.sh and progress-sync.sh, with tests (D9.5 retro, Q5 change 1)
tdd.sh: 4c0d1fb3 2026-10-20 chore(tooling): commit the TDD logging helper and its CLAUDE.md rule
full-suite.sh: 49af42a3 2026-10-19 docs(plan): revision 5, scoped spec reading through the spec map (decision 45)
27970527 2026-11-11 docs(evidence): T7SP.15 gate run passed, D8 follow-up clean; D7S prefactor final report
7a5f0413 2026-11-28 docs(process): the evidence commit adds new files first; follow-up rows before progress-sync; runs ignore evidence and plan changes in their stamp (item 2 follow-up)
70a3f214 2026-11-28 chore(tooling): ocr-record.sh and progress-sync.sh, with tests (D9.5 retro, Q5 change 1)
34f94054 2026-11-22 T95.1: status.sh D09.5 reads evidence/D95
78a10e66 2026-11-20 chore(retro-D09C): one browser command that rebuilds then runs specs; a lint rule for a price called a close; Reads lookup; benchmark rows note; status.sh --all
8d8f37c2 2026-11-19 chore(T9.20-D2): browser-4 stage for e2e/d9 and e2e/d9ar
b271d709 2026-11-18 feat(tooling): T9AR.1 status.sh reads the evidence folder named without the hyphen
adcc6abb 2026-11-18 feat(tooling): T9.1 a third browser stage, browser-3 and test:e2e:3 (P136)
2b928c3c 2026-11-15 fix(tooling): D8-Retro-1a-B9 status.sh advances the ID scan with the outer match position
f49a830b 2026-11-15 fix(tooling): D8-Retro-1a-B8 status.sh counts F and B IDs after any task-ID prefix
246aa2b5 2026-11-15 fix(tooling): D8-Retro-1a-B7 status.sh picks the file whose Progress section holds a table
8ac0f183 2026-11-15 fix(tooling): D8-Retro-1a-B5 status.sh fails when the decisions file cannot be read
01e1da94 2026-11-15 fix(tooling): D8-Retro-1a-B4 status.sh counts a bare Answer only in its own question's section
ca48bc14 2026-11-15 fix(tooling): D8-Retro-1a-B3 status.sh counts task-prefixed F and B IDs
e6079cb2 2026-11-15 fix(tooling): D8-Retro-1a-B2 status.sh stops reading rows at the heading after Progress
055a103a 2026-11-15 fix(tooling): D8-Retro-1a-B1 status.sh picks the breakdown holding the Progress table
16d30e61 2026-11-15 feat(tooling): D8-Retro-1a status script for open tasks and questions
fb294146 2026-11-14 chore(suite): unit stage runs the whole unit project, tool tests included
7775984a 2026-11-13 fix(tooling): T8P.1-B20 non-lane full-suite stages remove a stale lane marker
d8a39865 2026-11-13 fix(tooling): T8P.1-B3 run-complete.sh reads the lane tier only from the marker full-suite.sh's lane stage writes
cac803c2 2026-11-12 feat(tooling): T8P.1 swarm tooling, per-task TDD logs, browser lock, lane setup, lane tier
11a62f5f 2026-11-08 chore(suite): decision 98 revision 65, the full browser tier as two foreground stages browser-1 and browser-2
d9012063 2026-11-08 chore(suite): decision 98, unit-test files leave the full-tier list; the full browser tier runs in the background with a 12-minute limit
18b3f01f 2026-11-01 fix(tooling): T6P.2-B3 browser-task passes the current folder as one argument
8834b52a 2026-11-01 fix(tooling): T6P.2-B2 tier rule lists both ends of a rename
73387a76 2026-11-01 fix(tooling): T6P.2-B1 tier rule reads non-ASCII paths unquoted
50a24f77 2026-11-01 chore(tooling): T6P.2 task and full browser tiers in full-suite.sh
234666dc 2026-11-01 docs(plan): D6 handoff review corrections, staged suite runs, shell-write guard
9cbbe55f 2026-11-01 chore(tooling): tdd.sh accepts any deliverable suffix
df352a7d 2026-10-31 chore(tooling): setup for D5R, tdd.sh accepts T<n>R.<m> task IDs
2e7e131c 2026-10-20 chore(tooling): stop full-suite.sh doubling a trailing suite-runs folder
4c0d1fb3 2026-10-20 chore(tooling): commit the TDD logging helper and its CLAUDE.md rule
49af42a3 2026-10-19 docs(plan): revision 5, scoped spec reading through the spec map (decision 45)
```

## Question 2: scoped spec reading

How lists are generated (.claude/scripts/spec-reading-lists.py): it reads every `| S### |` row of plan/spec-map.md (:17-29), takes the union of the early and late tag columns split on commas (:25), sorts the tags by `dnum` (:33-34, :37): `99 if d == 'RC' else float(d[1:])`, and writes `plan/spec-reading/<name>.md`, named `D%02d` for a whole number or `D%04.1f` otherwise (:43-44, :63). Each list = every core entry + entries with that tag, minus planning-only (:38). Until 9d447125 (2026-11-22, for D9.5) `dnum` was `int(d[1:])` (which A205, A218, A244, A284 cite):

```
$ git show 9d447125 -- .claude/scripts/spec-reading-lists.py
diff --git a/.claude/scripts/spec-reading-lists.py b/.claude/scripts/spec-reading-lists.py
index c749a666..63a61edf 100644
--- a/.claude/scripts/spec-reading-lists.py
+++ b/.claude/scripts/spec-reading-lists.py
@@ -31,7 +31,7 @@ for line in map_path.read_text().splitlines():
 file_lines = {f: len((root / f).read_text().splitlines()) for f in {e['file'] for e in entries}}
 
 def dnum(d):
-    return 99 if d == 'RC' else int(d[1:])
+    return 99 if d == 'RC' else float(d[1:])
 
 out_dir.mkdir(exist_ok=True)
 for d in sorted({t for e in entries for t in e['tags']}, key=dnum):
@@ -40,7 +40,8 @@ for d in sorted({t for e in entries for t in e['tags']}, key=dnum):
     for e in chosen:
         by_file.setdefault(e['file'], []).append(e)
     total = sum(e['chars'] for e in chosen)
-    name = f'D{dnum(d):02d}' if d != 'RC' else 'RC'
+    n = dnum(d)
+    name = 'RC' if d == 'RC' else (f'D{int(n):02d}' if n == int(n) else f'D{n:04.1f}')
     out = [f'# Spec reading list: {d}', '',
            f'Generated from [plan/spec-map.md](../spec-map.md) by `.claude/scripts/spec-reading-lists.py`; do not edit by hand.', '',
            f'Read each range in full with the Read tool (`offset` = first line, `limit` = last − first + 1). '
```

```
$ python3 -I -c "<dnum and name from spec-reading-lists.py:33-44 over D10, D9.5, D10P, 'D10 prefactor', D10-prefactor, D7SP>"
'D10' -> 10.0 file D10
'D9.5' -> 9.5 file D09.5
'D10P' -> ValueError could not convert string to float: '10P'
'D10 prefactor' -> ValueError could not convert string to float: '10 prefactor'
'D10-prefactor' -> ValueError could not convert string to float: '10-prefactor'
'D7SP' -> ValueError could not convert string to float: '7SP'
```

So **the only tag strings the script accepts are `RC` and `D` followed by a number Python's float() parses** (D10, D9.5, D10.5 ...). A spec-map tag `D10P`, `D10 prefactor` or `D10-prefactor` raises ValueError inside `sorted(..., key=dnum)` (:37), before any list is written, so no reading list regenerates. A spec-map retag under a "D10 prefactor" tag does **not** work with the script as is.

Current tags in the map (no prefactor or suffixed tag anywhere):
```
$ grep -n -E "^\| S[0-9]{3} \|" plan/spec-map.md | awk -F'|' '{print $7"|"$8}' | tr ',' '\n' | sed 's/^ *//;s/ *$//' | sort | uniq -c | sort -k2 | head -80
  18 |
   4 | D11
   2 | D14
   6 | D15
   9 | D16
   1 | D17
   1 | D18
   1 | D19
   3 | D20
   1 | D21
   1 | D23
   1 | D25
   2 | D27
   2 | D9
   4 | D9.5
 147 D1
 101 D10
  98 D11
 113 D12
 104 D13
 100 D14
 117 D15
  92 D16
 112 D17
  98 D18
  91 D19
 143 D2
   1 D2 | D10
 136 D20
 133 D21
 108 D22
  90 D23
 100 D24
  96 D25
  88 D26
  94 D27
  83 D28
 161 D4
   1 D4 | D11
   2 D4 | D9
 160 D5
   1 D5 | D12
   1 D5 | D13
   1 D5 | D17
   1 D5 | D26
   2 D5 | D9
 163 D6
   2 D6 |
   2 D6 | D10
   1 D6 | D15
   1 D6 | D22
   1 D6 | D24
   1 D6 | D25
   2 D6 | D9.5
 136 D7
   2 D7 |
  11 D7 | D10
   2 D7 | D11
   1 D7 | D12
   1 D7 | D13
   1 D7 | D16
   1 D7 | D17
   1 D7 | D20
   9 D7 | D9
  11 D7 | D9.5
   3 D8 |
  13 D8 | D10
   9 D8 | D11
   4 D8 | D12
   3 D8 | D13
   6 D8 | D14
   2 D8 | D15
   1 D8 | D16
   2 D8 | D22
   4 D8 | D28
  93 D8 | D9
  10 D8 | D9.5
  17 D9.5
  52 RC
```

plan/spec-reading/ holds D01, D02, D04-D28 (D09.5 included) and RC; **no file for D7P, D7SP, D08P, D8R, D9A-R or D9R2**.

| Deliverable | Spec-map tag | Scoped reading | Where |
|---|---|---|---|
| D7 prefactor (D07P) | none | sections named in the breakdown, A181 | plan/D07-prefactor-calculation-results.md:144 |
| **D7S prefactor (D07SP)** | none | breakdown assumption **A189** names the sections; the implementing handoff lists exact line ranges inline: "**The `specs/` baseline (scoped, A189).** The prefactor has no generated reading list, as the D7 prefactor had none." | plan/D07S-prefactor-mark-to-market-valuation.md:118; plan/D07SP-handoff.md:74-83 |
| D7S | none (A205) | plan/spec-reading/D07.md | plan/D07S-option-price-stops-and-targets.md:47 |
| D08P | none (A218: "a `D8P` tag would break spec-reading-lists.py") | D07.md + named entries of D09.md | plan/D08P-trade-detail-cockpit.md:41, :61; plan/D08P-implementing-handoff.md:79 |
| D8R | none (A244) | D07.md + named D09.md entries | plan/D08R-trade-detail-refactor.md:78 |
| D9A-R | none (A284) | D09.md + entries added by hand | plan/D09A-R-stage-a-refactor.md:72, :102; plan/D09A-R-handoff.md:75 |
| D9R2 | none of its own; added the **D9** tag to S039, S042, S043, S046, S091, S094, S096, S123 | D09.md | plan/D09R2-review-marks-grid.md:7; plan/D09R2-handoff.md:76 |
| D9.5 | **D9.5** on 44 entries, after the script change 9d447125 | plan/spec-reading/D09.5.md | plan/D09.5-daily-review-redesign.md:11; plan/spec-map.md:34, :41-43 |

```
$ sed -n 72,84p plan/D07SP-handoff.md
The governing instruction is [plan/kickoff.md](kickoff.md). Follow it exactly. It requires reading two baselines, each scoped to what the prefactor uses.

**The `specs/` baseline (scoped, A189).** The prefactor has no generated reading list, as the D7 prefactor had none. Read exactly these, each range in full (line ranges as rebased in revision 72):
- `specs/glossary.md`: the entries **Settlement Due** (line 69), **Calculation Result** and **Mark-to-Market Valuation** (lines 132–133).
- ADRs in full: `specs/adr/0001-domain-facts-pure-analysis-and-coordinators.md`, `0007-observed-valuation-and-expiration-payoff.md`, `0011-optimistic-bindings-and-shared-counter-retry.md`.
- `specs/design/overview.md`: Approved modules (25–45), Dependency shape (46–97), Who may call whom (98–122), Calculation availability (160–172), Snapshot binding (188–191), Performance design constraint (266–273).
- `specs/design/market-data.md`: Contract (3–24), Query contract (87–116, with the new `openReadSession` paragraph), Automatic recovery (117–139).
- `specs/design/trade-analysis.md`: `derive` (59–72, with the new contract-status paragraph), `evaluate` (73–86), Staged evaluation (117–133).
- `specs/design/daily-review.md`: Date, eligibility, and ordering (17–33), `open` (34–65), `getTrade` (66–71), Settlement Due (127–145).
- `specs/design/trade-views-and-reporting.md`: `browseTrades` (24–36), `getTradeDetail` (37–67), `previewMarkChange` (136–160), Invariants (161–170).

Search `plan/spec-map.md` (don't read it in full) when the work touches another section, then read that section before building on it, and note it in `evidence/D07SP/structural.md`.
```

```
$ grep -n -i -E "spec-reading|reading list|spec-map|scoped|retag|no tag" <D07S-prefactor breakdown, D08P files, D09A-R files, D09R2 files, D09.5 files>
5:The prefactor runs **after D7 and before D7S's breakdown is drafted**. D7S (Option-price Stops and Targets, decision 89) is the next deliverable in the summary table, and its structure-value conditions are measured from the contract's Mark, so D7S's breakdown is written against this module. D8's breakdown was agreed on 2026-10-17 and does not touch valuation (section 8 lists the one check it needs). The prefactor starts from the commit tagged `claude-opus-5.5-pre-d7sp` (the current D7 retro head plus the plan revision that adds this breakdown). It changes product code, tests, one lint config and one spec. No stored data, schema or index changes. One screen gains a line: the Review card shows an option Trade's dated line, as Trade Views already does (P83).
53:| P86 | **Gate** | **No browser critic** (O2, agreed). One new browser spec covers the only visible change (P83), and the cumulative run on the full tier covers the rest. Starting and finishing tags `claude-opus-5.5-pre-d7sp` and `claude-opus-5.5-d7sp`. | A short critic on the Review card: the change is one existing figure group appearing for options. |
55:| P88 | **Order** | **After D7, before D7S's breakdown** (Q14, as amended by the finding that D7S, not D8, is next). Once the tag is made, check D8's breakdown for stale references (section 8). | D7S first: its breakdown would be rewritten after the refactor, which the user wants to avoid. |
118:| A189 | **Reading** (decision 45): the drafting guide's full `specs/` reading was scoped, as A181 scoped the D7 prefactor's, to: the glossary (Mark-to-Market Valuation, Calculation Result, Settlement Due); ADRs 0001, 0007 and 0011; the overview's approved modules, dependency shape, who may call whom, calculation availability, snapshot binding and performance constraint; Market Data's Contract, Query contract and Automatic recovery; Trade Analysis's `derive`, `evaluate` and Staged evaluation; Daily Review's date and ordering, `open`, `getTrade` and Settlement Due; Trade Views and Reporting's `browseTrades`, `getTradeDetail`, `previewMarkChange` and Invariants. |
401:- The tag `claude-opus-5.5-d7sp` is made on the final commit.
443:| `implementation-plan.md` | Plan record | Revision 72, tag `claude-opus-5.5-plan-r72`; 33 ordered deliverables (the count was 31 after revision 54 added D7S, and is corrected here). |
527:| T7SP.15 | Done | gate run `t7sp-15-full` on `aa8c4056`; D8 follow-up: no hits; tag `claude-opus-5.5-d7sp` |
plan/D08P-trade-detail-cockpit.md:41:- **Spec map.** No retag (A218).
plan/D08P-trade-detail-cockpit.md:61:| A218 | **Reading list:** the implementing session reads `plan/spec-reading/D07.md`, plus these entries of `plan/spec-reading/D09.md`: Trade Analysis `replay`, Market Data's query contract, Trade Views' `replayTrade` and invariants, AC-MARK-004 (S047), and the UI contract's replay line. There is no retag: a `D8P` tag would break `spec-reading-lists.py` (A205's reason). |
plan/D08P-trade-detail-cockpit.md:99:| Page-wide or order-dependent reads that must be scoped | d1/responsive-a11y :86–88 (axe), d2/narrow :83, :170 (all tables), d2/ui-alignment :356–411 (every `.card`), :1340–1352 (`main dl`), d4/breach-overrun :39 (`getByText`), d7s/plan :15, :24–26 and d7s/entry-beyond-stop :21 (`.first()`/`.last()` across the Summary and Plan cards, which the cockpit shows once) |
plan/D08P-trade-detail-cockpit.md:617:Each case asserts the same expected values (the same text or figure, in the same state) as the legacy Summary, Valuation or RiskReward case that read the figure, so T8P.27 can pair them. Until T8P.22 retires the blocks, each figure shows twice; a page-wide read that becomes ambiguous is scoped (reach only).
plan/D08P-trade-detail-cockpit.md:679:- **Browser.** T8P.4 adds `e2e/support/detail/index.ts` with `openDrawer(page, name)`, plus one file per lane (section 4.2). Each file reads its content through the current layout, and each wave-1 lane rewrites only its own file's helpers. A helper scopes every read to its card or drawer, so the page-wide and order-dependent reads in section 1.5 become scoped ones. An expected value changes only where section 1.5's texts table says so, in the task named.
plan/D08P-implementing-handoff.md:77:The governing instruction is [plan/kickoff.md](kickoff.md). It requires reading two baselines, each scoped to what D08P uses.
plan/D08P-implementing-handoff.md:79:**The `specs/` baseline (A218).** D08P has no reading list of its own. Read **`plan/spec-reading/D07.md`** as `implementing.md` says. Also read these sections, which D9's list (`plan/spec-reading/D09.md`) holds; find their line ranges with `plan/spec-map.md`:
plan/D08P-implementing-handoff.md:86:Search `plan/spec-map.md` (don't read it in full) when the work touches another section, and note it in `evidence/D08P/structural.md`.
plan/D08P-implementing-handoff.md:88:**The frozen plan (scoped):**
plan/D08P-implementing-handoff.md:307:- **For T8P.9:** T8P.4 left `d7/plan-open`'s "Expires Fri 20 Nov 2026" read scoped to the Summary card (`detail.summary`), so retarget it if the line moves.
plan/D08P-implementing-handoff.md:308:- **For T8P.15:** T8P.4 scoped the Needs-you debt reads in `e2e/support/detail/rail-b.ts` (`reflectionOwed`, `reflectNowButton`, `declineButton`, `answerButton`, `debtForm`, `savedReflection`, `owedItem`) to the Journal card.
plan/D08P-handoff.md:65:10. **`specs/`.** The drafting guide says to read it in full. Do so, but give most attention to the Trade Detail, valuation, Mark and Journal sections, which you can find through `plan/spec-map.md`.
plan/D09A-R-stage-a-refactor.md:72:- **Spec map.** The glossary's and Trade Analysis's line ranges and character counts are recalculated, as revision 106 did, and the reading lists regenerated with `.claude/scripts/spec-reading-lists.py`. No tag is added (A284).
plan/D09A-R-stage-a-refactor.md:102:| A284 | **Reading list.** No spec-map retag: a `D9A-R` tag would break `spec-reading-lists.py`'s `int(d[1:])`, as A218 and A244 found for D08P and D8R. The implementing session reads `plan/spec-reading/D09.md`, which already covers Trade Analysis's `evaluate` and `replay`, Trade Views' `replayTrade`, Daily Review's `getTrade`, the UI contract and the glossary. It adds one entry by hand: AC-REV-003 (`specs/acceptance/acceptance-contract.md`, lines 238 to 244), for T9AR.9. AC-JOUR-001 (only Save captures evidence), which T9AR.9 also answers to, is already in D9's list (lines 173 to 179). T9AR.7's brief also names AC-DEL-002 (lines 462 to 468), which D9's list leaves out, for its banner case; AC-DEL-004 is in it (full reading). |
plan/D09A-R-stage-a-refactor.md:497:  it should tag the bottom edge "Worst case −$33,936 ↓" when the Worst case is below the chart's range (R-DALE-D Mon 11-09) without stretching the axis, and show no tag when its line is on the scale (R-BREN-U after the sale)
plan/D09A-R-stage-a-refactor.md:917:| Acceptance contract, lines 462 to 468 (AC-DEL-002) | Not in D9's reading list. | A284 |
plan/D09A-R-handoff.md:73:Read [.claude/docs/implementing.md](../.claude/docs/implementing.md) first, all of it, including "Running a swarm deliverable" and "Pending decisions". Then, scoped (decision 45, and the breakdown's A284):
plan/D09A-R-handoff.md:75:**The `specs/` baseline.** Read **`plan/spec-reading/D09.md`** as `implementing.md` says. No D9A-R reading list exists (A284: a `D9A-R` spec-map tag would break `spec-reading-lists.py`); D9's list already covers Trade Analysis's `evaluate` and `replay`, Trade Views' `replayTrade`, Daily Review's `getTrade`, the UI contract and the glossary. Add by hand:
plan/D09A-R-handoff.md:79:Revision 107 changed the glossary and Trade Analysis; read their amended passages (the breakdown's section 1.2 names them). Search `plan/spec-map.md` (don't read it in full) when the work touches another section, and note it in `evidence/D09AR/structural.md`.
plan/D09A-R-handoff.md:81:**The frozen plan (scoped):**
plan/D09R2-review-marks-grid.md:7:**Checked against all of `specs/`, 2026-11-20.** The design specs for the Daily Review, Market Data and the UI contract were read in full, and the rest of `specs/` was swept for constraints on the Review's Marks; what bears on D9R2 is cited where it applies (the delivery contract on unsaved work, AC-JOUR-001 on stored drafts, ADR 0011 on bound keys, AC-PERF-001 on reads). The spec map is retagged: D9 now also reads S039, S042, S043, S046, S091, S094, S096 and S123 (D9R2 has no tag of its own, as D8R and D9A-R had none, so it reads D9's list).
plan/D09R2-review-marks-grid.md:143:| Specs that read a Mark row's own Price input or Cancel (not through Correct) | `e2e/d4/no-save.spec.ts` (51, 62: Correct's Price inside the editor, keep working), `e2e/d4/responsive-a11y.spec.ts` (133, 144), `e2e/d5r/marks.spec.ts` (82), `e2e/d5r/responsive-a11y.spec.ts` (68). The wider reading list from drafting (card-helpers, runtime-failure, sliders, review, d9ar states) reaches the row's Price through `markRow(…).getByLabel('Price')` on several lines; T9R2.10 moves every one to `markCell`. | T9R2.10 |
plan/D09R2-drafting-handoff.md:42:1. `CLAUDE.md`, which loads automatically, and **`.claude/docs/drafting-breakdowns.md`**. Follow it in full: all of `specs/`, the spec-map retag for D9R2, the lookups put into the breakdown, the Progress section and the size check.
plan/D09R2-handoff.md:74:Read [.claude/docs/implementing.md](../.claude/docs/implementing.md) first, all of it, including "Task levels" and "Pending decisions". Its "Running a swarm deliverable" section does not apply. Then, scoped (decision 45):
plan/D09R2-handoff.md:76:**The `specs/` baseline.** Read **`plan/spec-reading/D09.md`** as `implementing.md` says (D9R2 has no tag of its own; revision 112 added the Review's Marks sections to D9's list: S039, S042, S043, S046, S091, S094, S096 and S123). D9R2 leans on its entries for the Daily Review open and Save Marks, Market Data's read session and series, the UI contract, AC-REV-002, AC-REV-005, AC-REV-006, AC-MARK-003, AC-MARK-004, AC-JOUR-001, AC-UI-001, AC-UI-002 and AC-PERF-001. Search `plan/spec-map.md` (don't read it in full) when the work touches another section, and note it in `evidence/D09R2/structural.md`.
plan/D09R2-handoff.md:78:**The frozen plan (scoped):**
plan/D09.5-daily-review-redesign.md:11:The spec map was retagged when this breakdown was drafted: 44 tagged entries gain `D9.5` (S022, S023, S033, S035, S037, S039, S040, S042, S043, S046, S047, S052, S090, S091, S092, S093, S094, S095, S096, S097, S111, S112, S113, S114, S116, S117, S118, S120, S123, S124, S142, S143, S167, S168, S169, S171, S188, S189, S190, S199, S261, S262, S263, S264), and `plan/spec-reading/D09.5.md` is generated from it. No other reading list changed.
plan/D09.5-daily-review-redesign.md:355:Each task's brief names its spec sections from `plan/spec-reading/D09.5.md`, written by the retag at drafting and regenerated by revision 115. The mockup and its notes are read by every UI task; where the two disagree with `specs/`, section 1.3's table decides.
plan/D09.5-handoff.md:21:- **No D9.5 code exists yet.** Since the D9R2 tag, only plan, evidence, prototype and spec documents changed, plus tooling: `package.json` (`npm run dev` serves the built app), `.claude/scripts/spec-reading-lists.py` (accepts the name "D9.5"), `.claude/agents/suite-runner.md` and `.claude/docs/implementing.md`.
plan/D09.5-handoff.md:57:| `git diff --stat claude-opus-5.5-d9r2 HEAD -- package.json .claude/scripts .claude/agents` | At the first session: `package.json`, `.claude/scripts/spec-reading-lists.py` and `.claude/agents/suite-runner.md` only. Afterwards also T95.1's `status.sh` and its test. |
plan/D09.5-handoff.md:83:**The `specs/` baseline.** Read **`plan/spec-reading/D09.5.md`** as `implementing.md` says. It holds the core entries and the 44 entries tagged D9.5: the Daily Review (with "Following the Plan"), the UI contract's forms, the Journal's definitions, Debt semantics and "One-click Hold", Trade Workflows' `recordPositionChange`, Trade Analysis' `evaluate` and `replay`, Trade Views' `browseTrades`, and the scenarios the breakdown's section 12 names. Search `plan/spec-map.md` (don't read it in full) when the work touches another section, and note it in `evidence/D95/structural.md`.
9d447125 2026-11-22 prototype(review): phone layout at 375 wide, the day after "record later", and the open card reworked
49af42a3 2026-10-19 docs(plan): revision 5, scoped spec reading through the spec map (decision 45)
```

```
$ grep -n -i -E "spec-map|retag|reading list|spec-reading|prefactor" .claude/docs/drafting-breakdowns.md .claude/docs/implementing.md
.claude/docs/drafting-breakdowns.md:3:- Read `specs/` in full. The scoped reading lists (plan decision 45) are for implementing, not drafting.
.claude/docs/drafting-breakdowns.md:4:- Retag the deliverable's sections in `plan/spec-map.md`, then regenerate the reading lists with `.claude/scripts/spec-reading-lists.py`.
.claude/docs/drafting-breakdowns.md:6:- Build each list of affected code by lookup, never from memory, and put the lookup's output in the breakdown (D7 prefactor retro, finding 2):
.claude/docs/drafting-breakdowns.md:12:- A planned check on source code is a `no-restricted-syntax` rule in an ESLint config, as `eslint.deps.config.js` and `eslint.wording.config.js` do, never a new scanner under `tools/` (D7 prefactor retro, finding 1).
.claude/docs/implementing.md:11:- For `specs/`, read the ranges listed in `plan/spec-reading/D<nn>.md`. Don't read the whole `plan/spec-map.md`: search it for any other section the work touches, and read that section before building on it.
.claude/docs/implementing.md:144:Give its reading list in the form above, naming the sections to read, and name this file in it. Carry over two parts of the current handoff:
```

```
$ grep -n -i -E "spec-reading|reading list|spec-map|status.sh|progress-sync|D10P|T10P|e2e|tests/integration|tag|breakdown file|plan/D10" plan/D10-prefactor-drafting-handoff.md
3:Written 2026-12-04, after the design session with the user (plan decision 147, revision 140, tag `claude-opus-5.5-plan-r140`). The D10 prefactor deepens Trade Analysis and then Valuation before D10's multi-leg Strategies. It starts from D11's tag, `claude-opus-5.5-d11` (`acc25e5c`). The design is settled in [D10-prefactor-design.md](D10-prefactor-design.md); its spec text is agreed and made ([D10-prefactor-spec-changes.md](D10-prefactor-spec-changes.md)). What remains is the breakdown.
5:**Starting a session.** The user starts a session with one prompt: *"Read plan/D10-prefactor-drafting-handoff.md and follow it."* Run the location checks in section 2, do the reading in section 3, then start drafting (section 6) without stopping to report that the reading is done.
12:1. **`plan/D10-prefactor-trade-analysis-and-valuation.md`**, a draft breakdown written to `.claude/docs/drafting-breakdowns.md` in the shape of [D07S-prefactor-mark-to-market-valuation.md](D07S-prefactor-mark-to-market-valuation.md), marked **"Draft, not agreed"** in its status line.
14:3. **One local commit** holding the draft, subject starting `plan(D10P):`. It is not a plan revision: don't tag it, and don't touch the freeze record or `plan/revisions.md`.
19:- write `plan/D10-prefactor-handoff.md` for the implementing session, from `.claude/docs/implementing.md`, "Writing the next deliverable's handoff";
20:- commit, and tag `claude-opus-5.5-plan-r141`.
22:Push only when the user asks; push a tag by name, never with `--tags`.
33:| `git tag -l 'claude-opus-5.5-plan-r*' \| sort -V \| tail -1` | `claude-opus-5.5-plan-r140` |
34:| `git diff --stat claude-opus-5.5-d11 -- src tests e2e tools` | Empty: no code has changed since D11, so the design record's line numbers hold. |
44:1. `CLAUDE.md`, which loads automatically, and **`.claude/docs/drafting-breakdowns.md`**. Follow it in full: all of `specs/`, the spec-map retag, the lookups put into the breakdown, task levels, the unused-code audit first in the gate, the screen states, a source for every figure, the Progress section and the size check.
54:Don't read D10's full spec reading list (`plan/spec-reading/D10.md`) for D10 itself; D10's breakdown comes later.
71:1. **Names.** Tasks `T10P.n`, evidence under `evidence/D10P/`, tests under `tests/integration/d10p/` and `e2e/d10p/`. Check that `.claude/scripts/` (status, ocr-record, full-suite, acceptance-commands) parse these names, as D9.5 had to (its P163). Decide how the implementing session's scoped spec reading is named (the reading-list script reads a tag as a number after "D"), following the D7S prefactor's precedent.
```

plan/spec-map.md:52: "Revision 140 ... No tag changed (the D10 prefactor's breakdown retags)."

**Recommendation (D7S prefactor's precedent):** no `D10P` spec-map tag and no `plan/spec-reading/` file. The breakdown records the scoped reading as an assumption row ("Reading (decision 45)", as A189), naming each section; the implementing handoff writes it out as "The `specs/` baseline (scoped, A<n>). The prefactor has no generated reading list, as the D7 and D7S prefactors had none.", with exact line ranges as rebased by revision 140, plus "search plan/spec-map.md ... note it in evidence/D10P/structural.md". The drafting guide's "retag" then means either nothing for D10P, or (D9R2's route) adding the existing **D10** tag to entries the prefactor touches that D10 also needs, which the script accepts (`D10` -> plan/spec-reading/D10.md). If a generated D10P list is wanted instead, the script needs a change: `dnum` parses only the leading number (e.g. `float(re.match(r'D(\d+(?:\.\d+)?)', d).group(1))`) and the file name keeps the suffix (D10P -> `plan/spec-reading/D10P.md`), which goes beyond the D7SP precedent.

## Question 3: browser stages and the integration filter

```
$ grep -n -E '"test:(integration|e2e)' package.json
40:    "test:integration": "vitest run --project integration",
41:    "test:e2e": "npm run test:e2e:1 && npm run test:e2e:2 && npm run test:e2e:3 && npm run test:e2e:4",
42:    "test:e2e:1": "npm run build:faults && npm run build:releases && playwright test e2e/d1/ e2e/d2 e2e/d4 e2e/support --grep-invert @release-history",
43:    "test:e2e:2": "npm run build:faults && npm run build:releases && playwright test e2e/d5 e2e/d5r e2e/d6 e2e/d7p e2e/d7 --grep-invert @release-history",
44:    "test:e2e:3": "npm run build:faults && npm run build:releases && playwright test e2e/d8p e2e/d8 --grep-invert @release-history",
45:    "test:e2e:4": "npm run build:faults && npm run build:releases && playwright test e2e/d9 e2e/d11 --grep-invert @release-history",
47:    "test:e2e:specs": "npm run build:all && playwright test --grep-invert @release-history",
48:    "test:e2e:release-history": "npm run build:faults && npm run build:releases && playwright test e2e/d1 e2e/d2 e2e/d4 e2e/d5 e2e/d5r e2e/d6 e2e/d7p e2e/d7 --grep @release-history",
```

There is **no test:e2e:5**. playwright.config.ts:5 `testDir: 'e2e'`, one chromium project (:8), no testMatch, so each CLI argument is a regex over the file path.

```
$ npx playwright test --list e2e/d7 | grep -oE "(d7[a-z]*)/" | sort | uniq -c; npx playwright test --list e2e/d9 e2e/d11 | grep -oE "(d9[a-z0-9]*|d11)/" | sort | uniq -c; npx playwright test --list e2e/d1 | grep -oE "(d1[a-z0-9]*)/" | sort | uniq -c
  21 d7/
   4 d7p/
   7 d7s/
   1 d7sp/
  68 d11/
  24 d9/
  82 d95/
  74 d9ar/
  17 d9r2/
  23 d1/
  68 d11/
```

(e2e/d7 catches d7p, d7s, d7sp; e2e/d9 catches d95, d9ar, d9r2; bare e2e/d1 catches d11, which is why bd87d943 (T11.22) changed test:e2e:1 to `e2e/d1/`:)
```
$ git show bd87d943 -- package.json
diff --git a/package.json b/package.json
index c3e93cb2..08ee3e5d 100644
--- a/package.json
+++ b/package.json
@@ -39,10 +39,10 @@
     "bench:verify-capacity": "node tools/bench-verify-capacity.ts",
     "test:integration": "vitest run --project integration",
     "test:e2e": "npm run test:e2e:1 && npm run test:e2e:2 && npm run test:e2e:3 && npm run test:e2e:4",
-    "test:e2e:1": "npm run build:faults && npm run build:releases && playwright test e2e/d1 e2e/d2 e2e/d4 e2e/support --grep-invert @release-history",
+    "test:e2e:1": "npm run build:faults && npm run build:releases && playwright test e2e/d1/ e2e/d2 e2e/d4 e2e/support --grep-invert @release-history",
     "test:e2e:2": "npm run build:faults && npm run build:releases && playwright test e2e/d5 e2e/d5r e2e/d6 e2e/d7p e2e/d7 --grep-invert @release-history",
     "test:e2e:3": "npm run build:faults && npm run build:releases && playwright test e2e/d8p e2e/d8 --grep-invert @release-history",
-    "test:e2e:4": "npm run build:faults && npm run build:releases && playwright test e2e/d9 --grep-invert @release-history",
+    "test:e2e:4": "npm run build:faults && npm run build:releases && playwright test e2e/d9 e2e/d11 --grep-invert @release-history",
     "report:labels": "npm run build:faults && npm run build:releases && LABEL_SWEEP=1 playwright test e2e/d9ar/label-sweep.spec.ts",
     "test:e2e:specs": "npm run build:all && playwright test --grep-invert @release-history",
     "test:e2e:release-history": "npm run build:faults && npm run build:releases && playwright test e2e/d1 e2e/d2 e2e/d4 e2e/d5 e2e/d5r e2e/d6 e2e/d7p e2e/d7 --grep @release-history",
```

**Result:** no stage catches `e2e/d10p` today: `e2e/d1/` (with slash) does not, `e2e/d9` does not ("d9" is not a prefix of "d10p"), `e2e/d11` does not. Only `test:e2e:release-history`'s bare `e2e/d1` (package.json:48) **would** match e2e/d10p, for tests tagged @release-history. Change needed: add `e2e/d10p` to `test:e2e:4` (package.json:45), as T11.22 added `e2e/d11`, in the task that creates the folder (`e2e/d10` instead would also catch D10's later folder). Without it the full tier (browser-1..4) never runs d10p, and its @every-task tests never run in the task tier either (full-suite.sh's browser_task builds the @every-task list only from test:e2e:1..4 and runs the current folder with `--grep-invert "@every-task|@release-history"`). Don't add a test:e2e:5: full-suite.sh (`suite browser-1..4` at :163-166; browser_task's `node -p` reading test:e2e:1..4 at :123), run-complete.sh (:15-16) and acceptance-commands.sh (:71, :74) hard-code :1..:4.

Integration: vite.config.ts:20 `{ name: 'integration', include: ['tests/integration/**/*.test.ts'] }` already includes `tests/integration/d10p/`. Vitest filters are path substrings:
```
$ npx vitest list --project integration d9 | grep -oE "integration/d9[a-z0-9]*/" | sort | uniq -c
  19 integration/d9/
  97 integration/d95/
   6 integration/d9ar/
   6 integration/d9r2/
[integration] tests/integration/d9/query-count.test.ts > I9.6 Query counts (AC-PERF-001, cumulative) > I9.6 should keep replayTrade at D8R requests, add one series read per Instrument to getTrade and leave open unchanged
[integration] tests/integration/d9/query-count.test.ts > I9.11 Query counts with the meter (AC-PERF-001) > I9.11 should read one more date of observations for browseTrades and open and nothing per Trade
[integration] tests/integration/d9/estimates.test.ts > I9.8 Estimates explain and never value (AC-CALC-005) > I9.8 should price each session implied volatility back to its Mark within half a cent, with the estimate rate and days
```

So `npm run test:integration -- d10p` (= `vitest run --project integration d10p`) selects exactly tests/integration/d10p/ (no other path contains "d10p"); `-- d10` would also catch a later tests/integration/d10/, and `-- d1` already catches d1 and d11 (and would catch d10p). acceptance-commands.sh accepts the form (:63-70, `vitest list --project integration d10p`) and reports "FAIL: 0 tests" until the folder has tests.

## Question 4: browser-auto

full-suite.sh:59-75 `choose_tier`: any changed path matching `e2e/*` or `package.json` (:69-70) picks the full tier; `*.test.ts(x)` never does (:66). The task tier's `browser_task` derives the current folder from the evidence dir (`evidence/D10P` -> `e2e/d10p`, verified above) and runs it only if it exists (`[[ -d "$current" ]]`). **Nothing in browser-auto needs changing for a new e2e folder.** The one dependency is question 3's package.json change, so the full tier and the @every-task sweep include e2e/d10p. No other per-deliverable folder list exists outside docs:
```
$ git grep -n -E "e2e/d11|integration/d11|d9r2|'d11'|\"d11\"" -- ':!evidence' ':!plan' ':!specs' ':!e2e/d11' ':!tests/integration/d11' ':!*.md' | head -30
e2e/d95/upgrade.spec.ts:7:// A Workspace made on the D9 release (the d9r2 build): onboarded, one Trade XYZ with 100 shares at 50.00 and its entry reflection put off, so a Position Change Reflection is owed.
e2e/d95/upgrade.spec.ts:33:    server.use('dist-releases/d9r2');
e2e/d9r2/support.ts:48:export const GAP_FIXTURE = defineSetup('d9r2-gap-fixture', async (profile) => {
package.json:45:    "test:e2e:4": "npm run build:faults && npm run build:releases && playwright test e2e/d9 e2e/d11 --grep-invert @release-history",
tools/build-releases.ts:9:// D9.5 T95.45 (B95.10, the user's approval 2026-11-24): d9r2 is built from the tag claude-opus-5.5-d9r2, the
tools/build-releases.ts:20:export const RELEASES = ['v1', 'v2', 'v2-corrupt', 'd1', 'd2', 'd4', 'd5r2', 'd9r2', 'current'] as const;
tools/build-releases.ts:30:export const D9R2_RELEASE_TAG = 'claude-opus-5.5-d9r2';
tools/build-releases.ts:31:const TAGGED_RELEASES = { d1: D1_RELEASE_TAG, d2: D2_RELEASE_TAG, d4: D4_RELEASE_TAG, d5r2: PREVIOUS_RELEASE_TAG, d9r2: D9R2_RELEASE_TAG } as const;
tools/build-releases.ts:97:  await cp(await buildTaggedRelease('d9r2'), path.join(RELEASES_DIR, 'd9r2'), { recursive: true });
```

(tools/build-releases.ts lists release builds, not test folders.)
