#!/usr/bin/env bash
# =============================================================================
# VinaX database · connect Turso and Cloudflare D1  (run by the owner, on the Mac)
#
#   backend/scripts/shards-setup.sh setup              D1 and Turso: two keys, tables, test, install
#   backend/scripts/shards-setup.sh move blobs         copies the group, compares both sides, and switches only when they match
#   backend/scripts/shards-setup.sh map blobs old      Supabase answers, both sides are written (setup starts here)
#   backend/scripts/shards-setup.sh map blobs new      the new database answers, both sides are still written (refused unless both match)
#   backend/scripts/shards-setup.sh map blobs done     the new database only (refused unless it already answers)
#   backend/scripts/shards-setup.sh show               the map the server uses now (it holds no key)
#
# What it asks for (typing is hidden, nothing is printed or saved on this Mac):
#   D1 token      Cloudflare → My Profile → API Tokens → Create Token → Custom token:
#                 Permissions  Account · D1 · Edit, for the account VinaX runs in
#   Turso token   app.turso.tech → vinax-blobs → Create Token (read and write, never expires)
#
# Each database is tested before anything is installed. The keys and SHARD_MAP
# go to the API server's env file (the old file is kept beside it, and put back
# when the server does not come up) and to the fallback Worker's secrets
# (wrangler opens the browser to sign in). setup also deploys this checkout's
# server code first, because an older one would refuse the map.
#
# Needs curl, jq, ssh and the server's key.
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")/.."
self="$PWD/scripts/$(basename "$0")"

: "${VINAX_VM:=ubuntu@129.225.84.151}"
: "${VINAX_VM_KEY:=$HOME/.ssh/vinax_oracle}"
: "${D1_URL:=https://api.cloudflare.com/client/v4/accounts/96ed1ed25a45fc3c1046a71083e6192d/d1/database/946ffbcf-9462-4392-88b6-ebfc357d04d0}"
: "${TURSO_URL:=libsql://vinax-blobs-sirimillavinay.aws-ap-south-1.turso.io}"

say() { printf '\n== %s\n' "$*"; }
die() { printf 'stopped: %s\n' "$*" >&2; exit 1; }

on_server() { ssh -i "$VINAX_VM_KEY" -o ConnectTimeout=15 "$VINAX_VM" "$@"; }

# The map names the keys as $D1_TOKEN and so on, so it holds no secret.
base_map() {
  jq -nc --arg d1 "$D1_URL" --arg turso "$TURSO_URL" '
    {shards: {d1: {kind: "d1", url: $d1, key: "$D1_TOKEN"}, turso: {kind: "libsql", url: $turso, key: "$TURSO_TOKEN"}},
     groups: {archive: {shards: ["d1"]}, blobs: {shards: ["turso"], read: "old", dualWrite: true}}}'
}
# What the server uses now, so changing one group never touches another.
current_map() {
  local m
  m=$(on_server "sudo grep '^SHARD_MAP=' /etc/vinax-api/env" | head -1 | sed -E "s/^SHARD_MAP='(.*)'\$/\1/")
  jq -e '.groups.archive and .groups.blobs' >/dev/null 2>&1 <<<"$m" || die "could not read the map the server uses now: run setup first"
  printf '%s' "$m"
}
# set_group <map> <group> <old|new|done>
set_group() {
  local read dual
  case "$3" in
    old) read=old dual=true ;;
    new) read=new dual=true ;;
    done) read=new dual=false ;;
    *) die "say old, new or done" ;;
  esac
  jq -ce --arg g "$2" --arg read "$read" --argjson dual "$dual" 'if .groups[$g] then .groups[$g].read = $read | .groups[$g].dualWrite = $dual else error("not set up") end' <<<"$1" 2>/dev/null \
    || die "the group \"$2\" is not set up on the server yet"
}

# Keys travel through file descriptors and stdin, never as arguments (`ps` shows those).
d1() { curl -sS -m 30 -X POST "$D1_URL/query" -H @<(printf 'authorization: Bearer %s' "$D1_TOKEN") -H 'content-type: application/json' -d @-; }
turso() { curl -sS -m 30 -X POST "${TURSO_URL/#libsql:/https:}/v2/pipeline" -H @<(printf 'authorization: Bearer %s' "$TURSO_TOKEN") -H 'content-type: application/json' -d @-; }

check_d1() {
  say "Cloudflare D1: tables"
  local r
  r=$(grep -v '^--' supabase/shards/archive.sqlite.sql | jq -Rsc '{sql: .}' | d1)
  jq -e '.success == true' >/dev/null <<<"$r" || die "D1 said: $(jq -r '.errors[0].message // .' <<<"$r")"
  # The same kind of request the server sends: a batch, with numbers as parameters.
  r=$(jq -nc '{batch: [
    {sql: "INSERT INTO event_archive (day, listener_id, part, n, data) VALUES (?, ?, ?, ?, ?) ON CONFLICT (day, listener_id, part) DO NOTHING", params: ["0000-00-00", "setup-test", 0, 7, "{}"]},
    {sql: "SELECT n, typeof(n) AS t FROM event_archive WHERE listener_id = ? LIMIT ? OFFSET ?", params: ["setup-test", 1, 0]},
    {sql: "DELETE FROM event_archive WHERE listener_id = ?", params: ["setup-test"]}]}' | d1)
  jq -e '.success == true and .result[1].results[0].n == 7 and .result[1].results[0].t == "integer"' >/dev/null <<<"$r" \
    || die "D1 did not store a test row: $(jq -c '.errors // .' <<<"$r" | head -c 300)"
  echo "ok"
}

check_turso() {
  say "Turso: tables"
  local r
  r=$(grep -v '^--' supabase/shards/blobs.sqlite.sql | jq -Rsc '{requests: [{type: "sequence", sql: .}, {type: "execute", stmt: {sql: "SELECT count(*) FROM account_backups"}}, {type: "close"}]}' | turso)
  jq -e '.results[0].type == "ok" and .results[1].type == "ok"' >/dev/null <<<"$r" || die "Turso said: $(jq -c '[.results[]?.error.message // empty]' <<<"$r" 2>/dev/null || head -c 300 <<<"$r")"
  echo "ok"
}

# The server's own code and keys do the copying; only counts come back.
shard_cli() {
  [ -x node_modules/.bin/esbuild ] || npm ci --no-audit --no-fund >/dev/null
  node_modules/.bin/esbuild scripts/shard-cli.ts --bundle --platform=node --format=cjs --log-level=error | on_server "sudo node - $1 $2 /etc/vinax-api/env"
}

# Reads NAME='value' lines on stdin, puts them in the server's env file, restarts, checks.
read -r -d '' REMOTE <<'SH' || true
set -euo pipefail
f="${ENV_FILE:-/etc/vinax-api/env}"
new=$(cat)
names=$(sed -E "s/=.*//" <<<"$new" | paste -sd '|' -)
bak="$f.bak-$(date +%Y%m%d-%H%M%S)"
$SUDO cp -p "$f" "$bak"
{ $SUDO grep -vE "^($names)=" "$bak" || true; printf '%s\n' "$new"; } | $SUDO tee "$f" >/dev/null
$RESTART
for _ in 1 2 3 4 5 6 7 8 9 10; do
  if curl -fsS "${HEALTH:-http://127.0.0.1:8787/__health}" >/dev/null 2>&1; then echo "server is up (old settings: $bak)"; exit 0; fi
  sleep 1
done
$SUDO cp -p "$bak" "$f"; $RESTART
echo "the server did not come up: old settings are back" >&2
exit 1
SH

install_server() {
  say "API server ($VINAX_VM)"
  on_server "SUDO=sudo RESTART='sudo systemctl restart vinax-api' bash -c $(printf '%q' "$REMOTE")"
}

deploy_server() {
  say "API server: deploying this code first"
  [ -x node_modules/.bin/esbuild ] || npm ci --no-audit --no-fund
  VINAX_VM="$VINAX_VM" VINAX_VM_KEY="$VINAX_VM_KEY" server/deploy/deploy.sh </dev/null
}

install_worker() {
  say "Fallback Worker (wrangler may open the browser to sign in)"
  # Standard input carries the secrets: the sign-in must not read it.
  npx wrangler whoami </dev/null 2>&1 | grep -q 'You are logged in' || npx wrangler login </dev/null
  npx wrangler secret bulk --config worker/wrangler.toml
}

case "${1:-}" in
  setup)
    read -rsp 'Cloudflare D1 token: ' D1_TOKEN; echo
    read -rsp 'Turso token: ' TURSO_TOKEN; echo
    [[ "$D1_TOKEN" =~ ^[A-Za-z0-9._-]+$ && "$TURSO_TOKEN" =~ ^[A-Za-z0-9._-]+$ ]] || die "a key is empty or has an unexpected character: copy it again"
    check_d1
    check_turso
    deploy_server
    m=$(base_map)
    printf "D1_TOKEN='%s'\nTURSO_TOKEN='%s'\nSHARD_MAP='%s'\n" "$D1_TOKEN" "$TURSO_TOKEN" "$m" | install_server
    D1_TOKEN="$D1_TOKEN" TURSO_TOKEN="$TURSO_TOKEN" SHARD_MAP="$m" jq -nc '{D1_TOKEN: env.D1_TOKEN, TURSO_TOKEN: env.TURSO_TOKEN, SHARD_MAP: env.SHARD_MAP}' | install_worker
    say "done: old activity starts moving with the next hourly clean-up"
    ;;
  move)
    [[ "${2:-}" == blobs ]] || die "say which group: move blobs"
    current_map >/dev/null
    say "Copying $2 and comparing both sides (on the API server)"
    shard_cli copy "$2" || die "both sides are not the same, so nothing was switched: the app still uses Supabase"
    "$self" map "$2" new
    ;;
  map)
    [[ "${2:-}" == blobs ]] || die "say which group: map blobs new"
    m=$(current_map)
    was=$(jq -r --arg g "$2" '.groups[$g] | if . == null then "" elif .read == "old" then "old" elif .dualWrite then "new" else "done" end' <<<"$m")
    case "$was:${3:-}" in
      old:new)
        say "Comparing both sides first"
        shard_cli check "$2" || die "both sides are not the same, so nothing was switched: run  move $2" ;;
      old:done) die "$2 is still read from Supabase: run  move $2  first" ;;
      done:old) die "Supabase's copy of $2 is out of date since the extra copies stopped: switching back would show old data" ;;
      done:new) die "$2 already uses only the new database" ;;
    esac
    m=$(set_group "$m" "$2" "${3:-}")
    # The Worker first, so no write misses the new side while the server changes over.
    SHARD_MAP="$m" jq -nc '{SHARD_MAP: env.SHARD_MAP}' | install_worker
    printf "SHARD_MAP='%s'\n" "$m" | install_server
    say "done: $2 is $3"
    ;;
  show) m=$(current_map); jq . <<<"$m" ;;
  *) sed -n '5,10p' "$0" | sed 's/^# *//'; exit 2 ;;
esac
