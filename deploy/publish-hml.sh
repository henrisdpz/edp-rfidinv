#!/bin/bash
# Installed on the host, separate from the application checkout.
set -euo pipefail
cd /opt/smarttrack-hml
exec 9>/run/lock/smarttrack-hml.lock
flock -w 120 9
repo=https://github.com/henrisdpz/edp-rfidinv.git
approved() {
  python3 - <<'PY'
import json, re, urllib.request
base = "https://api.github.com/repos/henrisdpz/edp-rfidinv/actions"
def get(path):
    with urllib.request.urlopen(base + path, timeout=20) as response:
        return json.load(response)

run = get("/workflows/462498033/runs?branch=develop&event=push&per_page=1")["workflow_runs"][0]
if not (run["event"] == "push" and run["head_branch"] == "develop"
        and run["repository"]["id"] == run["head_repository"]["id"] == 1461482845
        and run["path"] == ".github/workflows/rfid.yml"
        and run["conclusion"] == "success" and run["status"] == "completed"
        and re.fullmatch("[a-f0-9]{40}", run["head_sha"])):
    raise SystemExit(0)
print(run["head_sha"], int(run["id"]))
PY
}
candidate=$(approved)
[[ -n "$candidate" ]] || exit 0
read -r sha run <<< "$candidate"
previous=$(cat deployed 2>/dev/null || true)
[[ "$sha" != "$previous" ]] || exit 0
[[ "$(cat failed 2>/dev/null || true)" != "$candidate" ]] || exit 0

# Never deploy stale runs, forks or a skipped release job.
head_sha() { git ls-remote --exit-code "$repo" refs/heads/develop | cut -f1; }
[[ "$(head_sha)" == "$sha" ]] || exit 0
curl -fsS --max-time 30 "https://api.github.com/repos/henrisdpz/edp-rfidinv/actions/runs/$run/jobs" |
  python3 -c 'import json,sys
jobs = {j["name"] for j in json.load(sys.stdin)["jobs"] if j["conclusion"]=="success" and j["head_sha"]==sys.argv[1]}
sys.exit(0 if {"inventory","release"} <= jobs else 1)' "$sha"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
git clone -q --depth 1 -b develop --single-branch "$repo" "$work/src"
[[ "$(git -C "$work/src" rev-parse HEAD)" == "$sha" ]] || exit 0
docker build -q --label "org.opencontainers.image.revision=$sha" -t "smarttrack-hml-app:$sha" "$work/src"
[[ "$(head_sha)" == "$sha" ]] || exit 0
export PUBLIC_IP=$(cat public-ip)
compose=(docker compose -p smarttrack-hml --env-file /home/ubuntu/smarttrack-hml/.env.hml
  -f compose.yaml -f deploy/compose.hml.yaml -f deploy/compose.https.yaml)
export HML_REVISION="$sha"
"${compose[@]}" config -q
systemctl start smarttrack-pgbackup.service
apply_release() {
  export HML_REVISION="$1"
  "${compose[@]}" up -d --no-build --pull never || return 1
  for path in /api/v1/health / /field/; do
    curl --connect-to "$PUBLIC_IP:443:127.0.0.1:443" -fsS --max-time 10 --retry 10 --retry-delay 2 --retry-all-errors "https://$PUBLIC_IP$path" -o /dev/null || return 1
  done
  test "$("${compose[@]}" ps -q --status running worker)" != ""
}
if ! apply_release "$sha"; then
  echo "$candidate" >failed
  if [[ "$previous" =~ ^[0-9a-f]{40}$ ]]; then apply_release "$previous"; fi
  exit 1
fi
echo "$sha" > deployed.new
mv deployed.new deployed
echo "Published $sha from GitHub Actions $run"
