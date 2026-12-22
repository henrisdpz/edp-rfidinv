#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${PUBLIC_IP:?set PUBLIC_IP}"
target=/opt/smarttrack-hml
install -d -m 700 "$target/deploy"
install -m 600 compose.yaml "$target/"
install -m 600 deploy/{compose.hml.yaml,compose.https.yaml,Caddyfile.https} "$target/deploy/"
echo "$PUBLIC_IP" > "$target/public-ip"
for job in publish renew; do
  name=smarttrack-$job-hml
  install -m 750 "deploy/$job-hml.sh" "/usr/local/sbin/$name"
  delay=3min
  if [[ "$job" == renew ]]; then delay=6h; fi
  cat >"/etc/systemd/system/$name.service" <<EOF
[Unit]
After=docker.service network-online.target
Wants=docker.service network-online.target
[Service]
Type=oneshot
ExecStart=/usr/local/sbin/$name
TimeoutStartSec=35min
EOF
  cat >"/etc/systemd/system/$name.timer" <<EOF
[Timer]
OnBootSec=2min
OnUnitInactiveSec=$delay
AccuracySec=5s
[Install]
WantedBy=timers.target
EOF
done
systemctl daemon-reload
systemctl enable --now smarttrack-publish-hml.timer smarttrack-renew-hml.timer
