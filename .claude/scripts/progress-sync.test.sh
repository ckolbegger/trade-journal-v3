#!/bin/bash
# Test of progress-sync.sh. Each fixture is a scratch git repository (SYNC_ROOT) holding plan/ and commits made with
# --allow-empty, so only their subjects matter.
# Usage: progress-sync.test.sh [case-number]  (no argument runs every case).
# Cases: 1 an empty cell is filled with the task's own hashes, then each sub-task's, in the order git made them, a
# dry run changes nothing, and a table under a later heading is left alone; 2 each commit goes to the row with the longest matching ID (T9.10 not to T9.1, a T9.16-D1
# row takes T9.16-D1, T9.17-D1 goes to T9.17, T9.66.5 is its own row); 3 evidence, plan and words commits are not
# counted; 4 a cell with text keeps it unchanged and gets only the missing groups after "; "; 5 a second --write run
# adds nothing and leaves the file unchanged; 6 a commit of the deliverable that matches no row is reported and no
# row is added, and another deliverable's commits are ignored; 7 a missing breakdown exits 1 naming the folder;
# 8 D99P finds plan/D99-prefactor-*.md, and plain D99 skips a -prefactor- file and finds its own breakdown.
here=$(cd "$(dirname "$0")" && pwd)
ps="$here/progress-sync.sh"
t=$(mktemp -d)
trap 'rm -rf "$t"' EXIT
fail=0
bad() { echo "FAIL: $*"; fail=1; }
only=${1:-all}
want() { [[ $only == all || $only == "$1" ]]; }

# mkrepo <name> <table rows...>: a repository with a D99 breakdown whose Progress table holds the rows.
mkrepo() {
  local d="$t/$1"; shift
  mkdir -p "$d/plan"; git -C "$d" init -q
  { printf '# D99\n\n## 11. Progress\n\n| Task | Level | Status | Commits |\n|---|---|---|---|\n'; printf '%s\n' "$@"; printf '\n## 12. After\n\n| T9.1 | x | y | z |\n'; } >"$d/plan/D99-fixture.md"
}
# c <repo> <subject>: an empty commit; prints its first 8 hash characters.
c() { git -C "$t/$1" -c user.name=t -c user.email=t@t commit -q --allow-empty -m "$2" && git -C "$t/$1" rev-parse --short=8 HEAD; }
row() { grep -m1 "^| $2 |" "$t/$1/plan/D99-fixture.md"; }

if want 1; then
  mkrepo one '| T9.1 | Full | Done | |'
  a=$(c one 'feat(x): T9.1 the task'); b=$(c one 'fix(x): T9.1-B1 first fix'); e=$(c one 'test(x): T9.1-F1 follow-on'); f=$(c one 'fix(x): T9.1-B1 again'); g=$(c one 'fix(x): T9.1 more')
  before=$(cat "$t/one/plan/D99-fixture.md")
  out=$(SYNC_ROOT="$t/one" "$ps" D99 2>&1); code=$?
  [[ $code == 0 && $out == *"T9.1: fill"* && $(cat "$t/one/plan/D99-fixture.md") == "$before" ]] || bad "dry run wrong or changed the file (exit $code): $out"
  SYNC_ROOT="$t/one" "$ps" D99 --write >/dev/null 2>&1
  [[ $(row one T9.1) == "| T9.1 | Full | Done | \`$a\`, \`$g\`; B1 \`$b\`, \`$f\`; F1 \`$e\` |" ]] || bad "filled cell wrong: $(row one T9.1)"
  [[ $(tail -1 "$t/one/plan/D99-fixture.md") == "| T9.1 | x | y | z |" ]] || bad "a table under a later heading was changed"
fi

if want 2; then
  mkrepo two '| T9.1 | Full | Done | |' '| T9.10 | Full | Done | |' '| T9.16 | Full | Done | |' '| T9.16-D1 | Full | Done | |' '| T9.17 | Full | Done | |' '| T9.66 | Full | Done | |' '| T9.66.5 | Full | Done | |'
  a=$(c two 'feat(x): T9.10 ten'); b=$(c two 'feat(x): T9.16-D1 decision'); e=$(c two 'feat(x): T9.17-D1 decision'); f=$(c two 'refactor(x): T9.66.5 item 5'); g=$(c two 'feat(x): T9.1 one')
  SYNC_ROOT="$t/two" "$ps" D99 --write >/dev/null 2>&1
  [[ $(row two T9.1) == *"| \`$g\` |" && $(row two T9.10) == *"| \`$a\` |" ]] || bad "T9.10 and T9.1 mixed: $(row two T9.1) / $(row two T9.10)"
  [[ $(row two T9.16-D1) == *"| \`$b\` |" && $(row two T9.16) == *"| |" ]] || bad "T9.16-D1 not in its own row: $(row two T9.16-D1) / $(row two T9.16)"
  [[ $(row two T9.17) == *"| D1 \`$e\` |" ]] || bad "T9.17-D1 not in T9.17: $(row two T9.17)"
  [[ $(row two T9.66.5) == *"| \`$f\` |" && $(row two T9.66) == *"| |" ]] || bad "T9.66.5 not its own row: $(row two T9.66.5) / $(row two T9.66)"
fi

if want 3; then
  mkrepo three '| T9.1 | Full | Done | |'
  c three 'evidence(D99): T9.1 done' >/dev/null; c three 'plan(r1): T9.1 note' >/dev/null; c three 'words(D99): T9.1 word' >/dev/null
  out=$(SYNC_ROOT="$t/three" "$ps" D99 --write 2>&1)
  [[ $out == *"nothing to add"* && $(row three T9.1) == *"| |" ]] || bad "evidence, plan or words commits counted: $out"
fi

if want 4; then
  mkrepo four '| T9.1 | Full | Done | (the user) `aaaaaaaa`; B1 by hand |'
  a=$(c four 'feat(x): T9.1 the task'); b=$(c four 'fix(x): T9.1-B1 fix')
  sed -i.bak "s/aaaaaaaa/$a/" "$t/four/plan/D99-fixture.md"
  out=$(SYNC_ROOT="$t/four" "$ps" D99 --write 2>&1)
  [[ $(row four T9.1) == "| T9.1 | Full | Done | (the user) \`$a\`; B1 by hand; B1 \`$b\` |" ]] || bad "existing cell not kept with only the missing group added: $(row four T9.1) ($out)"
fi

if want 5; then
  mkrepo five '| T9.1 | Full | Done | |'
  c five 'feat(x): T9.1 the task' >/dev/null; c five 'fix(x): T9.1-B1 fix' >/dev/null
  SYNC_ROOT="$t/five" "$ps" D99 --write >/dev/null 2>&1
  before=$(cat "$t/five/plan/D99-fixture.md")
  out=$(SYNC_ROOT="$t/five" "$ps" D99 --write 2>&1); code=$?
  [[ $code == 0 && $out == *"nothing to add"* && $(cat "$t/five/plan/D99-fixture.md") == "$before" ]] || bad "second run changed something (exit $code): $out"
fi

if want 6; then
  mkrepo six '| T9.1 | Full | Done | |'
  a=$(c six 'feat(x): T9.4 no row'); c six 'feat(x): T8.1 other deliverable' >/dev/null
  before=$(cat "$t/six/plan/D99-fixture.md")
  out=$(SYNC_ROOT="$t/six" "$ps" D99 --write 2>&1)
  [[ $out == *"no row for: T9.4 $a"* && $out != *"T8.1"* && $(cat "$t/six/plan/D99-fixture.md") == "$before" ]] || bad "unmatched commit not reported, or a row added: $out"
fi

if want 7; then
  mkdir -p "$t/seven/plan"; git -C "$t/seven" init -q
  out=$(SYNC_ROOT="$t/seven" "$ps" D99 2>&1); code=$?
  [[ $code == 1 && $out == *"plan/D99-"* ]] || bad "missing breakdown not named (exit $code): $out"
fi

if want 8; then
  mkdir -p "$t/eight/plan"; git -C "$t/eight" init -q
  printf '# D99P\n\n## 11. Progress\n\n| Task | Level | Status | Commits |\n|---|---|---|---|\n| T99P.1 | Light | Done | |\n' >"$t/eight/plan/D99-prefactor-fixture.md"
  a=$(c eight 'feat(x): T99P.1 prefactor task')
  out=$(SYNC_ROOT="$t/eight" "$ps" D99P --write 2>&1)
  [[ $out == *"T99P.1: fill"* && $(grep -m1 '^| T99P.1 |' "$t/eight/plan/D99-prefactor-fixture.md") == *"\`$a\`"* ]] || bad "D99P did not write the -prefactor- breakdown: $out"
  out=$(SYNC_ROOT="$t/eight" "$ps" D99 2>&1); code=$?
  [[ $code == 1 && $out == *"plan/D99-"* ]] || bad "D99 found the -prefactor- file alone (exit $code): $out"
  printf '# D99\n\n## 11. Progress\n\n| Task | Level | Status | Commits |\n|---|---|---|---|\n| T99.1 | Full | Done | |\n' >"$t/eight/plan/D99-own.md"
  b=$(c eight 'feat(x): T99.1 own task')
  out=$(SYNC_ROOT="$t/eight" "$ps" D99 --write 2>&1)
  [[ $out == *"T99.1: fill"* && $(grep -m1 '^| T99.1 |' "$t/eight/plan/D99-own.md") == *"\`$b\`"* ]] || bad "D99 did not use its own breakdown beside the -prefactor- one: $out"
fi

[[ $fail == 0 ]] && echo "progress-sync.test.sh: all requested cases passed"
exit $fail
