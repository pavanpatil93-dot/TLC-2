#!/usr/bin/env bash
# TLC atomic execution lock (TLC-ULTRA-AUTO-MASTER-P004)
#
# Each lock is a ref on GitHub: refs/tlc-locks/<scope>. The ref points to an
# empty-tree commit whose message holds the lock record as JSON:
#   {"state":"held|released","owner":"DEV03-AUTO","run_id":"...","task":"...",
#    "acquired_at":"ISO","expires_at":"ISO","recovered_from":"run_id|null"}
#
# Atomicity: every state change is a NON-FORCE `git push` of a new commit
# whose parent is the tip we just read. The server applies ref updates with an
# old-value check under a lock, so concurrent writers race safely: exactly one
# push wins; losers get "rejected (non-fast-forward)" / "fetch first".
# Creating a missing ref with a parentless commit is also atomic (a second
# creator is rejected because its commit does not descend from the winner).
# refs/tlc-locks/* is outside refs/heads, so it creates no branches and
# triggers no GitHub Actions workflows.
#
# Usage (run inside a clone of pavanpatil93-dot/TLC-2):
#   tlc-lock.sh acquire <scope> <owner> <run_id> <ttl_minutes> [task]
#   tlc-lock.sh renew   <scope> <owner> <run_id> <ttl_minutes>
#   tlc-lock.sh release <scope> <owner> <run_id> [note]
#   tlc-lock.sh status  <scope>
#   tlc-lock.sh list
#   tlc-lock.sh conflicts <own_branch> <file>...   # open-PR file overlap check
#
# Exit codes: 0 ok | 2 LOCKED (held by another, not expired) | 3 LOST_RACE
#             4 NOT_OWNER (release/renew of a lock you do not hold)
#             5 CONFLICT (files overlap another open PR) | 1 usage/other error
set -euo pipefail

REMOTE="${TLC_LOCK_REMOTE:-origin}"
NS="refs/tlc-locks"
now_iso() { date -u +%Y-%m-%dT%H:%M:%SZ; }
plus_min() { date -u -d "+$1 minutes" +%Y-%m-%dT%H:%M:%SZ; }
empty_tree() { git hash-object -t tree -w /dev/null; }

fetch_tip() { # prints tip sha or empty
  local scope="$1" line
  line=$(git ls-remote "$REMOTE" "$NS/$scope" | awk '{print $1}')
  if [ -n "$line" ]; then
    git fetch -q "$REMOTE" "+$NS/$scope:refs/remotes/tlc-locks/$scope" >/dev/null 2>&1 || true
  fi
  printf '%s' "$line"
}
record() { git log -1 --format=%B "$1"; }
field() { python3 -c 'import json,sys; d=json.loads(sys.stdin.read() or "{}"); v=d.get(sys.argv[1]); print("" if v is None else v)' "$1"; }

write_rec() { # scope parent_sha_or_empty json -> push; returns 0 ok, 3 race
  local scope="$1" parent="$2" json="$3" sha
  if [ -n "$parent" ]; then
    sha=$(git commit-tree "$(empty_tree)" -p "$parent" -m "$json")
  else
    sha=$(git commit-tree "$(empty_tree)" -m "$json")
  fi
  if git push -q --no-verify "$REMOTE" "$sha:$NS/$scope" 2>/tmp/tlc-lock-push.err; then
    return 0
  fi
  cat /tmp/tlc-lock-push.err >&2
  return 3
}

mkjson() { # state owner run_id task acquired expires recovered note
  python3 - "$@" <<'PY'
import json,sys
k=["state","owner","run_id","task","acquired_at","expires_at","recovered_from","note"]
print(json.dumps({a:(b if b!="" else None) for a,b in zip(k,sys.argv[1:])}, sort_keys=True))
PY
}

cmd="${1:-}"; shift || true
case "$cmd" in
  acquire)
    scope="$1"; owner="$2"; run="$3"; ttl="$4"; task="${5:-}"
    tip=$(fetch_tip "$scope"); recovered=""
    if [ -n "$tip" ]; then
      rec=$(record "$tip"); st=$(field state <<<"$rec"); exp=$(field expires_at <<<"$rec")
      holder=$(field owner <<<"$rec"); hrun=$(field run_id <<<"$rec")
      if [ "$st" = "held" ]; then
        if [ -n "$exp" ] && [ "$(date -u -d "$exp" +%s)" -gt "$(date -u +%s)" ]; then
          if [ "$hrun" = "$run" ]; then echo "OK already held by $owner/$run"; exit 0; fi
          echo "LOCKED $scope held by $holder run=$hrun until $exp"; exit 2
        fi
        recovered="$hrun"; echo "STALE lock on $scope from $holder run=$hrun expired $exp; recovering" >&2
      fi
    fi
    json=$(mkjson held "$owner" "$run" "$task" "$(now_iso)" "$(plus_min "$ttl")" "$recovered" "")
    if write_rec "$scope" "$tip" "$json"; then echo "ACQUIRED $scope $json"; exit 0; fi
    echo "LOST_RACE $scope"; exit 3 ;;
  renew)
    scope="$1"; owner="$2"; run="$3"; ttl="$4"
    tip=$(fetch_tip "$scope"); [ -n "$tip" ] || { echo "NOT_OWNER $scope (missing)"; exit 4; }
    rec=$(record "$tip")
    [ "$(field run_id <<<"$rec")" = "$run" ] && [ "$(field state <<<"$rec")" = "held" ] || { echo "NOT_OWNER $scope: $rec"; exit 4; }
    json=$(mkjson held "$owner" "$run" "$(field task <<<"$rec")" "$(field acquired_at <<<"$rec")" "$(plus_min "$ttl")" "$(field recovered_from <<<"$rec")" "renewed $(now_iso)")
    write_rec "$scope" "$tip" "$json" && { echo "RENEWED $scope"; exit 0; }
    echo "LOST_RACE $scope"; exit 3 ;;
  release)
    scope="$1"; owner="$2"; run="$3"; note="${4:-}"
    tip=$(fetch_tip "$scope"); [ -n "$tip" ] || { echo "NOT_OWNER $scope (missing)"; exit 4; }
    rec=$(record "$tip")
    [ "$(field run_id <<<"$rec")" = "$run" ] && [ "$(field state <<<"$rec")" = "held" ] || { echo "NOT_OWNER $scope: $rec"; exit 4; }
    json=$(mkjson released "$owner" "$run" "$(field task <<<"$rec")" "$(field acquired_at <<<"$rec")" "$(now_iso)" "" "$note")
    write_rec "$scope" "$tip" "$json" && { echo "RELEASED $scope"; exit 0; }
    echo "LOST_RACE $scope"; exit 3 ;;
  status)
    tip=$(fetch_tip "$1"); [ -n "$tip" ] && record "$tip" || echo '{"state":"absent"}' ;;
  list)
    git ls-remote "$REMOTE" "$NS/*" | while read -r sha ref; do
      git fetch -q "$REMOTE" "+$ref:refs/remotes/tlc-locks/${ref#$NS/}" >/dev/null 2>&1 || true
      printf '%s %s\n' "${ref#$NS/}" "$(record "$sha" | tr -d '\n')"
    done ;;
  conflicts)
    own="$1"; shift
    gh pr list --state open --limit 100 --json number,headRefName,files \
      | python3 -c '
import json,sys,fnmatch
own=sys.argv[1]; mine=set(sys.argv[2:]); hits=[]
for pr in json.load(sys.stdin):
    if pr["headRefName"]==own: continue
    for f in pr.get("files") or []:
        if f["path"] in mine: hits.append("#%s %s: %s" % (pr["number"], pr["headRefName"], f["path"]))
print("\n".join(hits) if hits else "NO_CONFLICT")
sys.exit(5 if hits else 0)' "$own" "$@" ;;
  *) sed -n '2,30p' "$0"; exit 1 ;;
esac
