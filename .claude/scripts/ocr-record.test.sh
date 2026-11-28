#!/bin/bash
# Test of ocr-record.sh. Fixtures sit in a scratch repository root (RECORD_ROOT) holding evidence/.
# Usage: ocr-record.test.sh [case-number]  (no argument runs every case).
# Cases: 1 a clean run is copied under the reviewed head's hash and its line goes at the end of the task's section;
# 2 a run with findings needs the table, which follows its line, and without one nothing is written; 3 a run that is
# not complete, or lists failed items, is refused and nothing is written; 4 a second run changes nothing; 5 a task with
# no heading gets one at the end of the file, "##" for a task and "###" for a sub-task; 6 the evidence folder comes
# from the task ID (T5R.1 -> D05R, T2.2 -> D02) and an ID it cannot read is refused; 7 an existing copy with other
# content is refused.
here=$(cd "$(dirname "$0")" && pwd)
rec="$here/ocr-record.sh"
t=$(mktemp -d)
trap 'rm -rf "$t"' EXIT
fail=0
bad() { echo "FAIL: $*"; fail=1; }
only=${1:-all}
want() { [[ $only == all || $only == "$1" ]]; }

# ocrjson <file> <status> <failed> <comments> <head>: a minimal ocr output.
ocrjson() {
  jq -n --arg s "$2" --argjson f "$3" --argjson c "$4" --arg h "$5" \
    '{status: $s, session_id: "abcdef0123456789", summary: {files_reviewed: 3, comments: $c},
      comments: [range($c) | {path: "src/x.ts", content: "x"}],
      manifest: {input: {resolved_head: $h}, coverage: {failed: [range($f) | {path: "src/y.ts"}]}}}' >"$1"
}
# mkroot <name> <evidence folder>: a root whose structural.md has two task sections.
mkroot() {
  mkdir -p "$t/$1/evidence/$2"
  printf '# Structural\n\n## T9.1\n\nNotes one.\n\n### T9.1-B1\n\nNotes B1.\n\n## T9.2\n\nNotes two.\n' >"$t/$1/evidence/$2/structural.md"
}
H=1234567890abcdef1234567890abcdef12345678

if want 1; then
  mkroot one D09; ocrjson "$t/clean.json" complete 0 0 $H
  out=$(RECORD_ROOT="$t/one" "$rec" T9.1 "$t/clean.json" 2>&1); code=$?
  [[ $code == 0 ]] || bad "clean run exited $code: $out"
  cmp -s "$t/clean.json" "$t/one/evidence/D09/ocr/T9.1-12345678.json" || bad "raw file not copied under the head's hash"
  want_text=$(printf '## T9.1\n\nNotes one.\n\nocr of T9.1 (session abcdef01): complete, 3 files, no findings. `evidence/D09/ocr/T9.1-12345678.json`.\n\n### T9.1-B1')
  [[ $(cat "$t/one/evidence/D09/structural.md") == *"$want_text"* ]] || bad "line not at the end of the task's section: $(cat "$t/one/evidence/D09/structural.md")"
fi

if want 2; then
  mkroot two D09; ocrjson "$t/found.json" complete 0 2 $H
  printf '| Severity | Claim |\n|---|---|\n| high | x |\n' >"$t/table.md"
  out=$(RECORD_ROOT="$t/two" "$rec" T9.2 "$t/found.json" 2>&1); code=$?
  [[ $code == 2 && $out == *"no table"* ]] || bad "findings without a table not refused (exit $code): $out"
  [[ ! -e "$t/two/evidence/D09/ocr" && $(grep -c ocr "$t/two/evidence/D09/structural.md") == 0 ]] || bad "a refused run wrote something"
  RECORD_ROOT="$t/two" "$rec" T9.2 "$t/found.json" "$t/table.md" >/dev/null 2>&1 || bad "run with a table failed"
  want_text=$(printf 'Notes two.\n\nocr of T9.2 (session abcdef01): complete, 3 files, 2 findings. `evidence/D09/ocr/T9.2-12345678.json`.\n\n| Severity | Claim |\n|---|---|\n| high | x |')
  [[ $(cat "$t/two/evidence/D09/structural.md") == *"$want_text" ]] || bad "table does not follow the line: $(cat "$t/two/evidence/D09/structural.md")"
fi

if want 3; then
  mkroot three D09; ocrjson "$t/partial.json" partial 0 0 $H; ocrjson "$t/failed.json" complete 1 0 $H
  before=$(cat "$t/three/evidence/D09/structural.md")
  out=$(RECORD_ROOT="$t/three" "$rec" T9.1 "$t/partial.json" 2>&1); code=$?
  [[ $code == 2 && $out == *"not complete"* ]] || bad "partial run not refused (exit $code): $out"
  out=$(RECORD_ROOT="$t/three" "$rec" T9.1 "$t/failed.json" 2>&1); code=$?
  [[ $code == 2 && $out == *"failed item"* ]] || bad "run with failed items not refused (exit $code): $out"
  [[ ! -e "$t/three/evidence/D09/ocr" && $(cat "$t/three/evidence/D09/structural.md") == "$before" ]] || bad "a refused run wrote something"
fi

if want 4; then
  mkroot four D09; ocrjson "$t/clean4.json" complete 0 0 $H
  RECORD_ROOT="$t/four" "$rec" T9.1 "$t/clean4.json" >/dev/null 2>&1
  before=$(cat "$t/four/evidence/D09/structural.md")
  out=$(RECORD_ROOT="$t/four" "$rec" T9.1 "$t/clean4.json" 2>&1); code=$?
  [[ $code == 0 && $out == *"already recorded"* && $(cat "$t/four/evidence/D09/structural.md") == "$before" ]] || bad "second run changed something (exit $code): $out"
fi

if want 5; then
  mkroot five D09; ocrjson "$t/clean5.json" complete 0 0 $H
  RECORD_ROOT="$t/five" "$rec" T9.3 "$t/clean5.json" >/dev/null 2>&1 || bad "new task heading run failed"
  RECORD_ROOT="$t/five" "$rec" T9.3-B1 "$t/clean5.json" >/dev/null 2>&1 || bad "new sub-task heading run failed"
  s=$(cat "$t/five/evidence/D09/structural.md")
  want_text=$(printf 'Notes two.\n\n## T9.3\n\nocr of T9.3 (session abcdef01): complete, 3 files, no findings. `evidence/D09/ocr/T9.3-12345678.json`.\n\n### T9.3-B1\n\nocr of T9.3-B1 ')
  [[ $s == *"$want_text"* ]] || bad "headings not added at the end: $s"
fi

if want 6; then
  mkdir -p "$t/six/evidence/D05R" "$t/six/evidence/D02"; ocrjson "$t/clean6.json" complete 0 0 $H
  RECORD_ROOT="$t/six" "$rec" T5R.1 "$t/clean6.json" >/dev/null 2>&1 && [[ -f "$t/six/evidence/D05R/ocr/T5R.1-12345678.json" ]] || bad "T5R.1 did not go to D05R"
  RECORD_ROOT="$t/six" "$rec" T2.2-B1 "$t/clean6.json" >/dev/null 2>&1 && [[ -f "$t/six/evidence/D02/ocr/T2.2-B1-12345678.json" ]] || bad "T2.2-B1 did not go to D02"
  out=$(RECORD_ROOT="$t/six" "$rec" X9.1 "$t/clean6.json" 2>&1); code=$?
  [[ $code == 2 && $out == *"task must look like"* ]] || bad "unreadable ID not refused (exit $code): $out"
fi

if want 7; then
  mkroot seven D09; ocrjson "$t/clean7.json" complete 0 0 $H
  mkdir -p "$t/seven/evidence/D09/ocr"; echo other >"$t/seven/evidence/D09/ocr/T9.1-12345678.json"
  out=$(RECORD_ROOT="$t/seven" "$rec" T9.1 "$t/clean7.json" 2>&1); code=$?
  [[ $code == 2 && $out == *"other content"* && $(cat "$t/seven/evidence/D09/ocr/T9.1-12345678.json") == other ]] || bad "existing copy with other content not refused (exit $code): $out"
fi

[[ $fail == 0 ]] && echo "ocr-record.test.sh: all requested cases passed"
exit $fail
