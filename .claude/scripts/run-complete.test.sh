#!/bin/bash
# Test of run-complete.sh, on scratch evidence directories with hand-made stage files in the format
# full-suite.sh writes (an "EXIT n" line after each command, "$ <command>" lines in the checks file).
# Main case: it should report run INCOMPLETE for a run with unit, integration and checks files but no
# browser file and no lane marker (the browser stage never ran, so it is not a lane tier).
# Also checks: a lane-tier run (the <label>-lane.txt marker full-suite.sh writes) still reports run
# complete, and what must keep working: the full and task tiers (4 files), an older five-stage full-tier run (8 files),
# and a whole run a failed check stopped report run complete when finished and run INCOMPLETE when a file is missing or a
# command is unfinished.
here=$(cd "$(dirname "$0")" && pwd)
rc="$here/run-complete.sh"
t=$(mktemp -d)
trap 'rm -rf "$t"' EXIT
fail=0
bad() { echo "FAIL: $*"; fail=1; }

# mk <case> <label> <stage>...: a finished stage file for each stage named (checks has two commands).
mk() {
  local d="$t/$1/suite-runs" label=$2; shift 2
  mkdir -p "$d"
  for s in "$@"; do
    if [[ $s == checks ]]; then printf '$ npm run typecheck\nok\nEXIT 0\n$ npm run lint\nok\nEXIT 0\n' >"$d/$label-$s.txt"
    else printf 'Test Files  1 passed (1)\nEXIT 0\n' >"$d/$label-$s.txt"; fi
  done
}
# verdict <case> <label>: runs the script, sets out and code.
verdict() { out=$("$rc" "$t/$1" "$2" 2>&1); code=$?; }

# Main case: no browser file and no lane marker.
mk nobrowser x unit integration checks
verdict nobrowser x
[[ $code != 0 && "$out" == *"run INCOMPLETE"* ]] || bad "a run with no browser file and no lane marker was not reported INCOMPLETE: $out"
[[ "$out" == *"browser: missing"* ]] || bad "the missing browser file was not named: $out"

# A lane-tier run, marked as full-suite.sh marks it, is complete with three files.
mk lane x unit integration checks
echo "TIER lane" >"$t/lane/suite-runs/x-lane.txt"
verdict lane x
[[ $code == 0 && "$out" == *"run complete"* ]] || bad "a marked lane-tier run was not reported complete: $out"
# A lane marker does not excuse an unfinished stage.
printf '$ npm run lint\n' >"$t/lane/suite-runs/x-checks.txt"
verdict lane x
[[ $code != 0 && "$out" == *"run INCOMPLETE"* ]] || bad "a marked lane-tier run with a cut-off stage was not reported INCOMPLETE: $out"

# An older full-tier run, from when the browser tier ran as five stages (8 files), still works.
mk full x unit integration browser-1 browser-2 browser-3 browser-4 browser-5 checks
verdict full x
[[ $code == 0 && "$out" == *"run complete"* ]] || bad "a finished full-tier run was not reported complete: $out"
rm "$t/full/suite-runs/x-browser-2.txt"
verdict full x
[[ $code != 0 && "$out" == *"browser-2: missing"* ]] || bad "a full-tier run missing browser-2 was not reported INCOMPLETE: $out"
# A run with the older four-stage browser files (no browser-5) is not complete.
mk full4 x unit integration browser-1 browser-2 browser-3 browser-4 checks
verdict full4 x
[[ $code != 0 && "$out" == *"browser-5: missing"* ]] || bad "a full-tier run missing browser-5 was not reported INCOMPLETE: $out"
# browser-5 alone marks the full tier, so the other four browser files are named.
mk full5 x unit integration browser-5 checks
verdict full5 x
[[ $code != 0 && "$out" == *"browser-1: missing"* && "$out" == *"browser-4: missing"* ]] || bad "a run with only browser-5 did not name browser-1 and browser-4: $out"
# A run with the older three-stage browser files only (no browser-4) is not complete.
mk full2 x unit integration browser-1 browser-2 browser-3 checks
verdict full2 x
[[ $code != 0 && "$out" == *"browser-4: missing"* ]] || bad "a full-tier run missing browser-4 was not reported INCOMPLETE: $out"
# browser-4 alone marks the full tier, so the other three browser files are named.
mk full3 x unit integration browser-4 checks
verdict full3 x
[[ $code != 0 && "$out" == *"browser-1: missing"* && "$out" == *"browser-2: missing"* && "$out" == *"browser-3: missing"* ]] || bad "a run with only browser-4 did not name browser-1, browser-2 and browser-3: $out"
# A whole run a failed check stopped: the later steps' files say "not run" and end in EXIT 1, so the run is finished.
mk stopped x checks
printf 'not run: a check failed\nEXIT 1\n' | tee "$t/stopped/suite-runs/x-unit.txt" "$t/stopped/suite-runs/x-integration.txt" >"$t/stopped/suite-runs/x-browser.txt"
verdict stopped x
[[ $code == 0 && "$out" == *"run complete"* ]] || bad "a whole run stopped by a failed check was not reported finished: $out"
mk task x unit integration browser checks
verdict task x
[[ $code == 0 && "$out" == *"run complete"* ]] || bad "a finished task-tier run was not reported complete: $out"
rm "$t/task/suite-runs/x-integration.txt"
verdict task x
[[ $code != 0 && "$out" == *"integration: missing"* ]] || bad "a task-tier run missing integration was not reported INCOMPLETE: $out"
mk task2 x unit integration browser checks
printf '$ npx playwright test\n' >"$t/task2/suite-runs/x-browser.txt"
verdict task2 x
[[ $code != 0 && "$out" == *"run INCOMPLETE"* ]] || bad "a task-tier run with an unfinished browser file was not reported INCOMPLETE: $out"

# Case B20: a task-tier run under a label that earlier held a lane-tier run, browser stage not run, is
# INCOMPLETE. Drives the real full-suite.sh marker handling from a scratch git repo: browser-task there finds no
# e2e folders in package.json and stops before running anything, so it is cheap.
mk stale x unit integration checks
echo "TIER lane" >"$t/stale/suite-runs/x-lane.txt"
repo="$t/repo"
mkdir "$repo"
git -C "$repo" init -q
git -C "$repo" -c user.name=t -c user.email=t@t commit -q --allow-empty -m base
echo '{}' >"$repo/package.json"
git -C "$repo" add package.json
git -C "$repo" -c user.name=t -c user.email=t@t commit -q -m pkg
(cd "$repo" && "$here/full-suite.sh" "$t/stale" x browser-task >/dev/null 2>&1)
verdict stale x
[[ $code != 0 && "$out" == *"run INCOMPLETE"* ]] || bad "a non-lane run under a label with an old lane marker, browser stage not run, was not reported INCOMPLETE: $out"

(( fail == 0 )) && echo "PASS: run-complete.sh reads the lane tier only from its marker"
exit $fail
