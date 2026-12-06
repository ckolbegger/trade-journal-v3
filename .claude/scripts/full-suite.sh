#!/bin/bash
# Runs the complete cumulative suite and writes the full outputs as evidence.
# Usage: .claude/scripts/full-suite.sh <evidence-dir> <label> [task|lane|checks|unit|integration|browser|browser-task]
#        .claude/scripts/full-suite.sh <evidence-dir> <label> auto|browser-auto <base>
#   e.g. .claude/scripts/full-suite.sh evidence/D02 t2.5-recordPositionChange auto 1a2b3c4
# A whole run (no stage, task, auto or lane) goes in three steps, in one call (about 4.5 minutes for the full tier):
#   1. checks: the release builds the checks read (npm run build, npm run build:releases), then every check at once.
#      A failed check (or build) ends the run there: the later steps' files say they were not run and end in EXIT 1.
#   2. unit and integration, side by side.
#   3. the browser stage of the run's tier (none for lane).
# Whole runs:
#   (none)   the full browser tier: every e2e folder in one Playwright run (npm run test:e2e), writing <label>-browser.txt.
#   task     the task tier (browser-task, below).
#   auto     picks the tier as browser-auto does, then runs it.
#   lane     the lane tier (decision 111): checks, unit and integration, no browser, in the current root (a lane
#            worktree), writing the marker <label>-lane.txt ("TIER lane") that run-complete.sh needs to judge the run.
# Single stages, for a rerun (each writes its own file and nothing else):
#   checks, unit, integration, browser (the full tier), browser-task, browser-auto <base>.
#   browser-task  the @every-task tests over the test:e2e folders, then the current deliverable's own e2e folder when
#                 it exists (derived from the evidence folder, e.g. evidence/D06 -> e2e/d6; TJ_E2E_CURRENT overrides it).
#                 Both playwright calls write to the one browser file, each ending in its own EXIT line, and the summary
#                 adds up their counts.
#   browser-auto  runs the full tier when `git diff --name-only <base> HEAD` touches a path on P55's list, the task tier
#                 otherwise; prints the tier and why, then runs it (one call, writing <label>-browser.txt).
# Unit-test files (*.test.ts, *.test.tsx) never pick the full tier.
# Read-only queries (print and exit; nothing runs and no evidence is written):
#   .claude/scripts/full-suite.sh --current-folder <evidence-dir>   the derived e2e folder
#   .claude/scripts/full-suite.sh --choose-tier <base>              "task" or "full: <path>"
# A trailing /suite-runs on <evidence-dir> is ignored, so it is never doubled.
# Writes <evidence-dir>/suite-runs/<label>-{checks,unit,integration,browser}.txt and prints a short summary. Exits non-zero
# if any command failed. The five browser stages (browser-1 to browser-5) are gone: one Playwright run takes about 3.5 minutes.
# Every browser command runs inside .claude/scripts/with-browser-lock.sh, which serializes all users of port 5175.
set -u
lock="$(cd "$(dirname "$0")" && pwd)/with-browser-lock.sh"
cd "$(git rev-parse --show-toplevel)" || exit 2

usage() {
  echo "usage: $0 <evidence-dir> <label> [task|lane|checks|unit|integration|browser|browser-task]" >&2
  echo "       $0 <evidence-dir> <label> auto|browser-auto <base>" >&2
  echo "       $0 --current-folder <evidence-dir>" >&2
  echo "       $0 --choose-tier <base>" >&2
  exit 2
}

# evidence/D06 -> e2e/d6, evidence/D05R -> e2e/d5r, evidence/D06P -> e2e/d6p
current_folder() { # evidence-dir
  local name=${1%/}
  name=$(basename "${name%/suite-runs}")
  [[ "$name" =~ ^D0*([0-9]+)([A-Za-z0-9]*)$ ]] || { echo "cannot derive an e2e folder from: $1" >&2; return 2; }
  echo "e2e/d${BASH_REMATCH[1]}$(echo "${BASH_REMATCH[2]}" | tr '[:upper:]' '[:lower:]')"
}

# Decision P55's path rule: prints "task", or "full: <first matching path>".
choose_tier() { # base
  git rev-parse --verify --quiet "$1^{commit}" >/dev/null || { echo "unknown base commit: $1" >&2; return 2; }
  local paths p
  paths=$(git -c core.quotePath=false diff --no-renames --name-only "$1" HEAD) || return 2
  while IFS= read -r p; do
    case "$p" in
      *.test.ts|*.test.tsx) continue ;; # decision 98: a Vitest file can't change what the browser sees
    esac
    case "$p" in
      src/ui/*|src/app/*|src/sw/*|src/delivery/*|src/persistence/*|src/main.tsx|*.css|index.html|e2e/*|\
      playwright.config.ts|vite.config.ts|package.json|package-lock.json|tools/release*.ts|tools/build-releases.ts)
        echo "full: $p"; return 0 ;;
    esac
  done <<<"$paths"
  echo task
}

case "${1:-}" in
  --current-folder) [[ $# -eq 2 ]] || usage; current_folder "$2"; exit $? ;;
  --choose-tier) [[ $# -eq 2 ]] || usage; choose_tier "$2"; exit $? ;;
esac

[[ $# -eq 2 || $# -eq 3 || ( $# -eq 4 && ( "${3:-}" == browser-auto || "${3:-}" == auto ) ) ]] || usage
stage=${3:-}
case "$stage" in
  ''|task|lane|checks|unit|integration|browser|browser-task) [[ $# -le 3 ]] || usage ;;
  auto|browser-auto) [[ $# -eq 4 ]] || usage ;;
  browser-[1-5]) echo "the stage $stage no longer exists: the full browser tier is one stage, browser" >&2; exit 2 ;;
  *) echo "unknown stage: $stage (expected task, auto, lane, checks, unit, integration, browser, browser-task or browser-auto)" >&2; exit 2 ;;
esac
# Accept evidence/D02, evidence/D02/, or evidence/D02/suite-runs alike.
dir=${1%/}
dir=${dir%/suite-runs}
out="$dir/suite-runs"
label=$2
mkdir -p "$out"
# The lane marker run-complete.sh reads: only a run that has it is judged as the lane tier.
# Only the lane stage writes it; every other stage removes an older one, so the tier follows the latest stages.
if [[ "$stage" == lane ]]; then echo "TIER lane" >"$out/$label-lane.txt"; else rm -f "$out/$label-lane.txt"; fi
summary='Test Files |^ *Tests |^ *[0-9]+ (passed|failed|skipped|flaky|did not run)'
failed=0

echo "date: $(date '+%Y-%m-%d %H:%M %Z')"
# Evidence and plan files are left out: the main session commits a task's evidence (and its Progress row) once, at its end.
echo "commit: $(git rev-parse --short HEAD)$( [[ -n $(git status --porcelain -- . ':!evidence' ':!plan') ]] && echo ' + uncommitted changes')"

# suite <name> <command>: runs one command into <label>-<name>.txt (the browser stage inside the browser lock).
suite() {
  local file="$out/$label-$1.txt" wrap=()
  [[ "$1" == browser ]] && wrap=("$lock")
  : >"$file"
  ${wrap[@]+"${wrap[@]}"} bash -c "$2" >"$file" 2>&1
  local ec=$?
  echo "EXIT $ec" >>"$file"
  (( ec == 0 )) || failed=1
  echo "== $1: \`$2\` exit $ec -> $file"
  grep -E "$summary" "$file" | tail -4
}

# not_run <name>...: the file of a step a failed check stopped, so the run is finished and failed, not cut off.
not_run() {
  local name
  for name in "$@"; do
    printf 'not run: a check failed (see %s)\nEXIT 1\n' "$label-checks.txt" >"$out/$label-$name.txt"
    echo "== $name: not run, a check failed"
  done
}

# The builds the checks read first, one after the other (npm run build, itself a check, writes the dist/ that verify:release and
# verify:no-fault-hooks read; npm run build:releases the dist-releases/ that verify:releases reads), then every other check at once.
# The file lists them in this order, each "$ <command>" then its output and EXIT.
checks_step() {
  local file="$out/$label-checks.txt" tmp i ec passed=0 builds_ok=1 c
  local builds=("npm run build" "npm run build:releases") checks=("npm run typecheck" "npx tsc6 --noEmit" "npm run lint" "npm run lint:deps")
  while read -r c; do checks+=("npm run $c"); done < <(node -p 'Object.keys(require("./package.json").scripts).filter(k => k.startsWith("verify:")).join("\n")')
  : >"$file"
  echo "== checks -> $file"
  for c in "${builds[@]}"; do
    echo "\$ $c" >>"$file"
    bash -c "$c" >>"$file" 2>&1
    ec=$?
    echo "EXIT $ec" >>"$file"
    if (( ec != 0 )); then builds_ok=0; echo "FAILED: $c (exit $ec)"; elif [[ "$c" == "npm run build" ]]; then passed=1; fi
  done
  if (( builds_ok == 0 )); then failed=1; checks_failed=1; echo "the checks did not run: a build failed"; return; fi
  tmp=$(mktemp -d)
  for i in "${!checks[@]}"; do (bash -c "${checks[$i]}" >"$tmp/$i.log" 2>&1; echo $? >"$tmp/$i.exit") & done
  wait
  for i in "${!checks[@]}"; do
    ec=$(cat "$tmp/$i.exit")
    { echo "\$ ${checks[$i]}"; cat "$tmp/$i.log"; echo "EXIT $ec"; } >>"$file"
    if (( ec == 0 )); then passed=$((passed + 1)); else failed=1; checks_failed=1; echo "FAILED: ${checks[$i]} (exit $ec)"; fi
  done
  rm -rf "$tmp"
  echo "$passed of $((${#checks[@]} + 1)) exit 0 (npm run build, then npm run build:releases, then the rest at once): npm run build, $(IFS=,; echo "${checks[*]}" | sed "s/,/, /g")"
}

# Unit and integration side by side; each one's summary is printed once both have finished. Each gets a share of the workers
# (8 and 6): left to their defaults, each starts one per core, and tests time out on the overloaded machine (decision 155).
unit_and_integration() {
  local tmp up ip
  tmp=$(mktemp -d)
  (failed=0; suite unit 'npx vitest run --project unit --maxWorkers=8 --reporter=verbose' >"$tmp/unit"; exit $failed) &
  up=$!
  (failed=0; suite integration 'npx vitest run tests/integration --maxWorkers=6 --reporter=verbose' >"$tmp/integration"; exit $failed) &
  ip=$!
  wait $up || failed=1
  wait $ip || failed=1
  cat "$tmp/unit" "$tmp/integration"
  rm -rf "$tmp"
}

browser_task() {
  local file="$out/$label-browser.txt" folders current cmd1 cmd2="" ec1 ec2=0
  read -ra folders < <(node -p 'String(require("./package.json").scripts?.["test:e2e"] ?? "").split(/\s+/).filter(t => /^e2e\//.test(t)).join(" ")')
  (( ${#folders[@]} > 0 )) || { echo "no e2e folders found in the test:e2e script" >&2; exit 2; }
  current=${TJ_E2E_CURRENT:-}
  if [[ -z "$current" ]]; then current=$(current_folder "$dir") || exit 2; fi
  cmd1="npm run build:faults && npm run build:releases && npx playwright test ${folders[*]} --grep @every-task"
  [[ -d "$current" ]] && cmd2="npx playwright test $(printf '%q' "$current") --grep-invert \"@every-task|@release-history\""

  echo "\$ $cmd1" >"$file"
  "$lock" bash -c "$cmd1" >>"$file" 2>&1
  ec1=$?
  echo "EXIT $ec1" >>"$file"
  if [[ -n "$cmd2" ]]; then
    echo "\$ $cmd2" >>"$file"
    "$lock" bash -c "$cmd2" >>"$file" 2>&1
    ec2=$?
    echo "EXIT $ec2" >>"$file"
  fi
  (( ec1 == 0 && ec2 == 0 )) || failed=1
  echo "== browser-task: \`$cmd1\` exit $ec1 -> $file"
  if [[ -n "$cmd2" ]]; then echo "== browser-task: \`$cmd2\` exit $ec2"; else echo "== browser-task: no $current folder, only the @every-task call ran"; fi
  awk '/^ *[0-9]+ (passed|failed|skipped|flaky|did not run)/ { n = $1; $1 = ""; k = $0; sub(/ *\(.*/, "", k); sub(/^ +/, "", k); t[k] += n }
       END { for (k in t) printf "  %d %s\n", t[k], k }' "$file" | sort -k2
}

browser_full() { suite browser 'npm run test:e2e'; }

# The tier browser-auto picks for <base>, then that tier's run.
browser_auto() {
  local tier
  tier=$(choose_tier "$1") || exit 2
  if [[ "$tier" == task ]]; then
    echo "browser tier: task (no changed path since $1 is on the full-tier list)"
    browser_task
  else
    echo "browser tier: full (first matching path since $1: ${tier#full: })"
    browser_full
  fi
}

checks_failed=0
case "$stage" in
  checks) checks_step ;;
  unit) suite unit 'npx vitest run --project unit --reporter=verbose' ;;
  integration) suite integration 'npx vitest run tests/integration --reporter=verbose' ;;
  browser) browser_full ;;
  browser-task) browser_task ;;
  browser-auto) browser_auto "$4" ;;
  *)
    checks_step
    if (( checks_failed )); then
      not_run unit integration
      [[ "$stage" == lane ]] || not_run browser
      exit 1
    fi
    unit_and_integration
    case "$stage" in
      '') browser_full ;;
      task) browser_task ;;
      auto) browser_auto "$4" ;;
    esac
    ;;
esac

exit $failed
