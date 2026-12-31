#!/usr/bin/env bash
# Put a small Redis on this server for the shared answer cache
# (backend/server/cache.ts), and turn on two server processes behind the load
# balancer (backend/server/balancer.ts). Safe to run again.
#
#   scp backend/server/deploy/setup-redis.sh ubuntu@<vm>:
#   ssh ubuntu@<vm> 'sudo bash setup-redis.sh'
#
# Redis listens on this machine only, keeps nothing on disk and never takes
# more than 48 MB: what does not fit is forgotten, longest unused first. If it
# stops, the server uses its own memory instead.
#
# Undo: delete REDIS_URL and VINAX_WORKERS from the env file and restart
# vinax-api; `apt-get purge redis-server` removes Redis.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "run with sudo" >&2; exit 1; }
env_file="${VINAX_ENV_FILE:-/etc/vinax-api/env}"
[ -f "$env_file" ] || { echo "no $env_file: run setup-vm.sh first" >&2; exit 1; }

export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -yq redis-server

cat > /etc/redis/vinax.conf <<'CONF'
bind 127.0.0.1
protected-mode yes
maxmemory 48mb
maxmemory-policy allkeys-lru
save ""
appendonly no
CONF
chown root:redis /etc/redis/vinax.conf
chmod 0640 /etc/redis/vinax.conf
# The last line wins in redis.conf, so ours goes at the end.
grep -qx 'include /etc/redis/vinax.conf' /etc/redis/redis.conf || printf '\ninclude /etc/redis/vinax.conf\n' >> /etc/redis/redis.conf
systemctl enable redis-server >/dev/null 2>&1
systemctl restart redis-server
for _ in $(seq 10); do redis-cli ping >/dev/null 2>&1 && break; sleep 1; done
[ "$(redis-cli ping)" = PONG ] || { echo "Redis did not come up: journalctl -u redis-server" >&2; exit 1; }
[ "$(redis-cli config get maxmemory | tail -1)" = 50331648 ] || { echo "Redis runs without the 48 MB limit" >&2; exit 1; }

# A value set by hand stays.
[ -z "$(tail -c1 "$env_file")" ] || echo >> "$env_file"
grep -q '^REDIS_URL=' "$env_file" || echo 'REDIS_URL=redis://127.0.0.1:6379' >> "$env_file"
grep -q '^VINAX_WORKERS=' "$env_file" || echo 'VINAX_WORKERS=2' >> "$env_file"
systemctl restart vinax-api
for _ in $(seq 20); do sleep 1; curl -fsS -m 3 -o /dev/null http://127.0.0.1:8787/__health 2>/dev/null && break; done
sleep 2
echo
curl -fsS -D - -o /dev/null http://127.0.0.1:8787/__health | tr -d '\r' | grep -i '^x-vinax' || { echo "the server does not answer: journalctl -u vinax-api" >&2; exit 1; }
echo "Expected: x-vinax-cache: redis, x-vinax-server: 1/2 or 2/2."
free -m | head -2
