#!/usr/bin/env bash
# =============================================================================
# VinaX database · move old usage events out of Supabase's `events`
#
#   backend/scripts/events-archive.sh [days] [api base]
#
# Each finished India day, oldest first: copied raw to the archive (a file
# on the server), counted there, then moved to the compact history. The hourly clean-up
# does one day a run; this is for the first time, when weeks are waiting.
# Moves at most [days] days (default 5) and prints the database's size after
# every day, so a first run can be watched and stopped. Stops at any problem;
# running it again is safe. Asks for a console session token (hidden), or reads
# ADMIN_TOKEN. The owner password works only while the human check is off.
# Needs curl and jq.
# =============================================================================
set -euo pipefail

days="${1:-5}"
api="${2:-https://api.vinaxmusic.online}"
[[ "$days" =~ ^[0-9]+$ ]] || { echo "usage: $0 [days] [api base]" >&2; exit 2; }
if [[ -z "${ADMIN_TOKEN:-}" ]]; then read -rsp 'Console session token (starts with adm1.): ' ADMIN_TOKEN; echo; fi
: "${ADMIN_TOKEN:?set ADMIN_TOKEN (a console session token)}"

# The token goes in through a file descriptor, so it never shows in `ps`.
call() { curl -sS -H @<(printf 'authorization: Bearer %s' "$ADMIN_TOKEN") -H 'content-type: application/json' "$@"; }

for ((i = 0; i < days; i++)); do
  r=$(call -X POST "$api/api/admin/database" -d '{"action":"events_archive","days":1}')
  if [[ "$(jq -r '.ok // false' <<<"$r")" != true ]]; then
    echo "stopped: $(jq -r '.reason // .error // "no answer"' <<<"$r")" >&2
    exit 1
  fi
  if [[ "$(jq '.days | length' <<<"$r")" == 0 ]]; then echo "nothing left to move (the newest $(jq .rawDays <<<"$r") days stay raw)"; exit 0; fi
  size=$(call "$api/api/admin/database" | jq -r '.databases[] | "\(.provider) \(if .bytes then (.bytes / 1048576 | floor | tostring) + " MB" else "?" end)"' | paste -sd ' ' -)
  printf '%s  %6s events moved   %s\n' "$(jq -r '.days[0]' <<<"$r")" "$(jq -r .events <<<"$r")" "$size"
  [[ "$(jq -r .more <<<"$r")" == true ]] || { echo "done: the newest $(jq .rawDays <<<"$r") days stay raw"; exit 0; }
done
echo "more days are waiting: run it again"
