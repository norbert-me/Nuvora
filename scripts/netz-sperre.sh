#!/usr/bin/env bash
# Sperrt den Nuvora-Containern den Weg ins eigene Netz. Laeuft auf dem Server.
#
# Nuvora steht oeffentlich im Internet. Wird ein Container uebernommen, soll er
# weder Router noch andere Geraete im Heimnetz, weder den Server selbst noch die
# uebrigen Dienste darauf erreichen. Erlaubt bleiben: die Container
# untereinander, das Internet (Mail, fremde Kalender, WebUntis), Namensaufloesung
# und Antworten auf Verbindungen, die von aussen hereinkamen.
#
#   netz-sperre.sh            Regeln setzen (beliebig oft)
#   netz-sperre.sh install    setzen und bei jedem Start von Docker wieder
#   netz-sperre.sh remove     Regeln entfernen
#
# Gebunden an die Netzbruecke `nuvora0` (docker-compose.yml), nicht an ein
# Subnetz: das wechselt, wenn Docker das Netz neu anlegt.
set -euo pipefail

BR="${NUVORA_BRIDGE:-nuvora0}"
WEITER="NVS-${BR}"       # Verkehr DURCH den Server
SERVER="NVH-${BR}"       # Verkehr AN den Server
PRIVAT="10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 100.64.0.0/10 169.254.0.0/16"
UNIT=/etc/systemd/system/nuvora-netz-sperre.service

[ "$(id -u)" = "0" ] || { echo "netz-sperre: braucht root" >&2; exit 1; }

loesen() {
  while iptables -D DOCKER-USER -i "$BR" ! -o "$BR" -j "$WEITER" 2>/dev/null; do :; done
  while iptables -D INPUT -i "$BR" -j "$SERVER" 2>/dev/null; do :; done
  local k
  for k in "$WEITER" "$SERVER"; do
    iptables -F "$k" 2>/dev/null || true
    iptables -X "$k" 2>/dev/null || true
  done
}

setzen() {
  local k netz dns p
  for k in "$WEITER" "$SERVER"; do
    iptables -N "$k" 2>/dev/null || iptables -F "$k"
    iptables -A "$k" -m conntrack --ctstate ESTABLISHED,RELATED -j RETURN
    # Namensaufloesung: nur Port 53 und nur zu den eingetragenen Servern.
    for dns in $(awk '$1=="nameserver" && $2 ~ /^[0-9.]+$/ && $2 !~ /^127\./ {print $2}' /etc/resolv.conf); do
      for p in udp tcp; do
        iptables -A "$k" -p "$p" -m conntrack --ctorigdst "$dns" --ctorigdstport 53 -j RETURN
      done
    done
  done
  for netz in $PRIVAT; do iptables -A "$WEITER" -d "$netz" -j DROP; done
  iptables -A "$SERVER" -j DROP
  iptables -N DOCKER-USER 2>/dev/null || true
  # Ganz nach oben: vorhandene ACCEPT-Regeln duerfen die Sperre nicht ueberholen.
  while iptables -D DOCKER-USER -i "$BR" ! -o "$BR" -j "$WEITER" 2>/dev/null; do :; done
  while iptables -D INPUT -i "$BR" -j "$SERVER" 2>/dev/null; do :; done
  iptables -I DOCKER-USER 1 -i "$BR" ! -o "$BR" -j "$WEITER"
  iptables -I INPUT 1 -i "$BR" -j "$SERVER"
}

case "${1:-setzen}" in
  setzen) setzen ;;
  remove)
    loesen
    if [ "$BR" = "nuvora0" ] && [ -f "$UNIT" ]; then
      systemctl disable nuvora-netz-sperre >/dev/null 2>&1 || true
      rm -f "$UNIT"; systemctl daemon-reload
    fi ;;
  install)
    setzen
    cat > "$UNIT" <<UNIT_EOF
[Unit]
Description=Nuvora: Sperre der Container zum Heimnetz
After=docker.service
PartOf=docker.service

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/bin/env bash $(readlink -f "$0")

[Install]
WantedBy=docker.service multi-user.target
UNIT_EOF
    systemctl daemon-reload
    systemctl enable nuvora-netz-sperre >/dev/null 2>&1
    echo "netz-sperre: aktiv auf $BR, gilt auch nach einem Neustart" ;;
  *) echo "netz-sperre: setzen | install | remove" >&2; exit 2 ;;
esac
