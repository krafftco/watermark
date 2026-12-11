#!/usr/bin/env bash
# Start a workflow on main and wait for its verdict (#66, 16 Nov). A push made with the workflow's own token starts no
# other workflow, so the promotion starts the checks and the walk itself: `workflow_dispatch` is the one event that
# token may raise. The run lands on main at the promoted commit, so its checks show on that commit and in
# `actions/runs?branch=main`. Exit 0 only for a run that finished green; anything else raises an annotation.
#   bash scripts/ci-dispatch.sh <workflow file> <sha> <title> <minutes> [-f "inputs[key]=value" ...]
# Needs GH_TOKEN (actions: write) and GITHUB_REPOSITORY.
set -u
wf=$1 sha=$2 title=$3 mins=$4; shift 4
R=${GITHUB_REPOSITORY:?}
say() { echo "$*"; [ -n "${GITHUB_STEP_SUMMARY:-}" ] && echo "$*" >> "$GITHUB_STEP_SUMMARY"; return 0; }
fail() { echo "::error title=promote ($title)::$1"; say "**$title**: $1"; exit 1; }

# (11 Dec) A workflow started on main runs at whatever main is when GitHub reads the call. Asked a moment after the
# promotion's push, it read the old head: the checks ran on the commit before, none appeared at the promoted one, and the
# walk was skipped. So main is waited for first: up to two minutes, until it is the commit to be checked.
for i in $(seq 1 24); do
  at=$(gh api "repos/$R/branches/main" --jq '.commit.sha' 2>/dev/null)
  [ "$at" = "$sha" ] && break
  sleep 5
done
[ "$at" = "$sha" ] || fail "main is at ${at:0:8}, not ${sha:0:8}, two minutes after the push; $wf was not started."

since=$(date -u -d '-2 min' +%Y-%m-%dT%H:%M:%SZ)
# (10 Dec, #404) An input goes as -f "inputs[name]=value"; a bare -f name=value is a key GitHub does not know and it
# refuses the whole call (the live walk was refused this way on 8, 10 and 10 Dec, and its reason was thrown away here).
why=$(gh api -X POST "repos/$R/actions/workflows/$wf/dispatches" -f ref=main "$@" 2>&1 >/dev/null) || fail "GitHub refused to start $wf on main: $(echo "$why" | tr '\n' ' ' | cut -c1-300)"

id=""
for i in $(seq 1 30); do
  id=$(gh api "repos/$R/actions/workflows/$wf/runs?event=workflow_dispatch&branch=main&head_sha=$sha&per_page=10" \
    --jq "[.workflow_runs[] | select(.created_at >= \"$since\")] | sort_by(.created_at) | last | .id // empty" 2>/dev/null)
  [ -n "$id" ] && break
  sleep 10
done
[ -n "$id" ] || fail "$wf was asked to run on main at ${sha:0:8} and no run appeared in five minutes (main may have moved under it)."
url="https://github.com/$R/actions/runs/$id"
echo "$wf on ${sha:0:8}: $url"

st="" c=""
for i in $(seq 1 $((mins * 2))); do
  read -r st c < <(gh api "repos/$R/actions/runs/$id" --jq '"\(.status) \(.conclusion // "-")"' 2>/dev/null || echo "unknown -")
  [ "$st" = "completed" ] && break
  sleep 30
done
[ "$st" = "completed" ] || fail "$wf on main at ${sha:0:8} had not finished after $mins minutes: $url"
if [ "$c" != "success" ]; then
  bad=$(gh api "repos/$R/actions/runs/$id/jobs?filter=latest&per_page=50" --jq '[.jobs[] | select(.conclusion != "success") | "\(.name) \(.conclusion)"] | join(", ")' 2>/dev/null)
  fail "$wf on main at ${sha:0:8} is $c${bad:+ ($bad)}. The live house runs this commit: read the run's annotations, and roll back (scripts/rollback.sh) if the house is hurt. $url"
fi
say "**$title**: green on ${sha:0:8} ($url)"
