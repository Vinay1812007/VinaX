#!/usr/bin/env bash
# Put the newest website build on this server. Run every 2 minutes by
# vinax-site.timer; does nothing when the newest build is already here.
#
# The build is made on GitHub (.github/workflows/seo-pages.yml) and kept as the
# one file of the `website` pre-release. This server fetches it with the
# GITHUB_TOKEN the APK download already uses, so GitHub needs no key to this
# server and no port is opened for it.
#
#   site-update.sh            fetch and switch when there is a new build
#   site-update.sh rollback   go back to the build before (stays until the next new one)
#
# Layout: $SITE_ROOT/builds/<asset id>/ and $SITE_ROOT/current -> the live one.
set -euo pipefail
umask 022
root="${SITE_ROOT:-/opt/vinax-site}"
repo="${GITHUB_REPO:-Vinay1812007/VinaX}"
api="https://api.github.com/repos/$repo"
mkdir -p "$root/builds"
exec 9> "$root/.lock"
flock -n 9 || exit 0

live="$(basename "$(readlink "$root/current" 2>/dev/null || true)")"
switch() { ln -sfn "builds/$1" "$root/next" && mv -T "$root/next" "$root/current"; }

if [ "${1:-}" = rollback ]; then
  before="$(cat "$root/before" 2>/dev/null || true)"
  [ -n "$before" ] && [ -d "$root/builds/$before" ] || { echo "no earlier build here" >&2; exit 1; }
  echo "$live" > "$root/skip"
  switch "$before"
  echo "website: back to build $before"
  exit 0
fi

: "${GITHUB_TOKEN:=$(sed -nE "s/^GITHUB_TOKEN=['\"]?([^'\"]+)['\"]?$/\1/p" "${VINAX_ENV_FILE:-/etc/vinax-api/env}")}"
# The token goes in through a file descriptor, so it never shows in `ps`.
# A stalled transfer is dropped after 20 s and tried again.
gh_get() { curl -fsSL --connect-timeout 10 --speed-limit 1000 --speed-time 20 --retry 4 --retry-all-errors -m "$1" -H @<(printf 'authorization: Bearer %s' "$GITHUB_TOKEN") -H "accept: $2" -H 'user-agent: VinaX-Site' "${@:3}"; }

asset="$(gh_get 30 application/vnd.github+json "$api/releases/tags/website" | jq -c '[.assets[] | select(.name == "website.tar.zst" and .state == "uploaded")][0] // empty')"
[ -n "$asset" ] || { echo "website: no build published yet"; exit 0; }
id="$(jq -r .id <<<"$asset")"
sha="$(jq -r '.digest // ""' <<<"$asset")"
[ "$id" != "$live" ] || exit 0
[ "$id" != "$(cat "$root/skip" 2>/dev/null || true)" ] || exit 0
[[ "$id" =~ ^[0-9]+$ && "$sha" =~ ^sha256:[0-9a-f]{64}$ ]] || { echo "website: build has no usable id or checksum" >&2; exit 1; }

tmp="$(mktemp -d "$root/.new.XXXXXX")"
trap 'rm -rf "$tmp"' EXIT
gh_get 600 application/octet-stream "$api/releases/assets/$id" -o "$tmp/site.tar.zst"
echo "${sha#sha256:}  $tmp/site.tar.zst" | sha256sum -c --quiet
mkdir "$tmp/site"
tar --zstd -xf "$tmp/site.tar.zst" -C "$tmp/site" --no-same-owner --no-same-permissions

# Never switch to a build that is broken or has lost its pages.
for f in index.html _headers _redirects sw.js robots.txt sitemap.xml admin/index.html assets/404.html; do
  [ -s "$tmp/site/$f" ] || { echo "website: build $id has no $f; keeping $live" >&2; exit 1; }
done
[ -z "$(find "$tmp/site" -type l -print -quit)" ] || { echo "website: build $id has links in it; keeping $live" >&2; exit 1; }
new="$(find "$tmp/site" -type f | wc -l)"
if [ -n "$live" ] && [ -d "$root/builds/$live" ]; then
  old="$(find "$root/builds/$live" -type f | wc -l)"
  [ $((new * 10)) -ge $((old * 8)) ] || { echo "website: build $id has $new files, the live one $old; keeping it" >&2; exit 1; }
fi

chmod 0755 "$tmp/site"
rm -rf "$root/builds/$id"
mv "$tmp/site" "$root/builds/$id"
switch "$id"
[ -z "$live" ] || echo "$live" > "$root/before"
rm -f "$root/skip"
# Keep the live build and the one before it.
find "$root/builds" -mindepth 1 -maxdepth 1 -type d ! -name "$id" ! -name "${live:-none}" -exec rm -rf {} +
echo "website: now on build $id ($new files)"
