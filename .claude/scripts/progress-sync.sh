#!/bin/bash
# progress-sync.sh <Dnn> [--write]: adds to the breakdown's Progress table the commits that git names for each task
# (retro D95, Q5 change 1), so no Commits cell is written by hand.
# - Reads the code commits on HEAD, oldest first: a subject "<type>(<scope>): <ID> ..." whose type is not evidence,
#   plan or words, where <ID> is a task ID such as T95.6, T95.66.5, T95.6-B1 or T95.7-F2-B1.
# - Gives each commit to the row whose Task ID is the longest equal to its ID or a prefix of it ending before a
#   hyphen: T95.10 never goes to T95.1, a T95.16-D1 row takes T95.16-D1, and T95.17-D1 with no row of its own goes
#   to T95.17.
# - A commit is missing from a row when no hash in its Commits cell starts the commit's hash. Missing commits are
#   written as the table writes them: the task's own hashes first, then each sub-task's ("B1 `<hash>`"), in the
#   order git made them, groups joined by "; ". An empty cell is filled; a cell with text gets the missing groups
#   after "; ". Existing text is never changed or reordered.
# - Prints one line per row with something to add ("T95.10: fill ..." or "T95.15: add ..."), then "no row for:" lines
#   for the deliverable's commits that match no row (no row is invented), or "nothing to add".
# Without --write it changes nothing; with --write it rewrites the breakdown with the additions. A second run adds
# nothing. The breakdown is found as status.sh finds it. SYNC_ROOT overrides the repository root (used by the tests).
d=${1:?usage: progress-sync.sh <Dnn> [--write]}
write=0; [[ ${2:-} == --write ]] && write=1
root=${SYNC_ROOT:-$(cd "$(dirname "$0")/../.." && pwd)}

shopt -s nullglob
plan=
# D10P (a name ending in P after its digits) is the prefactor's plan/D10-prefactor-*.md; any other name skips a
# "-prefactor-" file, so D10 never finds the prefactor's breakdown (P192).
prefactor=0; pat="$d-*.md"
if [[ $d =~ ^(D[0-9]+)P$ ]]; then prefactor=1; pat="${BASH_REMATCH[1]}-prefactor-*.md"; fi
for f in "$root"/plan/$pat; do
  [[ $f == *handoff.md ]] && continue
  [[ $prefactor == 0 && ${f##*/} == *-prefactor-* ]] && continue
  awk '/^## .*Progress/ { p = 1; next } /^#/ { p = 0 } p && /^\|/ { found = 1; exit } END { exit !found }' "$f" && { plan=$f; break; }
done
if [[ -z $plan ]]; then echo "progress-sync.sh: no breakdown with a Progress table, plan/$d-*.md in $root" >&2; exit 1; fi

out=$(mktemp); report=$(mktemp)
trap 'rm -f "$out" "$report"' EXIT
git -C "$root" log --reverse --format='%H %s' HEAD >"$out.git" || { rm -f "$out.git"; echo "progress-sync.sh: git log failed" >&2; exit 1; }
awk -v report="$report" '
  function trim(s) { gsub(/^[ \t]+|[ \t]+$/, "", s); return s }
  FNR == NR {
    sha = $1; subj = substr($0, length(sha) + 2)
    if (!match(subj, /^[a-z]+(\([^)]*\))?!?: /)) next
    type = subj; sub(/[(!:].*/, "", type)
    if (type == "evidence" || type == "plan" || type == "words") next
    rest = substr(subj, RLENGTH + 1)
    if (!match(rest, /^T[0-9][0-9A-Z]*(\.[0-9]+)+(-[A-Z][0-9]+)*/)) next
    id = substr(rest, 1, RLENGTH); after = substr(rest, RLENGTH + 1, 1)
    if (after != "" && after !~ /[ ,:;)]/) next
    nc++; cid[nc] = id; csha[nc] = sha
    next
  }
  { line[++nl] = $0 }
  /^## .*Progress/ { inprog = 1; hdr = 0; next }
  /^#/ { inprog = 0; next }
  inprog && /^\|/ {
    nf = split($0, f, "|")
    if (!hdr) { for (i = 2; i < nf; i++) col[trim(f[i])] = i; hdr = 1; next }
    if ($0 ~ /^\|[ \t]*-/) next
    if (!("Task" in col) || !("Commits" in col)) next
    t = trim(f[col["Task"]]); if (t == "") next
    nr++; rid[nr] = t; rline[nr] = nl; rcell[nr] = trim(f[col["Commits"]])
    if (prefix == "" && match(t, /^T[0-9][0-9A-Z]*\./)) prefix = substr(t, 1, RLENGTH)
    next
  }
  inprog && hdr && !/^\|/ && NF { hdr = 0 }
  END {
    for (c = 1; c <= nc; c++) {
      best = 0
      for (r = 1; r <= nr; r++)
        if ((cid[c] == rid[r] || index(cid[c], rid[r] "-") == 1) && (!best || length(rid[r]) > length(rid[best]))) best = r
      if (!best) { if (prefix != "" && index(cid[c], prefix) == 1) unmatched = unmatched "no row for: " cid[c] " " substr(csha[c], 1, 8) "\n"; continue }
      if (index(rcell[best], substr(csha[c], 1, 7))) continue
      label = (cid[c] == rid[best]) ? "" : substr(cid[c], length(rid[best]) + 2)
      key = best SUBSEP label
      if (!(key in grp)) { ng[best]++; gl[best, ng[best]] = label; grp[key] = "" }
      grp[key] = grp[key] (grp[key] == "" ? "" : ", ") "`" substr(csha[c], 1, 8) "`"
    }
    for (r = 1; r <= nr; r++) {
      if (!ng[r]) continue
      add = ""
      if ((r SUBSEP "") in grp) add = grp[r, ""]
      for (g = 1; g <= ng[r]; g++) if (gl[r, g] != "") add = add (add == "" ? "" : "; ") gl[r, g] " " grp[r, gl[r, g]]
      cell = (rcell[r] == "") ? add : rcell[r] "; " add
      print rid[r] ": " (rcell[r] == "" ? "fill " : "add ") add > report
      n = split(line[rline[r]], f, "|"); s = ""
      for (i = 1; i <= n; i++) s = s (i > 1 ? "|" : "") (i == col["Commits"] ? " " cell " " : f[i])
      line[rline[r]] = s; changed = 1
    }
    printf "%s", unmatched > report
    for (i = 1; i <= nl; i++) print line[i]
    exit changed ? 0 : 3
  }
' "$out.git" "$plan" >"$out"; rc=$?
rm -f "$out.git"
if [[ $rc != 0 && $rc != 3 ]]; then echo "progress-sync.sh: could not read $plan" >&2; exit 1; fi
if [[ -s $report ]]; then cat "$report"; fi
if [[ $rc == 3 ]]; then echo "nothing to add"; exit 0; fi
if (( write )); then cp "$out" "$plan" && echo "written: ${plan#"$root"/}"; else echo "(dry run: --write adds these)"; fi
