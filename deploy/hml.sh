#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
if [[ ! -e .env.hml ]]; then
  python3 - <<'PY'
import base64, secrets

with open('.env.hml', 'x') as f:
    for key in ('DB_PASSWORD', 'ADMIN_PASSWORD', 'DEMO_TOKEN'):
        print('RFID_' + key + '=' + secrets.token_hex(32), file=f)
    print('RFID_OTP_SECRET=' + base64.b32encode(secrets.token_bytes(20)).decode(), file=f)
    print('RFID_DEMO=1', file=f)
PY
fi
compose=(docker compose -p smarttrack-hml --env-file .env.hml -f compose.yaml -f deploy/compose.hml.yaml)
"${compose[@]}" config --quiet
"${compose[@]}" up -d --build
curl --retry 20 --retry-all-errors --retry-delay 2 -fsS http://127.0.0.1:8080/api/v1/health
for path in / /field/; do
  curl -fsS -o /dev/null -w "$path HTTP %{http_code}\n" "http://127.0.0.1:8080$path"
done
"${compose[@]}" ps
