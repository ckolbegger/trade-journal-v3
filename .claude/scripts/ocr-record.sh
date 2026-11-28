#!/bin/bash
# ocr-record.sh <task> <ocr.json> [table.md]: records one ocr review as task evidence (retro D95, Q5 change 1).
# - Copies the raw output to evidence/D<nn>/ocr/<task>-<sha>.json, where <nn> comes from the task ID as tdd.sh
#   reads it (T95.6 -> D95, T2.2 -> D02, T5R.1 -> D05R) and <sha> is the first 8 characters of the reviewed head
#   (manifest.input.resolved_head).
# - Adds the line "ocr of <task> (session <id>): complete, <n> files, <k> findings. `<path>`." to
#   evidence/D<nn>/structural.md, followed by table.md when given (the ocr-review agent's findings table, which
#   holds the Valid, Doubtful and Wrong verdicts the raw file lacks). The text goes at the end of the task's
#   section (its "## <task>" or "### <task>" heading, up to the next heading); with no such heading, a new one is
#   added at the end of the file ("##" for a task, "###" for a sub-task such as T95.6-B1).
# Refuses (exit 2), writing nothing: a run whose status is not "complete" or that lists failed items; a run with
# findings and no table; a task ID it cannot read; a missing evidence folder; an existing copy with other content.
# Running it again for the same file changes nothing (exit 0, "already recorded").
# RECORD_ROOT overrides the repository root (used by the tests).
task=${1:?usage: ocr-record.sh <task> <ocr.json> [table.md]}
json=${2:?usage: ocr-record.sh <task> <ocr.json> [table.md]}
table=${3:-}
root=${RECORD_ROOT:-$(cd "$(dirname "$0")/../.." && pwd)}
die() { echo "ocr-record.sh: $*" >&2; exit 2; }

[[ $task =~ ^T([0-9]+)([A-Z][A-Z0-9]*)?\.[0-9] && $task =~ ^[A-Za-z0-9._-]+$ ]] || die "task must look like T<n>.<m> (T95.6, T5R.1, T95.6-B1), got: $task"
[[ $task =~ ^T([0-9]+)([A-Z][A-Z0-9]*)?\. ]]
dir=$(printf 'evidence/D%02d%s' "$((10#${BASH_REMATCH[1]}))" "${BASH_REMATCH[2]}")
[[ -d $root/$dir ]] || die "no evidence folder $dir"
[[ -f $json ]] || die "no file $json"
[[ -z $table || -f $table ]] || die "no table file $table"

read -r status failed head session files comments < <(jq -r '[.status, ((.manifest.coverage.failed // []) | length), (.manifest.input.resolved_head // ""), (.session_id // ""), (.summary.files_reviewed // 0), (.summary.comments // (.comments | length))] | map(tostring) | join(" ")' "$json" 2>/dev/null) || die "cannot read $json as ocr output"
[[ $status == complete ]] || die "the run's status is \"$status\", not complete: rerun the review"
[[ $failed == 0 ]] || die "the run lists $failed failed item(s): rerun the review"
[[ ${#head} -ge 8 ]] || die "no reviewed head (manifest.input.resolved_head) in $json"
(( comments == 0 )) || [[ -n $table ]] || die "$comments finding(s) and no table: pass the ocr-review agent's table"

rel="$dir/ocr/$task-${head:0:8}.json"
dest="$root/$rel"
if [[ -f $dest ]]; then cmp -s "$json" "$dest" || die "$rel exists with other content"
else mkdir -p "$root/$dir/ocr" && cp "$json" "$dest" || die "cannot copy to $rel"; fi

st="$root/$dir/structural.md"
touch "$st"
if grep -qF "\`$rel\`" "$st"; then echo "already recorded: $rel"; exit 0; fi

plural() { if (( $1 == 1 )); then echo "1 $2"; else echo "$1 $2s"; fi; }
if (( comments == 0 )); then found="no findings"; else found=$(plural "$comments" finding); fi
block=$(mktemp)
trap 'rm -f "$block"' EXIT
{ echo
  echo "ocr of $task (session ${session:0:8}): complete, $(plural "$files" file), $found. \`$rel\`."
  if [[ -n $table ]]; then echo; cat "$table"; fi
} >"$block"

level='##'; [[ $task == *-* ]] && level='###'
out=$(mktemp)
awk -v task="$task" -v level="$level" -v block="$block" '
  # Blank lines are held back, so the block follows the last text of the section with one blank line.
  function emit() { while ((getline l < block) > 0) print l; close(block); done = 1 }
  function flush() { for (; nb > 0; nb--) print "" }
  /^[ \t]*$/ { nb++; next }
  /^#/ { h = $0; sub(/^#+[ \t]+/, "", h); sub(/[ \t]+$/, "", h)
         if (in_sec && !done) { emit(); nb = 1 }
         in_sec = (h == task && !done) }
  { flush(); print }
  END { if (!done) { if (!in_sec) { print ""; print level " " task }; emit() } else flush() }
' "$st" >"$out" && mv "$out" "$st" || { rm -f "$out"; die "cannot write $st"; }
echo "recorded: $rel in $dir/structural.md"
