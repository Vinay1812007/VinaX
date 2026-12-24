#!/usr/bin/env bash
# Put the newest server build on this server. Run every 2 minutes by
# vinax-server.timer; does nothing when the newest build is already here.
#
# The build is made on GitHub (.github/workflows/server-deploy.yml) and kept as
# the one file of the `server` pre-release. This server fetches it, so GitHub
# needs no key to this server and no port is opened for it.
#
#   server-update.sh            fetch, switch and restart when there is a new build
#   server-update.sh rollback   go back to the code before (stays until the next new build)
#
# A build that does not come up is taken back at once and not tried again.
# Runs as root (it restarts the service), so it lives in /usr/local/lib/vinax:
# the `vinax` user can write /opt/vinax-api.
set -euo pipefail
umask 022
app="${SERVER_APP:-/opt/vinax-api}"
state="${SERVER_STATE:-/var/lib/vinax-server}"
health="${SERVER_HEALTH:-http://127.0.0.1:8787/__health}"
repo="${GITHUB_REPO:-Vinay1812007/VinaX}"
api="https://api.github.com/repos/$repo"
files=(vinax-api.mjs.map vinax-api.mjs)
mkdir -p "$state/before"
exec 9> "$state/.lock"
if [ "${1:-}" = rollback ]; then flock -w 120 9; else flock -n 9 || exit 0; fi

# Copied beside the live file and renamed over it.
put() {
  local f
  for f in "${files[@]}"; do
    install -m 0644 "$1/$f" "$app/$f.new"
    mv -fT "$app/$f.new" "$app/$f"
  done
}
answers() { curl -fsS -m 3 "$health" >/dev/null 2>&1; }
# Restart, wait up to 20 s for an answer, then make sure the same process still answers 8 s later.
restart() {
  local pid
  systemctl restart vinax-api || return 1
  for _ in $(seq 20); do sleep 1; if answers; then break; fi; done
  answers || return 1
  pid="$(systemctl show -p MainPID --value vinax-api)"
  sleep 8
  [ "$pid" = "$(systemctl show -p MainPID --value vinax-api)" ] && answers
}

live="$(cat "$state/live" 2>/dev/null || true)"
if [ "${1:-}" = rollback ]; then
  [ -s "$state/before/vinax-api.mjs" ] || { echo "no earlier code here" >&2; exit 1; }
  # `live` stays: it is the newest build, already dealt with, so the timer leaves this alone.
  put "$state/before"
  restart || { echo "server: the earlier code did not come up" >&2; exit 1; }
  echo "server: back to the code before"
  exit 0
fi

: "${GITHUB_TOKEN:=$(sed -nE "s/^GITHUB_TOKEN=['\"]?([^'\"]+)['\"]?$/\1/p" "${VINAX_ENV_FILE:-/etc/vinax-api/env}")}"
# The token goes in through a file descriptor, so it never shows in `ps`.
gh_get() { curl -fsSL --connect-timeout 10 --speed-limit 1000 --speed-time 20 --retry 3 --retry-all-errors -m "$1" -H @<(printf 'authorization: Bearer %s' "$GITHUB_TOKEN") -H "accept: $2" -H 'user-agent: VinaX-Server' "${@:3}"; }

asset="$(gh_get 30 application/vnd.github+json "$api/releases/tags/server" | jq -c '[.assets[] | select(.name == "server.tar.zst" and .state == "uploaded")][0] // empty')"
[ -n "$asset" ] || exit 0 # Nothing published yet, or a new file is on its way up.
id="$(jq -r .id <<<"$asset")"
sha="$(jq -r '.digest // ""' <<<"$asset")"
[ "$id" != "$live" ] || exit 0
[[ "$id" =~ ^[0-9]+$ && "$sha" =~ ^sha256:[0-9a-f]{64}$ ]] || { echo "server: build has no usable id or checksum" >&2; exit 1; }

tmp="$(mktemp -d "$state/.new.XXXXXX")"
trap 'rm -rf "$tmp"' EXIT
gh_get 120 application/octet-stream "$api/releases/assets/$id" -o "$tmp/server.tar.zst"
echo "${sha#sha256:}  $tmp/server.tar.zst" | sha256sum -c --quiet
mkdir "$tmp/new"
tar --zstd -xf "$tmp/server.tar.zst" -C "$tmp/new" --no-same-owner --no-same-permissions "${files[@]}"
for f in "${files[@]}"; do
  [ -f "$tmp/new/$f" ] && [ ! -L "$tmp/new/$f" ] && [ -s "$tmp/new/$f" ] || { echo "server: build $id has no $f" >&2; exit 1; }
done
node --check "$tmp/new/vinax-api.mjs"

for f in "${files[@]}"; do install -m 0644 "$app/$f" "$state/before/$f"; done
# Written first: whatever happens next, this build is tried once.
echo "$id" > "$state/live"
put "$tmp/new"
if restart; then
  echo "server: now on build $id"
  exit 0
fi
echo "server: build $id did not come up; putting the code before back" >&2
put "$state/before"
restart || echo "server: the code before did not come up either: journalctl -u vinax-api" >&2
exit 1
