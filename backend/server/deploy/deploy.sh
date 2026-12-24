#!/usr/bin/env bash
# Build the Node server and put it on the VM by hand. A push to main does it by
# itself (.github/workflows/server-deploy.yml); this is for when GitHub cannot.
#
#   VINAX_VM=ubuntu@<vm address> backend/server/deploy/deploy.sh
#
# Copies server/dist/vinax-api.mjs (+ map) to /opt/vinax-api, restarts the
# service and checks /__health on the VM. Needs setup-vm.sh run once first.
# VINAX_VM_KEY names the ssh key file when it is not loaded in the agent.
set -euo pipefail
: "${VINAX_VM:?set VINAX_VM=user@host}"
opts=(-o ConnectTimeout=15)
[ -z "${VINAX_VM_KEY:-}" ] || opts+=(-i "$VINAX_VM_KEY")
backend="$(cd "$(dirname "$0")/../.." && pwd)"

cd "$backend"
npm run -s server:build
# Upload beside the live bundle and rename over it: /opt/vinax-api is group-writable
# for the deployer, but a bundle an earlier deploy left owned by another account is
# not, and scp cannot open it in place ("dest open ... Permission denied").
scp -q "${opts[@]}" server/dist/vinax-api.mjs "$VINAX_VM:/opt/vinax-api/vinax-api.mjs.new"
scp -q "${opts[@]}" server/dist/vinax-api.mjs.map "$VINAX_VM:/opt/vinax-api/vinax-api.mjs.map.new"
ssh "${opts[@]}" "$VINAX_VM" 'cd /opt/vinax-api && mv -f vinax-api.mjs.new vinax-api.mjs && mv -f vinax-api.mjs.map.new vinax-api.mjs.map && sudo systemctl restart vinax-api && for i in 1 2 3 4 5 6 7 8 9 10; do curl -fsS http://127.0.0.1:8787/__health >/dev/null 2>&1 && { echo "vinax-api is up"; exit 0; }; sleep 1; done; echo "vinax-api did not come up:" >&2; sudo systemctl status vinax-api --no-pager -n 30 >&2; exit 1'
