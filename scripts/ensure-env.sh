# Fuellt fehlende Pflicht-Secrets in .env auf. Erwartet $t und $p (Zufallswerte)
# und ein Arbeitsverzeichnis mit .env.example.
#
# Laeuft auf dem Server, wird von deploy.sh ueber stdin eingespielt — daher
# kein Shebang und keine Argumente: die Werte wuerden sonst in der Prozessliste
# des Servers stehen.
#
# Idempotent: vorhandene Werte bleiben unangetastet, nur Leeres wird gesetzt.
# Gibt aus, was geaendert wurde (leer = nichts zu tun).

changed=''

# Endet die .env ohne Zeilenumbruch, klebt ein angehaengter Eintrag an den
# letzten Wert (aus SMTP_FROM_NAME=Nuvora wurde SMTP_FROM_NAME=NuvoraSELFTEST_TOKEN=…).
# Deshalb vor jedem Anhaengen den Abschluss sicherstellen.
zeilenende_sichern() {
  [ -s .env ] || return 0
  [ "$(tail -c 1 .env | od -An -c | tr -d ' \n')" = "\\n" ] || printf '\n' >> .env
}

# Vor jeder Aenderung eine Kopie: die .env traegt Secrets, die nur hier
# existieren. Sieben Kopien reichen, um einen Fehlgriff zu bemerken.
if [ -f .env ]; then
  cp -p .env ".env.bak-$(date +%Y%m%d-%H%M%S)" 2>/dev/null || true
  chmod 600 .env.bak-* 2>/dev/null || true
  ls -1t .env.bak-* 2>/dev/null | tail -n +8 | xargs -r rm -f
fi

# Einmal eingerichtet, nie wieder stillschweigend neu: fehlt die .env, obwohl
# hier schon einmal eine stand, ist etwas faul (NAS nicht gemountet, Datei
# geloescht). Dann lieber abbrechen als eine leere Installation hochziehen —
# sonst laufen Mailversand und Admin-Adresse wieder auf Anfang.
if [ ! -f .env ] && [ -f .env-eingerichtet ]; then
  echo 'ABBRUCH: .env fehlt, obwohl diese Installation schon eingerichtet war.'
  echo 'Kein Neuanlegen — sonst waeren SMTP- und Admin-Angaben wieder weg.'
  echo 'Pruefen: ist das Verzeichnis (NAS) gemountet? Sicherung: .env.bak-*'
  exit 3
fi

if [ ! -f .env ]; then
  # Platzhalter aus dem Beispiel NICHT uebernehmen: eine .env mit
  # ADMIN_EMAIL=admin@example.com sieht ausgefuellt aus, verschickt
  # Kontaktanfragen aber ins Nichts. Lieber leer — dann meldet der
  # Setup-Check im Profil ehrlich, dass etwas fehlt.
  sed -E 's#^(ADMIN_EMAIL|ADMIN_PASSWORD|SMTP_HOST|SMTP_USER|SMTP_PASSWORD|SMTP_FROM)=.*#\1=#' \
    .env.example > .env
  changed=' (neu angelegt)'
fi
chmod 600 .env

set_if_empty() {
  key="$1"
  val="$2"
  # Aktuellen Wert lesen: alles nach "KEY=" bis zu einem eventuellen Kommentar.
  cur=$(sed -n "s|^${key}=\([^#]*\).*|\1|p" .env | tr -d ' \t' | head -1)
  [ -n "$cur" ] && return 0

  if grep -q "^${key}=" .env; then
    # Wert direkt in awk setzen: kein sed-Escaping noetig, egal was im Wert steht.
    awk -v k="$key" -v v="$val" \
      'index($0, k "=") == 1 { print k "=" v; next } { print }' \
      .env > .env.tmp && mv .env.tmp .env
  else
    zeilenende_sichern
    printf '%s=%s\n' "$key" "$val" >> .env
  fi
  chmod 600 .env
  changed="$changed $key"
}

set_if_empty TOKEN_SECRET "$t"
set_if_empty NUVORA_DATENSCHLUESSEL "$dsk"
set_if_empty POSTGRES_PASSWORD "$p"

# PORT und SITE_URL sind keine Secrets, sondern Deployment-Konfiguration:
# .deploy.env auf dem Entwicklungsrechner gibt sie vor und ueberschreibt hier
# immer. Wer den Port aendern will, aendert ihn dort — nicht auf dem Server.
set_always() {
  key="$1"
  val="$2"
  cur=$(sed -n "s|^${key}=\(.*\)|\1|p" .env | head -1)
  [ "$cur" = "$val" ] && return 0

  if grep -q "^${key}=" .env; then
    awk -v k="$key" -v v="$val" \
      'index($0, k "=") == 1 { print k "=" v; next } { print }' \
      .env > .env.tmp && mv .env.tmp .env
  else
    zeilenende_sichern
    printf '%s=%s\n' "$key" "$val" >> .env
  fi
  chmod 600 .env
  changed="$changed $key"
}

set_always PORT "$port"
set_always SITE_URL "$site"
# Gleiches Geheimnis wie in .deploy.env, sonst kommt der Selbsttest nicht an die
# Einrichtungs-Pruefungen. Erzeugt wird es dort, hier nur nachgezogen.
[ -n "${selftest:-}" ] && set_always SELFTEST_TOKEN "$selftest"

# Schluesselwechsel (./deploy.sh --schluessel-wechseln): der neue Datenschluessel
# ersetzt den alten, der alte wandert nach NUVORA_DATENSCHLUESSEL_ALT (nur lesen).
# Die API schreibt beim Start alles mit dem neuen um (app/verschluesselung.py).
[ -n "${dsk_wechsel:-}" ] && set_always NUVORA_DATENSCHLUESSEL "$dsk_wechsel"
[ -n "${dsk_alt:-}" ] && set_always NUVORA_DATENSCHLUESSEL_ALT "$dsk_alt"

# Netz hinter Cloudflare Tunnel: nur schreiben, wenn .deploy.env etwas nennt —
# sonst bliebe ein von Hand auf dem Server gesetzter Wert nicht stehen.
[ -n "${realip:-}" ] && set_always NUVORA_REAL_IP_FROM "$realip"
[ -n "${bind:-}" ] && set_always NUVORA_BIND "$bind"

# Marker: ab jetzt gilt diese Installation als eingerichtet (siehe oben).
[ -f .env-eingerichtet ] || : > .env-eingerichtet

printf '%s' "$changed"
