#!/bin/bash
set -euo pipefail
exec 9>/run/lock/smarttrack-hml.lock
flock -w 1200 9
docker run --rm -v /etc/letsencrypt:/etc/letsencrypt -v /var/lib/smarttrack-acme:/webroot certbot/certbot@sha256:413b8d8eecba42541b89c2e0fa9bcc858ac110447371a7f4fd79b789283344dc renew --cert-name smarttrack-hml -n --no-random-sleep-on-renew "$@"
docker exec smarttrack-hml-caddy-1 caddy reload --force --config /etc/caddy/Caddyfile
