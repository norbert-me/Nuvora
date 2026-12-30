#!/bin/bash
# Probe fuer die CI: ein selbst gesetzter CF-Connecting-IP-Header bewirkt nichts,
# solange der Absender nicht in NUVORA_REAL_IP_FROM steht. Startet nur den Proxy
# aus docker-compose.yml und liest die Adresse aus seinem Zugriffsprotokoll.
set -euo pipefail
cd "$(dirname "$0")/.."

extra=$(mktemp)
trap 'docker rm -f nuvora-realip >/dev/null 2>&1 || true; rm -f "$extra"' EXIT
printf 'services:\n  proxy:\n    extra_hosts: ["api:127.0.0.1", "web:127.0.0.1"]\n' > "$extra"

probe() { # $1 = NUVORA_REAL_IP_FROM
  docker rm -f nuvora-realip >/dev/null 2>&1 || true
  NUVORA_REAL_IP_FROM="$1" docker compose -f docker-compose.yml -f "$extra" \
    run -d --no-deps --name nuvora-realip -p 127.0.0.1:18099:80 proxy >/dev/null
  curl -s -o /dev/null --retry 10 --retry-delay 1 --retry-all-errors \
    -H 'CF-Connecting-IP: 203.0.113.7' http://127.0.0.1:18099/site.json
  sleep 1
  docker logs nuvora-realip 2>/dev/null | grep 'GET /site.json'
}

for untrusted in "" "192.0.2.1"; do
  if probe "$untrusted" | grep -q '^203\.0\.113\.7 '; then
    echo "FEHLER: fremder Header uebernommen (NUVORA_REAL_IP_FROM='$untrusted')"; exit 1
  fi
done
# Gegenprobe, sonst waere die Pruefung oben auch bei kaputter Konfiguration gruen.
probe "0.0.0.0/0" | grep -q '^203\.0\.113\.7 ' || { echo "FEHLER: vertrauter Absender wird nicht uebernommen"; exit 1; }
echo "real-ip ok"
