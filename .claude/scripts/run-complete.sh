#!/usr/bin/env bash
# Checks that a cumulative run's stage files are all finished.
# Usage: run-complete.sh <evidence-dir> <label>
# A full-tier or task-tier run has four files (checks, unit, integration, browser). A full-tier run made while the browser
# tier ran as five stages has eight (unit, integration, browser-1, browser-2, browser-3, browser-4, browser-5, checks): if any of
# those five files exists, all five are required; otherwise the single browser file is. A run is a lane tier (decision 111), needing three files
# (unit, integration, checks), only when it has the marker file <label>-lane.txt that full-suite.sh's
# lane stage writes and no browser file; a run with neither is judged as the task tier, so its missing
# browser file is named. Prints one line per stage and exits 0 only when every
# stage file exists, ends with an "EXIT n" line, and has an EXIT line for every command it
# started (full-suite.sh writes "$ <command>" before each command in a multi-command file).
set -u
dir="$1/suite-runs"; label="$2"; incomplete=0
if [[ -f "$dir/$label-browser-1.txt" || -f "$dir/$label-browser-2.txt" || -f "$dir/$label-browser-3.txt" || -f "$dir/$label-browser-4.txt" || -f "$dir/$label-browser-5.txt" ]]; then
  stages=(unit integration browser-1 browser-2 browser-3 browser-4 browser-5 checks)
elif [[ ! -f "$dir/$label-browser.txt" && -f "$dir/$label-lane.txt" ]]; then
  stages=(unit integration checks) # lane tier (decision 111): only with the marker full-suite.sh's lane stage writes
else
  stages=(unit integration browser checks)
fi
for stage in "${stages[@]}"; do
  f="$dir/$label-$stage.txt"
  if [[ ! -f "$f" ]]; then echo "$stage: missing ($f)"; incomplete=1; continue; fi
  started=$(grep -c '^\$ ' "$f"); (( started < 1 )) && started=1
  exits=$(grep -c '^EXIT ' "$f")
  last=$(grep -v '^[[:space:]]*$' "$f" | tail -1)
  if [[ "$last" == EXIT* ]] && (( exits >= started )); then
    echo "$stage: finished ($(grep '^EXIT ' "$f" | tr '\n' ' '))"
  else
    echo "$stage: still running or cut off ($exits of $started commands finished)"; incomplete=1
  fi
done
(( incomplete == 0 )) && echo "run complete" || echo "run INCOMPLETE"
exit $incomplete
