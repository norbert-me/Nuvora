#!/bin/bash
# Nuvora — Deploy des Gesamt-Stacks auf den Server (rsync: nur geänderte Dateien)
# Konfiguration in .deploy.env (siehe .deploy.env.example)
#
# Nutzung: ./deploy.sh                          -> baut alle Services
#          ./deploy.sh api                      -> baut nur diesen Service
#          ./deploy.sh web proxy               -> baut mehrere
#          ./deploy.sh --port 8090              -> anderer Port, wird in .deploy.env gemerkt
#          ./deploy.sh --port 8090 web           -> beides kombinierbar
#          ./deploy.sh --schnelltest             -> nur der kurze API-Selbsttest
#          ./deploy.sh --kein-selftest           -> ohne Selbsttest ausliefern
#          ./deploy.sh --schluessel-wechseln     -> neuer Datenschluessel, alter nur noch lesen
#
# Nach dem Deploy laeuft ./selftest.sh VOLLSTAENDIG: API und Einrichtung, dann
# jedes Modul einzeln (nur dieses aktiv, alle anderen muessen abweisen), dann
# der Rundgang im echten Browser und zuletzt die Desktop-App (Rundgang und
# offline lesen; ohne macOS oder Electron uebersprungen, dann steht der Grund
# im Umfang-Block). Das dauert ein paar Minuten und ist Absicht:
# ein gruener Deploy soll heissen "die Seite laeuft", nicht "der Teil, den wir
# angeschaut haben, laeuft". Health allein sagt nur "Container laeuft".
#
# Secrets (TOKEN_SECRET, POSTGRES_PASSWORD, SMTP_*) leben nur auf dem Server
# und werden hier nie angefasst. PORT und SITE_URL dagegen gehoeren zum
# Deployment, stehen in .deploy.env und werden bei jedem Lauf auf den Server
# geschrieben — .deploy.env ist dafuer die Wahrheit, nicht der Serverzustand.

set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"

# ─── Etappen ───
#
# Bewusst KEIN Fortschrittsbalken. Es gab einen, in mehreren Bauformen, und
# keine davon hat den Lauf uebersichtlicher gemacht:
#
#   * Als klebende Zeile am unteren Rand (DECSTBM) verschluckte er die Ausgabe,
#     sobald ein Kindprozess den Cursor-Speicher benutzte — ESC[s/ESC[u gibt es
#     pro Terminal nur EINMAL, und ssh, rsync, docker compose und Playwright
#     benutzen ihn alle.
#   * Als normale Zeile im Strom stand er zwischen den Ausgaben von docker und
#     zwischen den Befunden des Selbsttests, der seinen Fortschritt ohnehin
#     selbst mit Sekundenzahl druckt — mehr Laerm als Nutzen.
#
# Geblieben ist, was wirklich hilft: je Etappe eine Zeile mit Nummer und Namen,
# und am Ende jeder Phase die gebrauchte Zeit. Beides ist gemessen, nichts ist
# geschaetzt.

if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then
  B_GRUEN=$'\033[32m'; B_GRAU=$'\033[90m'; B_FETT=$'\033[1m'; B_AUS=$'\033[0m'
else
  B_GRUEN=""; B_GRAU=""; B_FETT=""; B_AUS=""
fi

PHASE_ART=""             # liefern | pruefen
PHASE_ANZAHL=0           # Etappen dieser Phase
PHASE_START=0
SCHRITT=0

# Sekunden als m:ss.
dauer_kurz() {
  local s="$1"
  [ "$s" -lt 0 ] 2>/dev/null && s=0
  printf '%d:%02d' $((s / 60)) $((s % 60))
}

phase_start() {           # $1 = liefern|pruefen, $2 = Anzahl Etappen
  PHASE_ART="$1"; PHASE_ANZAHL="$2"
  SCHRITT=0
  PHASE_START=$(date +%s)
}

phase_ende() {
  [ -n "$PHASE_ART" ] || return 0
  local label="Ausliefern"
  [ "$PHASE_ART" = "pruefen" ] && label="Prüfen"
  printf '\n%s%s fertig in %s%s\n' \
    "$B_GRAU" "$label" "$(dauer_kurz $(($(date +%s) - PHASE_START)))" "$B_AUS"
  PHASE_ART=""
}

schritt() {
  SCHRITT=$((SCHRITT + 1))
  printf '\n%s→%s %s%s/%s%s %s%s%s\n' \
    "$B_GRUEN" "$B_AUS" "$B_GRAU" "$SCHRITT" "$PHASE_ANZAHL" "$B_AUS" \
    "$B_FETT" "$1" "$B_AUS"
}

# Sicherung: laeuft die Zahl der Etappen und die angekuendigte Zahl auseinander,
# stimmt die Anzeige nicht mehr — und genau das soll auffallen, statt still
# falsche Nummern zu drucken.
schritte_bilanz() {
  [ "$SCHRITT" = "$PHASE_ANZAHL" ] && return 0
  echo ""
  echo "  ⚠ Etappenzahl stimmt nicht: $SCHRITT gelaufen, $PHASE_ANZAHL angekündigt."
  echo "    Die Etappenzahl in deploy.sh an die Zahl der schritt-Aufrufe anpassen."
}

trap 'echo ""; echo "  Abgebrochen."; exit 130' INT TERM

if [ ! -f "$DIR/.deploy.env" ]; then
  echo "Fehler: .deploy.env nicht gefunden. Kopiere .deploy.env.example und passe die Werte an."
  exit 1
fi
# shellcheck disable=SC1091
. "$DIR/.deploy.env"

: "${SERVER:?SERVER nicht gesetzt (.deploy.env)}"
: "${REMOTE_DIR:?REMOTE_DIR nicht gesetzt (.deploy.env)}"

# Anhaengen an eine Datei, die nicht mit einem Zeilenumbruch endet, klebt den
# neuen Eintrag an den letzten — aus SELFTEST_PASSWORD="…" wurde so
# SELFTEST_PASSWORD="…"SELFTEST_TOKEN="…" und die Anmeldung schlug fehl.
# Deshalb vor jedem Anhaengen sicherstellen, dass die Datei sauber endet.
zeilenende_sichern() {
  [ -s "$1" ] || return 0
  [ "$(tail -c 1 "$1" | od -An -c | tr -d ' \n')" = "\\n" ] || printf '\n' >> "$1"
}

# ─── Argumente: --port N, Rest sind zu bauende Services ───
CLI_PORT=""
SELFTEST=1        # Selbsttest nach dem Deploy (./selftest.sh)
SELFTEST_VOLL=1   # und zwar vollstaendig: Systemtest + Browser
SCHLUESSEL_WECHSELN=0   # --schluessel-wechseln: neuen Datenschluessel, alter nur noch zum Lesen
ARGS=()
while [ $# -gt 0 ]; do
  case "$1" in
    --kein-selftest)
      SELFTEST=0; shift
      ;;
    --browser)
      shift            # Altbestand: der Browser-Rundgang laeuft ohnehin
      ;;
    --schnelltest)
      SELFTEST_VOLL=0; shift
      ;;
    --schluessel-wechseln)
      SCHLUESSEL_WECHSELN=1; shift
      ;;
    --port|-p)
      CLI_PORT="${2:-}"
      [ -z "$CLI_PORT" ] && { echo "Fehler: --port braucht eine Nummer, z.B. --port 8090"; exit 1; }
      shift 2
      ;;
    --port=*)
      CLI_PORT="${1#*=}"; shift
      ;;
    -h|--help)
      sed -n '2,23p' "$0" | sed 's|^# \{0,1\}||'
      exit 0
      ;;
    *)
      ARGS+=("$1"); shift
      ;;
  esac
done

# ─── Laeuft gerade ein Testlauf? ───
# Dann NICHT ausliefern: der Neustart der Container kaeme mitten in dessen
# Pruefungen, und ein zweiter Selbsttest am Ende wuerde auf demselben Konto mit
# ihm kollidieren. Die Sperre setzt selftest.sh.
if [ -f "$DIR/.selftest.lock/pid" ]; then
  _TEST_PID="$(cat "$DIR/.selftest.lock/pid" 2>/dev/null || true)"
  if [ -n "$_TEST_PID" ] && kill -0 "$_TEST_PID" 2>/dev/null; then
    echo "✗ Es laeuft gerade ein Testlauf (PID $_TEST_PID) — erst abwarten oder beenden: kill -INT $_TEST_PID"
    exit 1
  fi
fi

if [ -n "$CLI_PORT" ]; then
  case "$CLI_PORT" in
    ''|*[!0-9]*) echo "Fehler: --port '$CLI_PORT' ist keine Zahl."; exit 1 ;;
  esac
  PORT="$CLI_PORT"
  # In .deploy.env merken, damit der naechste Lauf ohne Flag denselben Port nimmt.
  if grep -q '^PORT=' "$DIR/.deploy.env"; then
    awk -v v="$PORT" 'index($0,"PORT=")==1 { print "PORT=" v; next } { print }' \
      "$DIR/.deploy.env" > "$DIR/.deploy.env.tmp" && mv "$DIR/.deploy.env.tmp" "$DIR/.deploy.env"
  else
    zeilenende_sichern "$DIR/.deploy.env"
    printf 'PORT=%s\n' "$PORT" >> "$DIR/.deploy.env"
  fi

  # SITE_URL muss mitziehen, sonst zeigen Mail-Links und CORS auf den alten
  # Port. Nur anfassen, wenn dort ueberhaupt ein Port steht: hinter einem
  # Reverse Proxy ist SITE_URL eine Domain ohne Port und bleibt korrekt.
  if [ -n "${SITE_URL:-}" ] && printf '%s' "$SITE_URL" | grep -qE ':[0-9]+/?$'; then
    NEW_SITE_URL=$(printf '%s' "$SITE_URL" | sed -E "s|:[0-9]+(/?)$|:$PORT\1|")
    if [ "$NEW_SITE_URL" != "$SITE_URL" ]; then
      SITE_URL="$NEW_SITE_URL"
      awk -v v="$SITE_URL" 'index($0,"SITE_URL=")==1 { print "SITE_URL=\"" v "\""; next } { print }' \
        "$DIR/.deploy.env" > "$DIR/.deploy.env.tmp" && mv "$DIR/.deploy.env.tmp" "$DIR/.deploy.env"
      echo "  SITE_URL mitgezogen: $SITE_URL"
    fi
  fi
  echo "  Port $PORT in .deploy.env gemerkt."
fi

PORT="${PORT:-8080}"
# SITE_URL leer -> aus Serveradresse und Port ableiten (Host hinter dem @).
SITE_URL="${SITE_URL:-http://${SERVER#*@}:$PORT}"

BUILD_SERVICES="${ARGS[*]:-}"

# Phase 1 hat neun Etappen — die neun schritt-Aufrufe bis zu den Health-Checks.
# Der Selbsttest gehoert NICHT dazu: er prueft, er liefert nicht aus, und er ist
# der laengste Teil. Er bekommt in Phase 2 einen eigenen Balken.
PHASE1_ETAPPEN=10
# Phase 2 hat fuenf Teile (der fuenfte ist die Desktop-App). Die meldet
# selftest.sh selbst — uebersprungene zaehlen mit, damit die Summe immer 5 ergibt.
PHASE2_ETAPPEN=5

echo "=== Nuvora Deploy ==="
echo "Server: $SERVER"
echo "Pfad:   $REMOTE_DIR"
echo "Port:   $PORT"
echo "Build:  ${BUILD_SERVICES:-alle Services}"

# ─── Welcher Stand geht da eigentlich hoch? ───
#
# rsync schickt das ARBEITSVERZEICHNIS, nicht den letzten Commit. Das ist
# gewollt (man will auch mal etwas ausprobieren, ohne vorher zu committen), aber
# hinterher sieht man dem Server nicht an, was auf ihm liegt: „ich habe doch
# deployt, im Web ist nichts anders" ist genau dieser blinde Fleck — der Lauf
# war in Ordnung, er lag nur vor den letzten Aenderungen. Deshalb steht hier
# jetzt, WAS ausgeliefert wird: Commit, Uhrzeit, und ob daneben ungespeicherte
# Aenderungen liegen oder Commits noch nicht gepusht sind.
if git -C "$DIR" rev-parse --git-dir >/dev/null 2>&1; then
  STAND_HASH="$(git -C "$DIR" log -1 --format='%h %s' 2>/dev/null || echo '?')"
  STAND_ZEIT="$(git -C "$DIR" log -1 --format='%cd' --date=format:'%d.%m. %H:%M' 2>/dev/null || echo '?')"
  echo "Stand:  $STAND_HASH ($STAND_ZEIT)"
  if [ -n "$(git -C "$DIR" status --porcelain 2>/dev/null)" ]; then
    ANZ="$(git -C "$DIR" status --porcelain | wc -l | tr -d ' ')"
    echo "        ⚠ $ANZ Datei(en) mit ungespeicherten Änderungen — sie gehen MIT hoch."
  fi
  # Ohne `fetch` (der Deploy soll nicht am Netz zu GitHub haengen): verglichen
  # wird mit dem zuletzt bekannten Stand des Remotes.
  VORAUS="$(git -C "$DIR" rev-list --count '@{upstream}..HEAD' 2>/dev/null || echo 0)"
  [ "${VORAUS:-0}" -gt 0 ] 2>/dev/null && echo "        ⚠ $VORAUS Commit(s) noch nicht gepusht."
fi
echo ""

phase_start liefern "$PHASE1_ETAPPEN"

# ─── Bevor irgendetwas hochgeht: laesst sich die API ueberhaupt importieren? ───
# Ein vergessener Import ist syntaktisch tadellos und faellt erst beim Start auf.
# Der Namens-Check braucht zwei Sekunden und kein Docker.
schritt "Quelltext prüfen"
if ! python3 scripts/pruefe_namen.py apps/api/app; then
  echo
  echo "  ✗ Abbruch vor dem Hochladen — der Server bleibt unangetastet."
  exit 1
fi
# Dasselbe fuer die Oberflaeche: eine Variable, die es nicht gibt, baut sauber
# durch und stirbt erst beim Rendern („Can't find variable: abs" im Sitzplan).
# Zwei Regeln: no-undef und react/jsx-no-undef (siehe apps/web/eslint.config.js). Fehlt eslint (frisch
# geklont, kein npm install), wird uebersprungen statt abgebrochen — eine
# fehlende Werkbank ist kein Befund ueber den Code.
if [ -x apps/web/node_modules/.bin/eslint ]; then
  if ! (cd apps/web && node_modules/.bin/eslint . --quiet); then
    echo
    echo "  ✗ Abbruch vor dem Hochladen — der Server bleibt unangetastet."
    exit 1
  fi
else
  echo "  · eslint nicht installiert — Frontend-Namensprüfung übersprungen"
fi

schritt "Server erreichbar machen (rsync)"
ssh "$SERVER" "command -v rsync >/dev/null 2>&1 || { echo 'installiere rsync...'; (apt-get update -qq && apt-get install -y -qq rsync) || apk add --no-cache rsync; }"

# (Zielverzeichnis gehoert zum selben Schritt)
ssh "$SERVER" "mkdir -p '$REMOTE_DIR'"

# --inplace: NAS-sicher (kein Rename über bestehende Datei).
# -c: nur bei echtem Inhaltsunterschied übertragen.
# --delete: entfernt auf dem Server, was hier weg ist — hält den Stand sauber.
# Ausgeschlossen: alles was Secrets, Laufzeitdaten oder Ballast ist. Die .env
# und die Daten des Servers gehören dem Server, nicht diesem Rechner.
schritt "Geänderte Dateien hochladen"
rsync -rlz -c --inplace --delete \
  --exclude='.git/' \
  --exclude='.env' \
  --exclude='.env.bak-*' \
  --exclude='.env-eingerichtet' \
  --exclude='.deploy.env' \
  --exclude='.selftest.lock/' \
  --exclude='node_modules/' \
  --exclude='venv/' \
  --exclude='.venv/' \
  --exclude='__pycache__/' \
  --exclude='*.pyc' \
  --exclude='dist/' \
  --exclude='/data/' \
  --exclude='apps/*/data/' \
  --exclude='backups/' \
  --exclude='uploads/' \
  --exclude='*.db' \
  --exclude='.DS_Store' \
  --exclude='.claude/' \
  --exclude='.nfs*' \
  "$DIR/" "$SERVER:$REMOTE_DIR/"

schritt "Pflicht-Secrets prüfen"
# Nicht nur "gibt es eine .env?", sondern "stehen Werte drin?": eine .env mit
# leerem TOKEN_SECRET laesst compose genauso scheitern wie gar keine (${VAR:?}
# greift auch bei leer). Jeder fehlende Pflichtwert wird hier nachgezogen,
# vorhandene Werte bleiben unangetastet.
#
# Die Werte entstehen lokal und gehen per stdin rueber, nicht als Argument:
# so tauchen sie weder in der Prozessliste des Servers noch in einer History auf.
GEN_TOKEN=$(openssl rand -hex 32)
GEN_PGPW=$(openssl rand -hex 24)

# Das Selbsttest-Token muss auf BEIDEN Seiten gleich sein: hier in .deploy.env
# (damit der Test es mitschickt) und in der .env auf dem Server (damit die API
# es kennt). Fehlt es, wird es einmalig erzeugt und hier gemerkt — ohne es
# blieben Schema, Konfiguration und E-Mail-Versand nach jedem Deploy ungeprueft,
# weil der Selbsttest absichtlich nicht mit dem Administrationskonto laeuft.
if [ -z "${SELFTEST_TOKEN:-}" ]; then
  SELFTEST_TOKEN=$(openssl rand -hex 24)
  if grep -q '^SELFTEST_TOKEN=' "$DIR/.deploy.env"; then
    awk -v v="$SELFTEST_TOKEN" 'index($0,"SELFTEST_TOKEN=")==1 { print "SELFTEST_TOKEN=\"" v "\""; next } { print }' \
      "$DIR/.deploy.env" > "$DIR/.deploy.env.tmp" && mv "$DIR/.deploy.env.tmp" "$DIR/.deploy.env"
  else
    zeilenende_sichern "$DIR/.deploy.env"
    printf 'SELFTEST_TOKEN="%s"\n' "$SELFTEST_TOKEN" >> "$DIR/.deploy.env"
  fi
  echo "  Selbsttest-Token erzeugt und in .deploy.env gemerkt."
fi

# Datenschluessel fuer die verschluesselten Personendaten (apps/api/app/krypto.py).
# DREI Orte muessen denselben Wert tragen: die .env auf dem Server (damit die API ihn
# kennt), .deploy.env hier (die Kopie AUSSERHALB des Servers — wer nur den Server
# verliert, behaelt die Daten) und dein Passwortmanager. Geht der Schluessel verloren,
# sind Namen, Noten und Foerderangaben unwiederbringlich weg.
# Reihenfolge: lokale Kopie > schon vorhandener Serverwert (uebernehmen, NIE neu wuerfeln,
# sonst waere der Bestand unlesbar) > neu erzeugen.
DSK_NEU=0
if [ -z "${DATENSCHLUESSEL:-}" ]; then
  DATENSCHLUESSEL=$(ssh "$SERVER" "cd '$REMOTE_DIR' 2>/dev/null && sed -n 's|^NUVORA_DATENSCHLUESSEL=\\([^# ]*\\).*|\\1|p' .env | head -1" 2>/dev/null || true)
  if [ -z "$DATENSCHLUESSEL" ]; then
    DATENSCHLUESSEL=$(python3 -c "import base64,secrets;print(base64.urlsafe_b64encode(secrets.token_bytes(32)).decode())")
    DSK_NEU=1
  fi
  if grep -q '^DATENSCHLUESSEL=' "$DIR/.deploy.env"; then
    awk -v v="$DATENSCHLUESSEL" 'index($0,"DATENSCHLUESSEL=")==1 { print "DATENSCHLUESSEL=\"" v "\""; next } { print }' \
      "$DIR/.deploy.env" > "$DIR/.deploy.env.tmp" && mv "$DIR/.deploy.env.tmp" "$DIR/.deploy.env"
  else
    zeilenende_sichern "$DIR/.deploy.env"
    printf 'DATENSCHLUESSEL="%s"\n' "$DATENSCHLUESSEL" >> "$DIR/.deploy.env"
  fi
  chmod 600 "$DIR/.deploy.env" 2>/dev/null || true
  if [ "$DSK_NEU" = "1" ]; then
    echo "  Datenschluessel NEU erzeugt und in .deploy.env gemerkt."
    echo "  >>> JETZT eine zweite Kopie in den Passwortmanager legen: $DATENSCHLUESSEL"
  else
    echo "  Datenschluessel vom Server uebernommen und in .deploy.env gemerkt."
  fi
fi

# Schluesselwechsel: neuer Datenschluessel, der bisherige wird zum ALTEN (nur lesen).
# Die API schreibt beim Start alles mit dem neuen um. In .deploy.env landet der
# neue erst, wenn die Server-.env ihn hat — sonst zeigten beide Kopien auf
# verschiedene Schluessel.
DSK_WECHSEL=""
DSK_ALT="${DATENSCHLUESSEL_ALT:-}"
if [ "$SCHLUESSEL_WECHSELN" = "1" ]; then
  DSK_WECHSEL=$(python3 -c "import base64,secrets;print(base64.urlsafe_b64encode(secrets.token_bytes(32)).decode())")
  DSK_ALT="$DATENSCHLUESSEL${DATENSCHLUESSEL_ALT:+,$DATENSCHLUESSEL_ALT}"
  echo "  Schluesselwechsel: neuer Datenschluessel erzeugt, der bisherige wird nur noch gelesen."
fi

set +e
BOOTSTRAP=$(ssh "$SERVER" sh -s <<REMOTE
cd '$REMOTE_DIR' || exit 1
t='$GEN_TOKEN'
p='$GEN_PGPW'
port='$PORT'
site='$SITE_URL'
selftest='$SELFTEST_TOKEN'
dsk='$DATENSCHLUESSEL'
dsk_wechsel='$DSK_WECHSEL'
dsk_alt='$DSK_ALT'
realip='${NUVORA_REAL_IP_FROM:-}'
bind='${NUVORA_BIND:-}'
$(cat "$DIR/scripts/ensure-env.sh")
REMOTE
)
BOOT_RC=$?
set -e
# Exitcode 3: die .env fehlt, obwohl die Installation schon eingerichtet war.
# Weiterbauen wuerde mit frischen Zufallswerten starten — also hier stoppen.
if [ "$BOOT_RC" = "3" ]; then
  echo ""
  echo "$BOOTSTRAP"
  echo ""
  echo "  Deploy abgebrochen. Nichts wurde gebaut oder neu gestartet."
  exit 3
fi

unset GEN_TOKEN GEN_PGPW

if [ -n "$DSK_WECHSEL" ]; then
  for kv in "DATENSCHLUESSEL=$DSK_WECHSEL" "DATENSCHLUESSEL_ALT=$DSK_ALT"; do
    k="${kv%%=*}"; v="${kv#*=}"
    if grep -q "^$k=" "$DIR/.deploy.env"; then
      awk -v k="$k" -v v="$v" 'index($0, k "=")==1 { print k "=\"" v "\""; next } { print }' \
        "$DIR/.deploy.env" > "$DIR/.deploy.env.tmp" && mv "$DIR/.deploy.env.tmp" "$DIR/.deploy.env"
    else
      zeilenende_sichern "$DIR/.deploy.env"
      printf '%s="%s"\n' "$k" "$v" >> "$DIR/.deploy.env"
    fi
  done
  chmod 600 "$DIR/.deploy.env" 2>/dev/null || true
  DATENSCHLUESSEL="$DSK_WECHSEL"
  echo "  >>> NEUER Datenschluessel — JETZT in den Passwortmanager: $DSK_WECHSEL"
  echo "  >>> Den alten dort NICHT loeschen: aeltere Sicherungen brauchen ihn (DATENSCHLUESSEL_ALT)."
fi

# Stimmt der Schluessel auf dem Server mit der Kopie hier ueberein? Abweichung heisst:
# die API wuerde mit einem anderen Schluessel starten als dem, der die Daten schuetzt.
# Dann lieber hier stoppen, als unlesbare Daten auszuliefern (Start bricht ohnehin ab).
SRV_DSK=$(ssh "$SERVER" "cd '$REMOTE_DIR' && sed -n 's|^NUVORA_DATENSCHLUESSEL=\\([^# ]*\\).*|\\1|p' .env | head -1" 2>/dev/null || true)
if [ -n "$SRV_DSK" ] && [ "$SRV_DSK" != "$DATENSCHLUESSEL" ]; then
  echo ""
  echo "ABBRUCH: Datenschluessel auf dem Server weicht von .deploy.env ab."
  echo "Nichts wurde gebaut oder neu gestartet. Den richtigen Wert in .deploy.env"
  echo "(DATENSCHLUESSEL) bzw. in der .env auf dem Server eintragen — NICHT neu erzeugen."
  exit 4
fi

if [ -n "$BOOTSTRAP" ]; then
  echo "  ✓ .env ergänzt (chmod 600):$BOOTSTRAP"
  echo "    Zufallswerte erzeugt — niemand muss sie lesen oder eintippen."
  echo ""
  echo "    Optional für Mailversand und Admin-Konto (ohne läuft alles,"
  echo "    nur ohne Registrierungs- und Reset-Mails):"
  echo "      ssh $SERVER"
  echo "      cd $REMOTE_DIR && nano .env"
  echo ""
else
  echo "  ✓ .env vollständig, unverändert."
fi

# Mailversand und Kontaktadresse sind kein Pflichtwert (der Stack laeuft ohne),
# aber ihr Fehlen faellt im Betrieb erst auf, wenn eine Registrierung haengt
# oder eine Kontaktanfrage ins Leere geht. Darum hier laut sagen.
MAIL_WARN=$(ssh "$SERVER" "cd '$REMOTE_DIR' 2>/dev/null || exit 0
  host=\$(sed -n 's|^SMTP_HOST=\([^#]*\).*|\1|p' .env | tr -d ' \t' | head -1)
  from=\$(sed -n 's|^SMTP_FROM=\([^#]*\).*|\1|p' .env | tr -d ' \t' | head -1)
  mail=\$(sed -n 's|^ADMIN_EMAIL=\([^#]*\).*|\1|p' .env | tr -d ' \t' | head -1)
  [ -z \"\$host\" ] && echo 'SMTP_HOST fehlt'
  [ -z \"\$from\" ] && echo 'SMTP_FROM fehlt'
  case \"\$mail\" in
    ''|*example.com|admin) echo 'ADMIN_EMAIL ist keine echte Adresse' ;;
  esac
")
if [ -n "$MAIL_WARN" ]; then
  echo ""
  echo "  ⚠ Mailversand unvollständig:"
  printf '      %s\n' $MAIL_WARN
  echo "      Ohne diese Werte gehen Bestätigungs-, Reset- und Kontaktmails nicht raus."
  echo "      ssh $SERVER"
  echo "      cd $REMOTE_DIR && nano .env   # danach: ./deploy.sh api"
  echo ""
fi

# Eine einzige umgebrochene Zeile (nano ohne -w) macht die .env fuer docker
# compose unlesbar — und dann scheitert jeder compose-Aufruf mit einer Meldung,
# die nach etwas ganz anderem aussieht (z.B. "Port belegt", weil der eigene
# Container nicht mehr erkannt wird). Darum hier zuerst pruefen.
schritt ".env-Syntax prüfen"
ENV_BAD=$(ssh "$SERVER" "cd '$REMOTE_DIR' 2>/dev/null || exit 0
  awk '!/^[A-Z_]+=/ && !/^#/ && NF { print \"    Zeile \" NR \": kein SCHLUESSEL= am Anfang (umgebrochener Wert?)\" }' .env
")
if [ -n "$ENV_BAD" ]; then
  echo ""
  echo "  ⚠ Die .env auf dem Server ist beschädigt:"
  echo "$ENV_BAD"
  echo ""
  echo "    Das passiert, wenn ein langer Wert beim Bearbeiten umgebrochen wurde."
  echo "    Reparieren (klebt Fortsetzungszeilen zurück, sichert vorher):"
  echo "      ssh $SERVER"
  echo "      cd $REMOTE_DIR && cp -p .env .env.bak-manuell && \\"
  echo "        awk '/^[A-Z_]+=/ || /^#/ || /^\$/ { if (NR>1) print p; p=\$0; next } { p = p \$0 } END { print p }' .env > .env.fix && mv .env.fix .env && chmod 600 .env"
  echo ""
  echo "    Beim Bearbeiten 'nano -w .env' nehmen — ohne -w bricht nano wieder um."
  echo "  Deploy abgebrochen."
  exit 4
fi

# Der Port-Konflikt zeigt sich sonst erst, wenn alle Images gebaut sind und
# der Proxy als letzter Container startet — also nach mehreren Minuten.
schritt "Port prüfen"
WANT_PORT="$PORT"
PORT_USER=$(ssh "$SERVER" "
  # Nuvoras eigener Proxy darf den Port halten — der wird beim Deploy ersetzt.
  own=\$(cd '$REMOTE_DIR' && docker compose ps -q proxy 2>/dev/null | head -1 | cut -c1-12)
  holder=\$(docker ps --format '{{.ID}} {{.Names}} {{.Ports}}' 2>/dev/null | grep ':$WANT_PORT->' | head -1)

  if [ -n \"\$holder\" ]; then
    # Haelt ein Container den Port: nur melden, wenn es NICHT unser Proxy ist.
    id=\$(echo \"\$holder\" | cut -d' ' -f1)
    if [ -n \"\$own\" ] && [ \"\$id\" = \"\$own\" ]; then exit 0; fi
    echo \"docker: \$holder\"
    exit 0
  fi

  # Kein Container: dann kann nur noch ein Nicht-Docker-Prozess drauf sitzen.
  # (Sitzt ein Container drauf, taucht dessen docker-proxy hier ebenfalls auf —
  # deshalb wird ss nur geprueft, wenn oben nichts gefunden wurde.)
  if command -v ss >/dev/null 2>&1; then
    ss -tlnp 2>/dev/null | grep -E \"[:.]$WANT_PORT \" | head -1
  fi
")

if [ -n "$PORT_USER" ]; then
  echo ""
  echo "  ⚠ Port $WANT_PORT ist auf dem Server schon belegt:"
  echo "      $PORT_USER"
  echo ""
  echo "    Anderen Port nehmen — wird in .deploy.env gemerkt:"
  echo ""
  echo "      ./deploy.sh --port 8090"
  echo ""
  exit 1
fi
echo "  ✓ Port $WANT_PORT frei."

# Postgres initialisiert sein Volume nur EINMAL. Wer POSTGRES_PASSWORD spaeter
# aendert, aendert damit nicht die Rolle in der bestehenden DB — die api
# scheitert dann an "password authentication failed", was wie ein Codefehler
# aussieht, aber Datenstand ist. Hier frueh und eindeutig melden.
schritt "Datenbank-Zugang prüfen"
DB_CHECK=$(ssh "$SERVER" "
  cd '$REMOTE_DIR' || exit 0
  # Laeuft die DB ueberhaupt schon? Beim allerersten Deploy gibt es nichts zu pruefen.
  docker compose ps -q db 2>/dev/null | grep -q . || exit 0
  user=\$(grep '^POSTGRES_USER=' .env | cut -d= -f2- | tr -d '\"' | tr -d ' ')
  pass=\$(grep '^POSTGRES_PASSWORD=' .env | cut -d= -f2- | tr -d '\"' | tr -d ' ')
  db=\$(grep '^POSTGRES_DB=' .env | cut -d= -f2- | tr -d '\"' | tr -d ' ')
  [ -z \"\$user\" ] && user=nuvora
  [ -z \"\$db\" ] && db=nuvora
  out=\$(docker compose exec -T -e PGPASSWORD=\"\$pass\" db psql -U \"\$user\" -d \"\$db\" -c 'SELECT 1' 2>&1) || echo \"\$out\"
")

if printf '%s' "$DB_CHECK" | grep -qi 'password authentication failed\|role .* does not exist\|database .* does not exist'; then
  echo ""
  echo "  ⚠ Die Datenbank akzeptiert die Zugangsdaten aus der .env nicht:"
  echo "      $(printf '%s' "$DB_CHECK" | head -1)"
  echo ""
  echo "    Postgres legt Rolle und Datenbank nur beim ERSTEN Start an. Ein"
  echo "    spaeter geaendertes POSTGRES_PASSWORD erreicht die bestehende DB nicht."
  echo ""
  echo "    Passwort der Rolle nachziehen (Daten bleiben erhalten):"
  echo "      ssh $SERVER"
  echo "      cd $REMOTE_DIR"
  echo "      PW=\$(grep '^POSTGRES_PASSWORD=' .env | cut -d= -f2-)"
  echo "      docker compose exec -T db psql -U postgres -c \"ALTER ROLE <user> WITH PASSWORD '\$PW';\""
  echo ""
  echo "    Oder — LOESCHT ALLE DATEN — das Volume neu aufsetzen:"
  echo "      docker compose down --remove-orphans && docker volume rm nuvora_pgdata"
  echo ""
  exit 1
fi
echo "  ✓ Datenbank-Zugang in Ordnung."

schritt "Container bauen und starten (${BUILD_SERVICES:-alle Dienste})"
# nginx loest die Upstream-Namen (api, web) EINMAL beim Start auf und
# merkt sich die IPs. Werden die Container neu erstellt, bekommen sie neue IPs —
# der unveraenderte Proxy zeigt dann auf tote Adressen und liefert 502, obwohl
# alles laeuft. Deshalb am Ende immer neu starten: das kostet einen Wimpernschlag
# und erspart die Suche nach einem Fehler, der keiner ist.
# shellcheck disable=SC2029
ssh "$SERVER" "cd '$REMOTE_DIR' && docker compose build $BUILD_SERVICES"

# ─── Import-Probe VOR dem Umschalten ───
# Ein vergessener Import (`get_current_user` ohne `from .auth import …`) faellt
# erst beim Start der Anwendung auf — und dann steht der Container als
# „unhealthy" da, waehrend der alte schon weg ist. Die Anwendung einmal im
# frisch gebauten Image importieren kostet zwei Sekunden und faengt genau das
# ab, bevor irgendetwas ausgetauscht wird. Kein Start, kein Port, keine
# Datenbank — nur der Import.
# shellcheck disable=SC2029
if ! ssh "$SERVER" "cd '$REMOTE_DIR' && docker compose run --rm --no-deps -T --entrypoint python api -c 'import app.main' 2>&1"; then
  echo
  echo "  ✗ Die API laesst sich im neuen Image nicht einmal importieren (siehe Fehler oben)."
  echo "    Der laufende Stand bleibt unangetastet — nichts wurde umgeschaltet."
  exit 1
fi

# ─── Netz einmalig neu anlegen ───
# Aendert sich die Netzbruecke (nuvora0), haengt Compose unveraenderte Container
# OHNE ihren Dienstnamen wieder an: die API findet `db` nicht mehr und startet in
# Dauerschleife. Deshalb dann erst alles abbauen — `down` ohne -v, die Volumes
# mit den Daten bleiben.
# shellcheck disable=SC2029
ssh "$SERVER" "cd '$REMOTE_DIR' && $(cat <<'REMOTE'
c=$(docker compose ps -aq db 2>/dev/null | head -n 1)
if [ -n "$c" ]; then
  n=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.NetworkID}} {{end}}' "$c" | awk '{print $1}')
  if [ -n "$n" ] && [ "$(docker network inspect -f '{{index .Options "com.docker.network.bridge.name"}}' "$n" 2>/dev/null)" != "nuvora0" ]; then
    echo "  Netz wird neu angelegt (Container kurz aus, Daten bleiben)."
    docker compose down --remove-orphans
  fi
fi
REMOTE
)"

# shellcheck disable=SC2029
ssh "$SERVER" "cd '$REMOTE_DIR' && docker compose up -d --remove-orphans && docker compose restart proxy"

# ─── Sperre zum Heimnetz ───
# Die Container erreichen weder Router noch LAN noch den Server selbst
# (scripts/netz-sperre.sh, braucht root). Abschalten nur ausdruecklich mit
# NUVORA_NETZSPERRE=0 in .deploy.env — etwa wenn der Mailserver im LAN steht.
NETZSPERRE_OFFEN=0
if [ "${NUVORA_NETZSPERRE:-1}" != "0" ]; then
  # shellcheck disable=SC2029
  ssh "$SERVER" "bash '$REMOTE_DIR/scripts/netz-sperre.sh' install" || NETZSPERRE_OFFEN=1
  [ "$NETZSPERRE_OFFEN" = "0" ] || echo "  ⚠ NETZSPERRE NICHT AKTIV — die Container erreichen das Heimnetz."
fi

schritt "Status und Logs"
sleep 6
# shellcheck disable=SC2029
ssh "$SERVER" "cd '$REMOTE_DIR' && docker compose ps; echo '--- api log (letzte 30) ---'; docker compose logs --tail=30 api"

PORT="${PORT:-8080}"
schritt "Health-Checks (Port $PORT)"
# Gefragt wird dort, wo der Proxy wirklich lauscht: mit NUVORA_BIND haengt er an
# EINER Adresse, und localhost antwortet dann nicht (000 bei gesundem Server).
# Compose nennt die Adresse selbst; ohne Antwort bleibt es bei localhost.
ADRESSE=$(ssh "$SERVER" "cd '$REMOTE_DIR' && docker compose port proxy 80" 2>/dev/null | head -n 1 || true)
ADRESSE="${ADRESSE:-localhost:$PORT}"
ADRESSE="${ADRESSE/#0.0.0.0:/localhost:}"
CV=$(ssh "$SERVER" "curl -s -o /dev/null -w '%{http_code}' 'http://$ADRESSE/api/health'" || echo "000")
# Lernpfad ist ins Web eingebaut: seine Statik kommt vom web-Container (/lp/).
LP=$(ssh "$SERVER" "curl -s -o /dev/null -w '%{http_code}' 'http://$ADRESSE/lp/index.html'" || echo "000")
echo "  /api/health  -> $CV   (Nuvora-Kern)"
echo "  /lp/         -> $LP   (Lernpfad-Statik im web)"

# Phase 1 ist hier zu Ende — ausgeliefert ist ausgeliefert.
schritte_bilanz
phase_ende

echo ""
echo "========================================"
if [ "$CV" = "200" ] && [ "$LP" = "200" ]; then
  echo "  Nuvora ausgeliefert — beide Module gesund."
  echo "  ${SITE_URL:-http://localhost:$PORT}"
  echo "========================================"
  # Health sagt nur "Container laeuft". Der Selbsttest sagt, ob jedes Modul,
  # die Einrichtung und die Seiten wirklich funktionieren.
  if [ "$SELFTEST" = "1" ]; then
    SELFTEST_ARGS=()
    [ "$SELFTEST_VOLL" = "0" ] && SELFTEST_ARGS+=(--schnell)
    phase_start pruefen "$PHASE2_ETAPPEN"
    # Kein eigener Schlusssatz: die Zusammenfassung des Selbsttests sagt bereits
    # alles. Der Rueckgabewert traegt das Ergebnis nach aussen.
    set +e
    "$DIR/selftest.sh" "${SELFTEST_ARGS[@]+"${SELFTEST_ARGS[@]}"}"
    SELFTEST_RC=$?
    set -e
    # Die gebrauchte Zeit wird gemeldet, BEVOR ueber den Rueckgabewert
    # entschieden wird: wie lange die Pruefung lief, stimmt auch dann, wenn sie
    # inhaltlich etwas zu beanstanden hat.
    phase_ende
    [ "$SELFTEST_RC" = "0" ] || exit 1
  fi
else
  [ "$CV" != "200" ] && echo "  ⚠ Nuvora-Kern nicht gesund (health=$CV)"
  [ "$LP" != "200" ] && echo "  ⚠ Modul Lernpfad nicht gesund (status=$LP)"
  echo "  Logs oben prüfen."
  echo "========================================"
  exit 1
fi
