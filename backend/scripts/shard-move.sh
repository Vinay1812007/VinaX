#!/usr/bin/env bash
# =============================================================================
# VinaX database · copy a table group from Supabase to its own shards
#
#   backend/scripts/shard-move.sh ai|blobs [api base]
#
# Runs on the API server's own code (POST /api/admin/database, owner only):
#   1. shard_copy, page after page, until the group is done (upserts: safe to rerun)
#   2. shard_verify: row counts on both sides, and for blobs every key's version
#   3. shard_repair for the keys that differ, then verifies again
#
# The server refuses to copy unless SHARD_MAP has the group with read "old"
# and dualWrite true (README.md, "Four databases").
# Asks for a console session token (hidden), or reads
# ADMIN_TOKEN. The owner password works only while the human check is off. Needs curl and jq.
# =============================================================================
set -euo pipefail

group="${1:-}"
api="${2:-https://api.vinaxmusic.online}"
[[ "$group" == ai || "$group" == blobs ]] || { echo "usage: $0 ai|blobs [api base]" >&2; exit 2; }
if [[ -z "${ADMIN_TOKEN:-}" ]]; then read -rsp 'Console session token (starts with adm1.): ' ADMIN_TOKEN; echo; fi
: "${ADMIN_TOKEN:?set ADMIN_TOKEN (a console session token)}"

post() {
  curl -sS -X POST "$api/api/admin/database" \
    -H @<(printf 'authorization: Bearer %s' "$ADMIN_TOKEN") -H 'content-type: application/json' -d "$1"
}

table=null
offset=0
copied=0
while :; do
  body=$(jq -nc --arg g "$group" --argjson t "$table" --argjson o "$offset" \
    '{action: "shard_copy", group: $g, offset: $o} + (if $t == null then {} else {table: $t} end)')
  r=$(post "$body")
  if [[ "$(jq -r '.ok // false' <<<"$r")" != true ]]; then
    echo "copy stopped: $r" >&2
    echo "rerun the same command to continue (pages already copied are upserted again)" >&2
    exit 1
  fi
  n=$(jq -r '.copied' <<<"$r")
  copied=$((copied + n))
  printf '%-18s from %7s: %4s rows\n' "$(jq -r '.table' <<<"$r")" "$(jq -r '.offset' <<<"$r")" "$n"
  [[ "$(jq -c '.next' <<<"$r")" == null ]] && break
  table=$(jq -c '.next.table' <<<"$r")
  offset=$(jq -r '.next.offset' <<<"$r")
done
echo "copied $copied rows"

verify() {
  post "$(jq -nc --arg g "$group" '{action: "shard_verify", group: $g}')"
}
report() {
  jq -r '.tables[] | "  \(.table): Supabase \(.old) / shard \(.new)\(if ((.differ // []) | length) > 0 then "  (\(.differ | length) keys differ)" else "" end)"' <<<"$1"
}

v=$(verify)
echo "verify:"; report "$v"

# Re-copy the keys whose version differs (90 at most per call).
repaired=0
for t in $(jq -r '.tables[] | select((.differ // []) | length > 0) | .table' <<<"$v"); do
  jq -c --arg t "$t" '.tables[] | select(.table == $t) | .differ | [range(0; length; 90) as $i | .[$i:$i+90]] | .[]' <<<"$v" | while read -r keys; do
    post "$(jq -nc --arg g "$group" --arg t "$t" --argjson k "$keys" '{action: "shard_repair", group: $g, table: $t, keys: $k}')" >/dev/null
  done
  repaired=1
done
if [[ $repaired == 1 ]]; then
  v=$(verify)
  echo "after repair:"; report "$v"
fi
