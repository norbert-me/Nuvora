#!/bin/bash
# Nuvora — Selbsttest der laufenden Installation.
#
# Laeuft am Ende von ./deploy.sh automatisch und lässt sich jederzeit von Hand
# aufrufen. Fuenf Teile, und alle fuenf laufen standardmaessig:
#
#   scripts/selftest.py          API und Einrichtung, echter Schreib-Roundtrip
#                                je Modul (legt Testdaten an und raeumt sie ab)
#   scripts/systemtest.py        Jedes Modul EINZELN: nur dieses aktiv, alle
#                                anderen muessen 403 liefern. Inhalte schreiben
#                                und wiederfinden, CardVote und Noten
#                                nachgerechnet, jede Modul-Bruecke beidseitig
#   scripts/selftest-browser.mjs Rundgang im echten Browser: Seiten, Konsole,
#                                Verlinkungen — Desktop, Handy, dunkel
#   scripts/systemtest-browser.mjs Jedes Modul einzeln in der Oberflaeche:
#                                rendert es, zeigt die Navigation nur dieses
#                                Modul, bleiben verbotene Verbindungen
#                                unsichtbar und erlaubte sichtbar
#   scripts/desktop-test.mjs     Die Desktop-App im echten Electron-Fenster:
#                                Start, Anmeldung, Kern- und Modulseiten,
#                                Menue, window.open dicht, ein Handgriff
#   scripts/desktop-offline.mjs  Dieselbe App ohne Netz: Service Worker da,
#                                lesen, Deep-Link, echte Inhaltsdaten,
#                                Fehlerfall bei toter Adresse
#
# Am Ende steht, welche Teile gelaufen sind. Was uebersprungen wurde, steht
# ebenfalls da — ein gruener Lauf ohne vollen Umfang ist keine Aussage ueber
# die Seite, und das soll man sehen, statt es zu ahnen.
#
# Zugang:
#   SELFTEST_TOKEN   (aus .deploy.env) — damit legt jeder Lauf ein eigenes
#                    Wegwerf-Konto an (selftest-…@selftest.invalid, alle
#                    Module an) und loescht es am Ende wieder, auch nach
#                    Strg-C. Alle Teillaeufe benutzen dieses Konto.
#   SELFTEST_EMAIL / SELFTEST_PASSWORD  festes Konto — nur noch der Rueckfall,
#                    wenn kein Token da ist oder der Server den Weg nicht
#                    kennt (alter Stand)
#   SELFTEST_URL     Adresse (sonst SITE_URL)
# Ohne beides laufen nur die Checks ohne Login. Nach jedem Lauf raeumt
# scripts/aufraeumen.py --loeschen alles mit Praefix "ZZ-" ab.
#
# Nutzung: ./selftest.sh                 ALLES: API, Systemtest, Browser, Desktop
#          ./selftest.sh --schnell      nur der API-Selbsttest (bewusst weniger)
#          ./selftest.sh --ohne-browser API + Systemtest, ohne Playwright
#          ./selftest.sh --ohne-desktop alles ausser der Desktop-App
#          ./selftest.sh --nur-system   ohne Login, ohne Schreiben
#          ./selftest.sh --url https://… gegen eine andere Instanz
#          ./selftest.sh --url tunnel    durch SSH zum Server (Port nur lokal)
#          ./selftest.sh --browser=webkit  Engine der iPads (auch: chromium|beide)
#
# Die Desktop-Pruefung braucht macOS und ein installiertes Electron
# (apps/desktop/node_modules). Fehlt eins von beidem, wird sie mit Grund
# uebersprungen — nachinstalliert wird sie bewusst NICHT: Electron sind 400 MB,
# die niemand mitten in einem Deploy erwartet.
#
# Vollstaendig ist die Voreinstellung, und das ist Absicht: ein gruener Deploy
# muss heissen "die Seite laeuft", nicht "der Teil, den wir angeschaut haben,
# laeuft". Wer weniger prueft, sagt es mit --schnell — und bekommt am Ende
# schwarz auf weiss aufgezaehlt, was ungeprueft blieb.
#
# Der Systemtest schaltet Module um und schreibt viel; er stellt den
# Modul-Zustand des Kontos danach wieder her.

set -uo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"

# .deploy.env liefert die Vorgaben — aber was ausdruecklich in der Umgebung
# steht, gewinnt. Vorher ueberschrieb die Datei jede mitgegebene Variable, und
# ein Lauf gegen eine andere Instanz benutzte stillschweigend das Konto der
# Produktivinstanz. Genau falsch herum: eine ausdrueckliche Angabe ist die
# spezifischere.
_VOR_URL="${SELFTEST_URL:-}"
_VOR_MAIL="${SELFTEST_EMAIL:-}"
_VOR_PW="${SELFTEST_PASSWORD:-}"
_VOR_TOKEN="${SELFTEST_TOKEN:-}"

if [ -f "$DIR/.deploy.env" ]; then
  # shellcheck disable=SC1091
  . "$DIR/.deploy.env"
fi

[ -n "$_VOR_URL" ]   && SELFTEST_URL="$_VOR_URL"
[ -n "$_VOR_MAIL" ]  && SELFTEST_EMAIL="$_VOR_MAIL"
[ -n "$_VOR_PW" ]    && SELFTEST_PASSWORD="$_VOR_PW"
[ -n "$_VOR_TOKEN" ] && SELFTEST_TOKEN="$_VOR_TOKEN"
true   # die Kette oben darf den Rueckgabewert nicht auf 1 setzen

# Adresse: --url schlaegt alles, sonst SELFTEST_URL, sonst SITE_URL, sonst der
# lokale Port. Der Test laeuft von diesem Rechner aus gegen die oeffentliche
# Adresse — genau der Weg, den auch eine Lehrkraft nimmt.
URL="${SELFTEST_URL:-${SITE_URL:-http://localhost:${PORT:-8080}}}"

# Voreinstellung: alles. Abschalten geht nur ausdruecklich.
MIT_BROWSER=1
MIT_SYSTEM=1
MIT_DESKTOP=1
ARGS=()
# --url gleich hier mitnehmen. Ein nachtraeglicher Durchlauf durch ARGS ist in
# der macOS-Bash (3.2) mit set -u nicht sicher: bei leerem Array liefert die
# Index-Expansion ein leeres Element und ARGS[""] bricht mit "unbound variable".
while [ $# -gt 0 ]; do
  case "$1" in
    --browser) MIT_BROWSER=1; shift ;;          # Altbestand: schon Vorgabe
    # Engine waehlen (chromium|webkit|beide). Geht per Umgebung an beide
    # Browser-Laeufe; ohne das landete --browser=webkit im Argumentbeutel der
    # Python-Skripte, die damit nichts anfangen koennen.
    --browser=*) MIT_BROWSER=1; export SELFTEST_BROWSERS="${1#*=}"; shift ;;
    --system) MIT_SYSTEM=1; shift ;;            # Altbestand: schon Vorgabe
    # --schnell nimmt die Desktop-App mit raus: sie startet ein echtes
    # Electron-Fenster und ist der langsamste der fuenf Teile.
    --schnell) MIT_BROWSER=0; MIT_SYSTEM=0; MIT_DESKTOP=0; shift ;;
    --ohne-browser) MIT_BROWSER=0; shift ;;
    --ohne-system) MIT_SYSTEM=0; shift ;;
    --ohne-desktop) MIT_DESKTOP=0; shift ;;
    --url) URL="${2:-}"; [ -z "$URL" ] && { echo "Fehler: --url braucht eine Adresse."; exit 1; }
           ARGS[${#ARGS[@]}]="--url"; ARGS[${#ARGS[@]}]="$URL"; shift 2 ;;
    --url=*) URL="${1#*=}"; ARGS[${#ARGS[@]}]="--url"; ARGS[${#ARGS[@]}]="$URL"; shift ;;
    -h|--help) sed -n '2,48p' "$0" | sed 's|^# \{0,1\}||'; exit 0 ;;
    *) ARGS[${#ARGS[@]}]="$1"; shift ;;
  esac
done

export SELFTEST_URL="$URL"
export SELFTEST_EMAIL="${SELFTEST_EMAIL:-}"
export SELFTEST_PASSWORD="${SELFTEST_PASSWORD:-}"
# Ohne das Token bleiben Schema, Konfiguration und E-Mail ungeprueft
# (siehe .deploy.env). ./deploy.sh erzeugt es beim ersten Lauf selbst.
export SELFTEST_TOKEN="${SELFTEST_TOKEN:-}"


# ─── Immer nur EIN Lauf ───
# Alle Laeufe benutzen dasselbe Testkonto und schalten dessen Module um; zwei
# gleichzeitig sehen sich gegenseitig beim Umschalten und Aufraeumen zu — dann
# heisst es „Klasse nicht gefunden" und „ModuleGate wirft zurueck", und es
# sieht aus wie ein kaputter Deploy. Die Sperre ist ein Ordner (mkdir ist
# atomar) mit der PID darin; gehoert sie einem Prozess, den es nicht mehr gibt
# (Absturz, kill -9), wird sie uebernommen.
SPERRE="$DIR/.selftest.lock"
if ! mkdir "$SPERRE" 2>/dev/null; then
  ALT_PID="$(cat "$SPERRE/pid" 2>/dev/null || true)"
  if [ -n "$ALT_PID" ] && kill -0 "$ALT_PID" 2>/dev/null; then
    echo "✗ Es laeuft schon ein Testlauf (PID $ALT_PID)."
    echo "  Zwei Laeufe auf demselben Testkonto stoeren sich gegenseitig."
    echo "  Warten, bis er fertig ist — oder ihn beenden: kill -INT $ALT_PID"
    exit 1
  fi
  echo "Hinweis: verwaiste Sperre eines abgebrochenen Laufs (PID ${ALT_PID:-?}) uebernommen."
  rm -rf "$SPERRE"
  mkdir "$SPERRE" || { echo "✗ Sperre $SPERRE laesst sich nicht anlegen."; exit 1; }
fi
echo "$$" > "$SPERRE/pid"

# ─── Wegwerf-Konto und Schluss ───
# Jeder Lauf bekommt sein eigenes Konto und loescht es wieder: keine Reste
# eines abgebrochenen Laufs, kein Modulzustand, den der naechste fuer den
# Ausgangszustand haelt, kein Testkonto, das dauerhaft in der Datenbank liegt.
# Der Schluss laeuft als EXIT-trap — also auch nach Strg-C, kill und
# Fehlern — und in dieser Reihenfolge: Testdaten weg (nur beim festen Konto;
# ein Wegwerf-Konto geht als Ganzes), Konto weg, DANN die Sperre. Andersherum
# koennte ein zweiter Lauf starten, waehrend der erste noch aufraeumt.
WEGWERF_EMAIL=""
ENDE_AUFGERAEUMT=0
TUNNEL_PID=""

aufraeumen_danach() {
  # Nach JEDEM Lauf: alles mit Praefix "ZZ-" weg. Beim Wegwerf-Konto ist das
  # zugleich die Probe, ob die Teillaeufe hinter sich aufgeraeumt haben —
  # was hier noch gefunden wird, steht im Protokoll.
  ENDE_AUFGERAEUMT=1
  [ -n "$SELFTEST_EMAIL" ] && [ -n "$SELFTEST_PASSWORD" ] || return 0
  if python3 "$DIR/scripts/aufraeumen.py" --url "$URL" --loeschen --module-an > "$SPERRE/aufraeumen-danach.log" 2>&1; then
    grep -E "Geloescht|Testreste" "$SPERRE/aufraeumen-danach.log" | sed 's/^/  /'
    return 0
  fi
  echo "  ⚠ Aufraeumen danach unvollstaendig:"
  tail -5 "$SPERRE/aufraeumen-danach.log" | sed 's/^/    /'
  return 1
}

schluss() {
  local rc=$?
  # Ein zweites Strg-C darf das Aufraeumen nicht mittendrin abbrechen.
  trap '' INT TERM
  if [ "$ENDE_AUFGERAEUMT" = "0" ] && [ -z "$WEGWERF_EMAIL" ]; then
    echo ""
    echo "→ Abbruch — Testdaten des Kontos abraeumen..."
    aufraeumen_danach || true
  fi
  if [ -n "$WEGWERF_EMAIL" ]; then
    if python3 "$DIR/scripts/wegwerfkonto.py" loeschen "$WEGWERF_EMAIL" --url "$URL" \
         > "$SPERRE/wegwerf-weg.log" 2>&1; then
      echo "  Wegwerf-Konto $WEGWERF_EMAIL geloescht."
    else
      echo "  ⚠ Wegwerf-Konto $WEGWERF_EMAIL liess sich nicht loeschen:"
      sed 's/^/    /' "$SPERRE/wegwerf-weg.log"
      echo "    Es wird beim naechsten Lauf nach einem Tag mit abgeraeumt."
      [ "$rc" = "0" ] && rc=1
    fi
  fi
  # Erst jetzt: das Aufraeumen oben brauchte den Tunnel noch.
  [ -n "$TUNNEL_PID" ] && kill "$TUNNEL_PID" 2>/dev/null
  rm -rf "$SPERRE"
  exit "$rc"
}
trap schluss EXIT
trap 'exit 130' INT TERM

# ─── SELFTEST_URL="tunnel": durch SSH zum Server ───
# Bindet Nuvora nur an 127.0.0.1 (NUVORA_BIND), ist der Port von hier nicht
# erreichbar, und die oeffentliche Adresse weist Skripte ab (Cloudflare 403,
# „error code: 1010"). Der Tunnel loest beides; http://localhost gilt dem Browser
# als sicherer Kontext, die Offline-Pruefung laeuft also mit.
if [ "$URL" = "tunnel" ]; then
  [ -n "${SERVER:-}" ] || { echo "✗ SELFTEST_URL=tunnel braucht SERVER in .deploy.env."; exit 1; }
  TUNNEL_PORT=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
  ssh -N -o ExitOnForwardFailure=yes -o BatchMode=yes \
      -L "127.0.0.1:$TUNNEL_PORT:127.0.0.1:${PORT:-8080}" "$SERVER" &
  TUNNEL_PID=$!
  URL="http://localhost:$TUNNEL_PORT"
  export SELFTEST_URL="$URL"
  for _ in $(seq 40); do
    curl -s -o /dev/null -m 2 "$URL/api/health" && break
    kill -0 "$TUNNEL_PID" 2>/dev/null || break
    sleep 0.25
  done
  curl -s -o /dev/null -m 5 "$URL/api/health" || { echo "✗ SSH-Tunnel zu $SERVER steht nicht."; exit 1; }
  echo "→ SSH-Tunnel: $URL zeigt auf $SERVER, Port ${PORT:-8080}."
fi

if [ -n "$SELFTEST_TOKEN" ]; then
  echo "→ Wegwerf-Konto fuer diesen Lauf anlegen..."
  WW_RC=0
  WW_AUSGABE="$(python3 "$DIR/scripts/wegwerfkonto.py" anlegen --url "$URL" 2> "$SPERRE/wegwerf.log")" || WW_RC=$?
  WW_MAIL="$(printf '%s\n' "$WW_AUSGABE" | sed -n 1p)"
  WW_PW="$(printf '%s\n' "$WW_AUSGABE" | sed -n 2p)"
  if [ "$WW_RC" = "0" ] && [ -n "$WW_MAIL" ] && [ -n "$WW_PW" ]; then
    WEGWERF_EMAIL="$WW_MAIL"
    export SELFTEST_EMAIL="$WW_MAIL"
    export SELFTEST_PASSWORD="$WW_PW"
    echo "  $WW_MAIL (wird am Ende geloescht)"
    sed 's/^/  /' "$SPERRE/wegwerf.log"
  else
    if [ "$WW_RC" = "3" ]; then
      echo "  Server bietet es nicht an — Rueckfall auf das feste Konto aus .deploy.env."
    else
      echo "  ⚠ Anlegen fehlgeschlagen — Rueckfall auf das feste Konto aus .deploy.env."
    fi
    sed 's/^/    /' "$SPERRE/wegwerf.log"
  fi
  unset WW_AUSGABE WW_PW
  echo ""
fi

if [ -z "$SELFTEST_EMAIL" ] || [ -z "$SELFTEST_PASSWORD" ]; then
  echo "Hinweis: kein Testkonto — Module und Einrichtung bleiben ungeprueft."
  echo ""
  echo "         Am einfachsten: SELFTEST_TOKEN in .deploy.env (./deploy.sh"
  echo "         erzeugt es selbst), dann legt jeder Lauf ein Wegwerf-Konto an."
  echo "         Sonst ein festes Konto unter $URL/login registrieren,"
  echo "         E-Mail bestaetigen und SELFTEST_EMAIL/SELFTEST_PASSWORD in"
  echo "         .deploy.env eintragen."
  echo ""
fi

# ─── Vorher aufraeumen (nur festes Konto) ───
# Ein abgebrochener Lauf hinterlaesst Testdaten und ein Konto mit
# abgeschalteten Modulen; der naechste Lauf hielt genau das fuer den
# Ausgangszustand und stellte es am Ende brav wieder her. Deshalb vor JEDEM
# Lauf: Reste mit Testpraefix weg, alle Module an (das Testkonto soll alles
# pruefen koennen). Geloescht wird nur, was ein Testpraefix traegt. Ein
# Wegwerf-Konto ist frisch und hat schon alle Module an.
if [ -z "$WEGWERF_EMAIL" ] && [ -n "$SELFTEST_EMAIL" ] && [ -n "$SELFTEST_PASSWORD" ]; then
  echo "→ Testkonto vorbereiten (Reste weg, alle Module an)..."
  if python3 "$DIR/scripts/aufraeumen.py" --url "$URL" --loeschen --module-an > "$SPERRE/aufraeumen.log" 2>&1; then
    grep -E "Geloescht|Testreste|Gesetzt" "$SPERRE/aufraeumen.log" | sed 's/^/  /'
  else
    echo "  ⚠ Vorbereitung fehlgeschlagen — der Lauf geht trotzdem los:"
    tail -5 "$SPERRE/aufraeumen.log" | sed 's/^/    /'
  fi
  echo ""
fi

STATUS=0
# Was lief, was nicht — wird am Ende aufgezaehlt. Ein uebersprungener Teil ist
# kein Schweigen wert: sonst liest sich "gruen" wie "alles geprueft".
BERICHT=()
def_ok() { BERICHT[${#BERICHT[@]}]="  ✓ $1"; }
def_aus() { BERICHT[${#BERICHT[@]}]="  ○ $1 — UNGEPRUEFT: $2"; }
def_rot() { BERICHT[${#BERICHT[@]}]="  ✗ $1"; }

python3 "$DIR/scripts/selftest.py" "${ARGS[@]+"${ARGS[@]}"}" && def_ok "API, Einrichtung, Seiten, Modul-Roundtrips" || { STATUS=1; def_rot "API, Einrichtung, Seiten, Modul-Roundtrips"; }

if [ "$MIT_SYSTEM" = "1" ]; then
  echo ""
  if [ -z "$SELFTEST_EMAIL" ] || [ -z "$SELFTEST_PASSWORD" ]; then
    echo "⚠ Systemtest uebersprungen — er schreibt Daten und braucht ein Konto"
    echo "  (SELFTEST_EMAIL/SELFTEST_PASSWORD in .deploy.env)."
    STATUS=1
    def_aus "Systemtest (jedes Modul einzeln)" "kein Testkonto in .deploy.env"
  else
    echo "→ Systemtest: jedes Modul einzeln..."
    # Adresse und Zugang kommen aus der Umgebung (SELFTEST_*), darum ohne ARGS:
    # der Systemtest kennt die Schalter des Selbsttests nicht.
    python3 "$DIR/scripts/systemtest.py" && def_ok "Systemtest: jedes Modul einzeln, Regel 3, CardVote und Noten nachgerechnet" \
      || { STATUS=1; def_rot "Systemtest: jedes Modul einzeln"; }
  fi
else
  def_aus "Systemtest (jedes Modul einzeln, Regel 3, Noten nachgerechnet)" "mit --schnell/--ohne-system abgeschaltet"
fi

if [ "$MIT_BROWSER" = "1" ]; then
  echo ""
  echo "→ Browser-Rundgang (Playwright)..."
  BROWSER_BEREIT=1
  if [ ! -d "$DIR/scripts/node_modules/playwright" ]; then
    echo "  Playwright fehlt — wird einmalig nach scripts/node_modules installiert."
    (cd "$DIR/scripts" && npm install --silent && npx --yes playwright install chromium) || {
      echo "  ⚠ Installation fehlgeschlagen."
      BROWSER_BEREIT=0
      STATUS=1
      def_aus "Browser-Rundgang" "Playwright liess sich nicht installieren"
      def_aus "Modul-Oberflaechen einzeln" "Playwright liess sich nicht installieren"
    }
  fi
  if [ "$BROWSER_BEREIT" = "1" ]; then
    (cd "$DIR/scripts" && node selftest-browser.mjs --url "$URL" \
       --email "$SELFTEST_EMAIL" --passwort "$SELFTEST_PASSWORD") \
      && def_ok "Browser-Rundgang: Seiten, Konsole, Verlinkungen, Handy, dunkel" \
      || { STATUS=1; def_rot "Browser-Rundgang"; }
    if [ -f "$DIR/scripts/systemtest-browser.mjs" ] && [ -n "$SELFTEST_EMAIL" ]; then
      echo ""
      echo "→ Modul-Oberflaechen einzeln (Playwright)..."
      (cd "$DIR/scripts" && node systemtest-browser.mjs --url "$URL" \
         --email "$SELFTEST_EMAIL" --passwort "$SELFTEST_PASSWORD") \
        && def_ok "Modul-Oberflaechen: je Modul allein, verbotene Verbindungen unsichtbar" \
        || { STATUS=1; def_rot "Modul-Oberflaechen einzeln"; }
    else
      def_aus "Modul-Oberflaechen einzeln" "kein Testkonto in .deploy.env"
      STATUS=1
    fi
  fi
else
  def_aus "Browser-Rundgang" "mit --schnell/--ohne-browser abgeschaltet"
  def_aus "Modul-Oberflaechen einzeln" "mit --schnell/--ohne-browser abgeschaltet"
fi

# ─── Desktop-App ───
# Die Electron-Huelle zeigt auf dieselbe Weboberflaeche, hat aber Wege, die kein
# Browser-Lauf trifft: das Fenster selbst, das Menue, window.open und den
# Service Worker, der offline lesen laesst. Darum ein eigener, fuenfter Teil.
if [ "$MIT_DESKTOP" = "1" ]; then
  # Nachinstalliert wird hier bewusst NICHTS. Playwright sind ein paar Megabyte,
  # Electron sind 400 — das holt niemand mitten in einem Deploy nach. Eine
  # fehlende Voraussetzung ist deshalb kein Fehler, sondern ein uebersprungener
  # Teil MIT GRUND, und jeder Fall bekommt seinen eigenen, wahren Grund.
  DESKTOP_GRUND=""
  if [ "$(uname -s)" != "Darwin" ]; then
    DESKTOP_GRUND="laeuft nur auf macOS (hier: $(uname -s))"
  elif [ ! -d "$DIR/apps/desktop" ]; then
    DESKTOP_GRUND="apps/desktop fehlt in diesem Arbeitsverzeichnis"
  elif [ ! -d "$DIR/apps/desktop/node_modules/electron" ]; then
    DESKTOP_GRUND="Electron nicht installiert — 'cd apps/desktop && npm install' (ca. 400 MB, wird hier absichtlich nicht nachgeholt)"
  elif [ ! -f "$DIR/apps/desktop/node_modules/electron/path.txt" ]; then
    # Das Paket liegt da, die App selbst nicht: der Download nach der Installation (postinstall) lief nie —
    # etwa nach `npm install --ignore-scripts` oder einem abgebrochenen Lauf. Nur den Ordner zu pruefen hielt
    # das fuer „installiert", und beide Desktop-Teile wurden ROT statt uebersprungen.
    DESKTOP_GRUND="Electron-App nicht heruntergeladen — 'cd apps/desktop && node node_modules/electron/install.js' (wird hier absichtlich nicht nachgeholt)"
  elif [ ! -f "$DIR/scripts/desktop-test.mjs" ] || [ ! -f "$DIR/scripts/desktop-offline.mjs" ]; then
    DESKTOP_GRUND="scripts/desktop-test.mjs oder scripts/desktop-offline.mjs fehlt"
  elif [ -z "$SELFTEST_EMAIL" ] || [ -z "$SELFTEST_PASSWORD" ]; then
    DESKTOP_GRUND="kein Testkonto in .deploy.env"
  fi
  if [ -n "$DESKTOP_GRUND" ]; then
    echo ""
    echo "⚠ Desktop-App uebersprungen — $DESKTOP_GRUND"
    def_aus "Desktop-App: Rundgang, Offline, Fehlerfall" "$DESKTOP_GRUND"
  else
    DESKTOP_RC=0
    echo ""
    echo "→ Desktop-App: Rundgang im Electron-Fenster..."
    (cd "$DIR/scripts" && node desktop-test.mjs --url "$URL" \
       --email "$SELFTEST_EMAIL" --passwort "$SELFTEST_PASSWORD") || DESKTOP_RC=1
    echo ""
    echo "→ Desktop-App: offline lesen..."
    (cd "$DIR/scripts" && node desktop-offline.mjs --url "$URL" \
       --email "$SELFTEST_EMAIL" --passwort "$SELFTEST_PASSWORD") || DESKTOP_RC=1
    if [ "$DESKTOP_RC" = "0" ]; then
      def_ok "Desktop-App: Rundgang, Offline, Fehlerfall"
    else
      STATUS=1
      def_rot "Desktop-App: Rundgang, Offline, Fehlerfall"
    fi
  fi
else
  def_aus "Desktop-App: Rundgang, Offline, Fehlerfall" "mit --schnell/--ohne-desktop abgeschaltet"
fi

if [ -n "$SELFTEST_EMAIL" ] && [ -n "$SELFTEST_PASSWORD" ]; then
  echo ""
  echo "→ Testdaten abraeumen (alles mit Praefix ZZ-)..."
  aufraeumen_danach && def_ok "Aufraeumen danach: keine Testdaten mehr" \
    || { STATUS=1; def_rot "Aufraeumen danach: es blieb etwas liegen"; }
  if [ -n "$WEGWERF_EMAIL" ]; then
    def_ok "Wegwerf-Konto $WEGWERF_EMAIL (wird jetzt geloescht)"
  fi
else
  ENDE_AUFGERAEUMT=1
fi

echo ""
echo "════════════════════════════════════════"
echo "  Umfang dieses Laufs"
for zeile in "${BERICHT[@]+"${BERICHT[@]}"}"; do echo "$zeile"; done
if printf '%s\n' "${BERICHT[@]+"${BERICHT[@]}"}" | grep -q "UNGEPRUEFT"; then
  echo ""
  echo "  Achtung: nicht alles wurde geprueft. Ein gruener Lauf sagt hier"
  echo "  ausdruecklich NICHT, dass die Seite in Ordnung ist."
fi
echo "════════════════════════════════════════"

exit "$STATUS"
