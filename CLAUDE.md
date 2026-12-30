# CLAUDE.md

> **Kein Projektdokument.** Das hier ist die Arbeitsanweisung für den
> KI-Assistenten (Claude Code), der an diesem Repository arbeitet: Regeln,
> Fallstricke, Entscheidungen mit Begründung. Wer wissen will, **was** Nuvora
> ist und wie man es betreibt, liest [README.md](README.md).

## Das Prinzip

**Nuvora ist die Basis, Module sind Gäste.** Der Kern besitzt Konten, Klassen und Schüler. Module (CardVote, Lernpfad) arbeiten auf diesen Daten, besitzen sie aber nicht, und werden pro Lehrkraft zugeschaltet.

Daraus folgen drei Regeln, die jede Änderung einhalten muss:

- **Kein Modul besitzt Klassen oder Schüler.** Die liegen im Kern. Ein Modul, das eigene anlegt, hat den Sinn der Plattform gebrochen.
- **Kein Modul hat eigene Konten.** Der Kern authentifiziert, Module erben.
- **Module hängen nicht voneinander ab.** CardVote muss ohne Lernpfad vollständig funktionieren und umgekehrt. Verbindendes (Themen, später die Wochenplanung) ist **Zusatz, nie Voraussetzung**: `questions.topic_id` ist deshalb optional und `ON DELETE SET NULL`. Ein Feature, das CardVote ohne Lernpfad kaputt macht, ist falsch gebaut — auch wenn es fachlich reizvoll klingt.

Verzeichnisse folgen der Architektur, nicht der Herkunft: `apps/api` (Kern + Modul-Router) und `apps/web` (Shell + Modul-Seiten). Die Lernpfad-Statik liegt **in** `apps/web/public/lp/` und wird in-page gemountet — es gibt **kein** `apps/lernpfad` mehr. Es gibt auch kein `apps/cardvote` — der Kern kann nicht in einem seiner Module liegen.

## Status

Der Rahmen steht, alle Module sitzen auf dem Kern (die Tabelle nennt die drei,
an denen sich die Bauformen zeigen — die vollständige Liste ist `REGISTRY` in
`apps/api/app/routers/modules.py`):

| Modul    | Pfad         | Form                                    |
| -------- | ------------ | --------------------------------------- |
| CardVote | `/cardvote/*` | React im Rahmen                        |
| Lernpfad | `/lernpfad`  | bestehende Vanilla-JS-App, nativ in-page gemountet |
| Auswertung | `/auswertung` | React im Rahmen (Notenbuch + Klassenarbeiten) |

Keins hat noch eigene Konten, Klassen oder Datenbank. Die Datenübernahme der Bestandsdaten aus der alten Lernleiter-Installation ist erledigt; das Skript wurde entfernt.

### Aufbau heute

`docker-compose.yml` (Root) + `nginx.conf` (Root) fahren alles zusammen:

| Pfad             | Ziel                                    |
| ---------------- | --------------------------------------- |
| `/`              | `web:3000` (Shell + alle React-Seiten)  |
| `/api/`, `/ws/`  | `api:8000`                              |
| `/lp/`           | Lernpfad-Statik, ausgeliefert vom `web`-Container (kein eigener Container mehr) |

`/lernpfad` ist eine React-Seite mit Nuvoras Navbar. Die erprobte Vanilla-JS-App ist **ins Web-Projekt eingebaut**: ihre Statik liegt unter `apps/web/public/lp/` (index.html, css, js, vendor) und wird vom `web`-Container ausgeliefert — **kein eigener lernpfad-Container mehr** (früher `/lernpfad-app/` hinter dem Proxy). `LernpfadModule.jsx` mountet sie **nativ in-page** (kein iframe): injiziert das Markup von `/lp/index.html` in einen Host `#lp-app`, lädt `style.scoped.css` (das komplette Lernpfad-CSS unter `#lp-app` gescopet, damit `:root`/`body`-Regeln nicht ins Shell-Theming lecken) und führt `js/app.js` im selben Fenster aus. `app.js` erkennt den In-page-Modus über `window.__nuvoraInPage` und hängt die Rahmen-Klassen (`embedded`/`authed`) an `#lp-app` statt an `html`/`body`. Kommunikation per `window.postMessage` (Theme/Tab rein, Modal/Toast/Tab raus). Gleiche Origin, daher erbt die App Nuvoras Token aus `localStorage`. Bearbeiten der App: direkt in `apps/web/public/lp/` (eine Quelle; `style.scoped.css` ist die gescopete Fassung von `style.css`).

### Modulregister

`apps/api/app/routers/modules.py` — `REGISTRY` listet die Module **im Code**: ein Modul existiert nur, wenn es Code dazu gibt. Die DB (`user_modules`) merkt sich nur, wer was aktiviert hat.

**Ein Modul ist nicht immer alles oder nichts.** `ModuleDef.optionen` deklariert **abschaltbare Teile** (`ModulOption`), `user_modules.optionen` hält je Lehrkraft nur die Abweichung — fehlt ein Schlüssel, gilt die Voreinstellung aus der REGISTRY, und was dort nicht mehr steht, fällt beim Lesen heraus statt als Geist weiterzuleben (`_optionen_an`). Das sind ausdrücklich **Anzeige-Optionen, keine Schranke**: sie blenden aus, sie sperren nicht — die Daten bleiben, die Endpunkte antworten weiter. Wer eine Schranke braucht, nimmt `modul_pflicht`. Erster Fall: SEGEL im Sitzplan (Orga) — das Konzept einer einzelnen Schule, und wer es nicht kennt, hat sonst einen Schalter und ein Kürzel am Platz, die ihm nichts sagen; das ganze Modul dafür abzuschalten wäre zu grob, dann wären Anwesenheit und Ausleihe mit weg. **Jedes Modul mit unabhängigen Teilen hat solche Optionen** — Auswertung (Notenbuch / Klassenarbeiten), Orga (Sitzplan / Anwesenheit / Ausleihe / SEGEL / Checklisten), Notizbrett (Notizzettel / Aufgaben), Kalender (Stundenplan / Zeitleiste / freie Zeiträume), Karteikarten (Fortschritt). Ein Ziel in `ziele.js` nennt seine Option (`option: "<key>"`), und **eine** Funktion beantwortet beide Fragen auf einmal — läuft das Modul, ist der Teil an: `useZielFilter()`. Sie filtert Navigation, Suche **und** die Modul-Kachel auf der Startseite; vorher prüfte jede Stelle nur das Modul, und ein abgeschalteter Teil stand weiter in der Liste. Der gerade offene Reiter wird nie versteckt — sonst stünde man auf einer Seite, die die Navigation nicht mehr kennt. Orga hatte dafür einmal einen **eigenen Reiter „Optionen"** samt Liste im localStorage — dieselbe Sache zweimal, und er stand als vermeintlicher *Inhalt* des Moduls in Suche und Startseiten-Kachel. **Eingestellt werden sie an EINER Stelle: im Profil unter „Teile der Module".** Zwei Anläufe davor sind an derselben Sache gescheitert — in `/modules` entscheidet man **einmal**, ob es ein Modul gibt, und geht wieder weg; im Zahnrad der Modulseite (`useModulTeile`, inzwischen entfernt) standen sie neben den Ansichts-Schaltern, die je Kurs gelten, während sie selbst fürs ganze Konto gelten, und nach dem Profil-Abschnitt gab es sie doppelt. Die Wirkung bleibt dieselbe: `useModulOption` fragt sie ab, `useZielFilter` filtert Navigation, Suche und Kachel. Im Frontend fragt `useModulOption(modul, option)` ab; solange der Modulstand noch nicht da ist, antwortet er **`true`** — sonst blitzt bei jedem Aufruf die abgeschaltete Fassung auf und die Seite baut sich vor den Augen um. Regressionstest `apps/api/tests/test_modul_optionen.py`, Roundtrip in `inhalt_orga` (scripts/systemtest.py).

Im Frontend liest `src/core/modules.js` das aus; `ModuleGate` in `main.jsx` schützt die Modul-Routen — ohne Aktivierung landet man bei `/modules`. Neue Module: Eintrag in `REGISTRY`, Routen in `main.jsx` hinter `ModuleGate`.

Bestandskonten werden beim Start einmalig angeschlossen (`users.modules_initialized`), damit niemand nach dem Umbau vor einer leeren Shell steht.

**Ein vorgeschalteter Dienst kann Skripte in die Seite schreiben — und unsere CSP blockt sie.** Nuvora liefert kein einziges Inline-Skript aus (`script-src 'self' 'wasm-unsafe-eval'`, siehe `nginx.conf`); Cloudflare schreibt mit **„JavaScript Detections"** (Bot-Management) und **„Rocket Loader"** trotzdem eines hinein, und dann steht bei jedem Aufruf „Refused to execute a script because its hash, its nonce, or 'unsafe-inline' does not appear in the script-src directive" in der Konsole. Das kostet keine Funktion (nur Cloudflares Bot-Signal fällt aus), sieht aber aus wie ein Fehler der Seite und verdeckt echte Meldungen im Browser-Rundgang. **Der Ausweg ist, es dort abzuschalten, nicht `'unsafe-inline'` zu erlauben** — die Erlaubnis wäre für jedes fremde Skript offen, das je in die Seite kommt. Probe „keine fremden Inline-Skripte" in `scripts/selftest.py` (Warnung: abstellen lässt es sich nur, wo der Dienst konfiguriert wird). Dieselbe Stelle erklärt auch `max-age=14400` auf `/sw.js`: Cloudflares Browser-Cache-TTL überschreibt die Kopfzeile der Herkunft, solange sie nicht auf „Respect Existing Headers" steht.

**Der Deploy schickt das ARBEITSVERZEICHNIS, nicht den letzten Commit.** `deploy.sh` rsynct, was auf der Platte liegt — gewollt (etwas ausprobieren, ohne zu committen), aber hinterher sieht man dem Server nicht an, was auf ihm liegt: „ich habe doch deployt, im Web ist nichts anders" ist genau dieser blinde Fleck (der Lauf war in Ordnung, er lag nur vor den letzten Änderungen). Deshalb steht im Kopf jedes Laufs der **Stand**: Commit, Uhrzeit, dazu eine Warnung bei ungespeicherten Änderungen und bei Commits, die noch nicht gepusht sind. Dazu die zweite Falle derselben Frage: **`/sw.js` darf nicht gecacht werden** — der Service-Worker entscheidet, was der Browser sieht, und ein vorgeschalteter Proxy setzte hier `max-age=14400`; Browser umgehen den Cache beim Update-Check erst ab 24 h. Eigener `location`-Block in `apps/web/nginx.conf`, Probe „Service-Worker wird nicht gecacht" in `scripts/selftest.py` (**Warnung**, kein Fehler: den Kopf setzt womöglich ein Proxy, an den diese Installation nicht herankommt).

### Selbsttest nach dem Deploy

Ausführlich (Proben, Reihenfolge, Fallstricke): [`docs/claude/selbsttest.md`](docs/claude/selbsttest.md) — **lesen, bevor du `selftest.sh` oder `scripts/selftest*` änderst.**

### Alles wird im Wurzelverzeichnis konfiguriert

`apps/*` enthält **nur noch Quellcode und Dockerfile**. Kein eigenes Compose, kein eigenes `.env`, kein eigenes `deploy.sh` — das ist bewusst so und soll nicht zurückwandern.

| Ort                | Zweck                                       |
| ------------------ | ------------------------------------------- |
| `.env`             | Secrets, Ports, SMTP (gitignored)           |
| `.deploy.env`      | Zielserver für `deploy.sh` (gitignored)     |
| `config/site.json` | Betreiberdaten (gitignored)                 |

Pflicht-Env: `POSTGRES_PASSWORD`, `TOKEN_SECRET` — Compose bricht ohne sie bewusst ab, damit keine Default-Credentials in Produktion landen.

`config/site.json` ist die **einzige** Quelle der Betreiberdaten. `Legal.jsx` (im Rahmen) fetcht `/site.json`, das der Proxy aus dem `config`-Mount ausliefert — kein per-Modul-Config, kein `server.js` mehr. Früher hatte jedes Modul seine eigene Datei (`config/site.json` vs. `frontend/public/legal-config.json`) mit eigenem Schema — die waren bereits inhaltlich auseinandergelaufen. Schema ist jetzt das deutsche (`betreiber`, `strasse`, `plz_ort`, …).

### Als Nächstes

**Der Umbau auf Kurse (entschieden am 06.09.2026).** Die Frage kam vom Nutzer: „was ist der Sinn von Klassen? Ich könnte doch einfach die Kurse anlegen und dabei sagen: entweder leer oder aus einer Klasse erstellen." Sie trifft einen echten Bruch — Nuvora führt heute **Fach-Klassen** („7.5 LZ", „7.5 Mathematik") mit denselben Kindern als getrennten Zeilen, zusammengehalten von `schueler.zeilen_der_person` und `_sync_siblings`. Das hielt die Daten zusammen, beantwortete aber „wie steht Anna insgesamt da?" nicht.

Der Weg in vier Etappen, jede für sich lauffähig:

1. **Person-Ebene** (erledigt): `persons` hält das Kind einmal — Name, Foto, Niveau, Förderschwerpunkte, Maßnahmen, Notizen, Klassenleitung, Zugangs-Token; `students.person_id` macht die alte Zeile zur **Zugehörigkeit**. Die Übernahme (`app/personen.py`, beim Start, idempotent) erkennt dieselbe Person am Namen je Konto — mehr gibt der Bestand nicht her, und genau so arbeitete die Krücke vorher schon. **Es wird nichts gelöscht und nichts umgehängt**: die alten Felder an `students` bleiben stehen, solange die Module darauf rechnen. Regressionstest `apps/api/tests/test_personen.py`.
2. **Auswertung je Person** (erledigt): `GET /api/personen` und `/api/personen/{id}/auswertung` — ein Kind quer über seine Kurse, Seite `/personen`. Das Foto hängt an der Person (`/api/personen/{id}/photo`), `Portrait quelle="person"`. Gerechnet wird nichts Neues: der Themenstand kommt aus `results.themenprofil`, wie der Papierkorb seine Modul-Funktionen ruft. Zwei Rechnungen wären zwei Wahrheiten.
3. **Kurse als einzige Bedienebene** (fast fertig): „aus einem anderen Kurs entwickeln" steht neben dem Namensfeld (`aus_kurs_id`) — übernommen werden die **Kinder**, nicht ihre Daten: Noten, Karten und Anwesenheit bleiben, wo sie entstanden sind. Beide Wege der Zugehörigkeit zählen dabei (einzeln hinzugefügt und über eine ganze Klasse). Kinder werden **im Kurs** gepflegt (`GET/POST /api/kurse/{id}/kinder`, Reihenfolge, Entfernen; Oberfläche `components/KursKinder.jsx` im Bearbeiten-Bereich des Kurses). Träger bleibt vorerst die **Klasse** — `students.class_id` ist NOT NULL und hängt an Noten, Karten und Scans; ein Kurs ohne Klasse bekommt beim ersten Kind still eine, benannt wie er selbst. Diese Krücke fällt in Etappe 4; sie vorher zu entfernen wäre Datenverlust auf Raten. Sortiert wird `position`, **nie** `card_id` (gedruckte Karte, von jedem Scan referenziert). **Entfernen heißt zweierlei, und das ist Absicht**: ein im Kurs angelegtes Kind hat nur diesen einen Ort — dort geht beim Entfernen die Zeile samt Noten und Karten (die Oberfläche fragt vorher). Sitzt es über eine Klasse im Kurs, die **auch anderen Kursen** gehört, gehört die Entscheidung dorthin: 409 mit Grund statt stillem Nichtstun. Erst prüfen, dann anfassen — ein Rollback mitten in der Anfrage lässt geladene Objekte abgelaufen zurück, und der nächste Zugriff scheitert an einer Stelle, die mit der Sache nichts zu tun hat. **Foto und Name gehören der Person** (`PATCH /api/personen/{id}`, `POST/DELETE /api/personen/{id}/photo`): vorher hing das Bild an der Zeile — dasselbe Kind hatte in Mathe eins und in Deutsch keins. Der Name wandert beim Ändern **mit** auf alle Listenzeilen (sie führen ihn heute noch selbst); die übrigen Angaben stehen nur noch an der Person. Eine **Namensliste** füllt den Kurs in einem Zug (`POST /api/kurse/{id}/kinder/import`, eine Zeile je Kind, Doppelte werden übersprungen statt verdoppelt). Offen: `/classes` aus der Navigation nehmen — dazu fehlt noch nichts Fachliches, es ist der Schnitt, nach dem es kein Zurück gibt.
4. **`class_id` aus den Modulen entfernen** (angefangen): Beim Start wird **jede** Tabelle, die beide Schlüssel trägt, an ihren Kurs angeschlossen — nicht mehr nur die fünf von damals (`grade_sections`, `grade_overrides`, `grade_entries`, `seating_plans`, `orga_items`, `card_decks`, `card_folders`, `work_analyses`, `exam_dates`, `calendar_entries`, `segel_status`, `timetable_slots`, `pap_aufgaben`). Idempotent, und **mehrdeutige Fälle bleiben leer**: liegt eine Klasse in mehreren Kursen, wäre jede Wahl geraten — dort ordnet die Lehrkraft zu. `apps/api/tests/test_umbau_kurse.py` hält beides fest: was angeschlossen werden **muss** (sonst bleibt `class_id` für immer nötig) und welche Tabellen noch gar keinen Kurs kennen — davon ist nur noch **eine** übrig: `grade_categories`. Eine Notenspalte hängt an ihrem **Abschnitt**, und der kennt den Kurs; ein zweiter Schlüssel daneben wäre eine zweite Wahrheit, also genau die Redundanz, die der Umbau beseitigen soll. Alle übrigen (`attendance`, `sessions`, `zufall_draws`, `quartal_dividers`, `plan_weeks`, `learning_ladders`) haben ihre `kurs_id` bekommen und werden beim Start angeschlossen. **Und jede NEUE Zeile bringt ihren Kurs selbst mit** (`kurs_der_klasse` in `kursmitglieder.py`, benutzt beim Eintragen von Fehlzeiten, beim Start einer Abstimmung, beim Ziehen, beim Quartalsteiler und beim Anlegen einer Lernleiter): die Migration holt nur den Bestand — ohne das entstünden ab morgen wieder Zeilen ohne Kurs, und `class_id` ließe sich nie entfernen. Mehrdeutig heißt auch hier `None`. Der Wächter dazu steht in `test_umbau_kurse.py` (`test_neue_zeilen_tragen_ihren_kurs`). Zuletzt fällt `school_classes` samt Fach-Klassen-Krücke.

### Wochenplanung (im Modul Kalender umgesetzt)

Die ursprünglich separat gedachte Wochenplanung ist Teil des **Moduls Kalender** geworden: wiederkehrender **Stundenplan** (Wochentag × Stunde, Klasse je Slot, Uhrzeiten), an einen Kalender-Eintrag lässt sich ein **CardVote-Quiz, ein Karten-Deck oder eine Lernleiter** planen (Selektor nur bei aktivem Modul, Regel 3), das verknüpfte Deck wird am Kalendertag automatisch freigeschaltet, und **freie Zeiträume** (Ferien/Feiertage) blenden Stunden und Einträge aus. Bleibt Zusatz, kein Fundament — CardVote/Karten laufen ohne den Kalender voll.

## Was ist Nuvora

Werkzeug **für Lehrkräfte** — keine Lernplattform. Lernende haben keine Konten und loggen sich nie ein; sie tauchen nur als Datensätze auf, die die Lehrkraft verwaltet. Deutschsprachig (UI, Kommentare, Daten).

### Ziele

1. **Geteilte Klassen/Schüler** — einmal anlegen, in beiden Modulen nutzen.
2. **Ergebnisse steuern Lernpfad** — schwache Themen aus CardVote-Tests erzeugen passende Aufgaben im Lernpfad.
3. **Ein Login, eine Domain.**
4. **Öffentlich anbieten** — Registrierung, Datenschutz, Mandantentrennung **pro Lehrkraft**.

## Die Module

Details je Modul (Dateien, Datenmodell, Entscheidungen): [`docs/claude/module.md`](docs/claude/module.md) — **vor jeder Änderung an einem Modul den passenden Abschnitt lesen.**

- **CardVote — `apps/api` + `apps/web`** — Im Rahmen, unter `/cardvote/*`.
- **Lernpfad — `apps/web/public/lp/` (in-page in `apps/web` gemountet)** — Auf dem Kern, aber **nicht in React nachgebaut**: die bestehende App läuft eingebettet unter `/lernpfad` weiter.
- **PAP-Editor — `apps/api/app/routers/pap.py` + `apps/web/src/pages/Pap.jsx`** — Programmablaufpläne nach DIN 66001.
- **Körper — `apps/web/src/core/koerper.js` + `apps/web/src/pages/Koerper.jsx`** — Geometrische Körper zum Anfassen (Nachbau der Idee von geometricsolids.org, nichts übernommen; Wunsch des Nutzers, 03.10.2026).
- **Zahlenstrahl — `apps/web/src/core/zahlenstrahl.js` + `apps/web/src/pages/Zahlenstrahl.jsx`** — Rechnen mit Pfeilen (Wunsch des Nutzers, 10.11.2026).
- **Waage — `apps/api/app/waage.py` + `routers/waage.py` + `apps/web/src/core/waage.js` + `components/WaageEditor.jsx`** — Äquivalenzumformungen am Modell der Balkenwaage (Wunsch des Nutzers, 03.10.2026).
- **Reihen — `apps/api/app/routers/reihen.py` + `apps/web/src/pages/Reihen.jsx`** — Unterrichtsreihen als **Vorlage** (Wunsch des Nutzers, 09.11.2026: „gehaltene Stunden im nächsten Jahr wiederholen … mit allem, PDFs, Notizen fürs nächste Mal").
- **KI-Rennen — `apps/web/src/core/rennen.js` + `apps/web/src/pages/Rennen.jsx`** — Autorennen von oben plus eine KI, die durch **Mutation** fahren lernt (Wunsch des Nutzers, 04.10.2026: „die SuS sollen sehen, wie eine KI immer besser im Fahren wird").
- **Förderplan — `apps/api/app/routers/foerderplan.py` + `apps/web/src/pages/Foerderplan.jsx`** — Individuelle Förderpläne je Kind (Wunsch des Nutzers, 08.12.2026; Vorlage: die Hessischen Mustervorlagen, Teil I Fachplan und Teil II allgemeiner Plan).
- **Nachteilsausgleich — `apps/api/app/routers/nta.py` + `apps/web/src/pages/Nta.jsx`** — Das **Verfahren** zum Nachteilsausgleich je Kind (Wunsch des Nutzers, 08.12.2026; Vorlage: der Ablauf einer Schule — Antrag, Beobachtung durch die Fachlehrkräfte, Klassenkonferenz, Entscheidung der Sc …
- **Gutachten — `apps/api/app/routers/gutachten.py` + `apps/web/src/pages/Gutachten.jsx`** — Gutachten über Lehrkräfte in Ausbildung schreiben und drucken (Wunsch des Nutzers, 25.12.2026).
- **Ausbildungsbeauftragte — `apps/api/app/routers/abb.py` + `apps/web/src/pages/Abb.jsx`** — Gutachten über Lehramtsanwärter:innen mit Lückenprüfung (Wunsch des Nutzers, 25.12.2026).
- **Code-Detektiv — `apps/web/src/codedetektiv/`** — Ursprünglich eigenständige Client-App (React 19 + Vite), **inzwischen nativ in die Shell portiert** (kein iframe mehr).
- **Auswertung (Notenbuch + Klassenarbeiten) — `apps/api/app/routers/noten.py`, `klassenarbeit.py` + `apps/web/src/pages/Auswertung.jsx`** — Notenbuch, eigenständig wie die anderen.
- **iPhone/iPad: keine eigene App** — Es gab eine Capacitor-Hülle (`apps/ios`); entfernt am 10.11.2026 auf Wunsch des Nutzers, weil sich kein Weg fand, sie ohne Signatur und Entwicklerkonto auf ein Gerät zu bekommen.
- **Desktop-App — `apps/desktop`** — Electron-Hülle um dieselbe Weboberfläche (eigenes Fenster, Dock-Icon).

## Datenübernahme (erledigt)

Die Bestandsdaten aus der alten Lernleiter-SQLite sind in den Kern übernommen; das Skript `scripts/migrate-lernleiter.py` wurde danach entfernt.

## Konventionen

Die Regeln stehen ausführlich, mit Begründung, in `docs/claude/`. Hier nur die Leitsätze.
**Bevor du in einem Bereich etwas änderst, lies die passende Datei ganz** — die Begründungen
dort verhindern, dass bereits verworfene Wege erneut gebaut werden.

**Neue Regeln** kommen in die passende Datei unter `docs/claude/` (ausführlich) und hier als
eine Zeile ins Verzeichnis — nie mehr als Absatz in diese Datei. CLAUDE.md muss klein bleiben (Ziel: unter 60k Zeichen).

### Grundsätze: Daten, Konten, Kern — [`docs/claude/grundsaetze.md`](docs/claude/grundsaetze.md)

- Deutsch für UI, Daten und Kommentare; Code-Bezeichner Englisch
- Die Admin-Prüfung steht in `apps/api/app/admin.py`
- Kein Alembic.
- Schüler sind Daten, keine Nutzer
- Ein Papierkorb, im Kern.
- Live-Daten nie durch delete+recreate gefährden.
- Ein Modul hat zwei Texte: einen Satz und die Beschreibung.
- Kein Erklärtext für Selbsterklärendes.
- Eine Aufgabe darf sagen, woraus sie entstand — ohne Fremdschlüssel.
- Der Jahrgang ist TEXT, keine Zahl.
- Namen in Teilen, gespeichert als EIN Name
- Reihenfolge ist `students.position`, niemals `card_id`.
- Fach und Jahrgang stehen am OBERTHEMA — Unterthemen erben.
- Die Administration ist nicht mehr nur Konto 1.
- Das Schuljahr hängt am KONTO, nicht an der Klasse.
- Ein Import fragt, woran er hängt.
- Die Tafel merkt sich mehrere Tafeln — am Konto, nicht im Browser.
- Was eine Lehrkraft einmal gesehen hat, merkt das KONTO — nicht das Gerät.
- „Unbekannt" ist nicht „unbenutzt".

### Offline, Service-Worker, App-Hülle, iPhone — [`docs/claude/offline-und-app.md`](docs/claude/offline-und-app.md)

- Offline heisst: ALLE Seiten, nicht nur die besuchten.
- Auf dem iPhone ist die installierte App ein eigenes Fenster — und das kostet vier Dinge.
- Offline lesen wird vorgeführt, nicht behauptet — und zwar KALT.
- Anmeldefelder tragen `name`, `id` und `autoComplete`.
- Schlechtes Netz ist nicht offline — und war der schlimmere Fall.
- Offline steht und fällt mit https — und das Gerät sagt es jetzt selbst.
- Offline schreiben heißt versionieren: `apps/api/app/versionierung.py`.
- Offline schreiben: gepuffert wird alles, gesperrt ist die Ausnahme.
- Nach einem Update sagt Nuvora beim naechsten Anmelden, was neu ist.
- Die App laedt man im Profil, und die Liste zeigt nur, was es wirklich gibt.
- Datensparen steht an ZWEI Stellen und muss zusammen geändert werden.
- Die neue Fassung wird DRÜBERGELEGT, nicht verlinkt.
- Ein hängender Service-Worker repariert sich selbst — einmal am Tag.
- Ein hängender Service-Worker ist mit einem Menüeintrag zu beheben.
- Die Fassung der Hülle folgt `apps/api/VERSION`.
- Die App-Hülle sagt selbst, wenn es eine neuere gibt.
- COOP und COEP gehen nur über https hinaus.

### Oberfläche und Design-Bausteine — [`docs/claude/ui-und-design.md`](docs/claude/ui-und-design.md)

- Stile kommen aus `apps/web/src/components/Icons.jsx`
- Eine Höhe, eine Form.
- Lange Auswahllisten sind suchbar: `components/SuchSelect.jsx`.
- `ViewMenu` kann Schalter und Auswahl
- `useEntwurf` braucht eine STABILE Grundlage und ein OBJEKT.
- Wo sich etwas ändern lässt, gibt es einen Speichern-Knopf — ohne Ausnahme.
- Ein Notizzettel behält seine Größe.
- Ein Textknopf, der wie ein Link aussieht, heißt `linkBtn`
- Was mit `flex: 1` steht, braucht `minWidth: 0`.
- Es gibt Leitern, und ein Test bewacht sie.
- Mehrere Knöpfe, ein Gedanke: `Segment`.
- In einer Werkzeugleiste trägt ein Knopf sein Symbol, nicht seinen Namen.
- Startseite: ein Widget zeigt, eine Kachel verlinkt — beides frei wählbar.
- Die Seitenleiste ist der Weg zwischen den Bereichen; kein Wechsler in der oberen Leiste.
- Leisten-Bausteine heißen `toolbarBtn`/`toolbarBtnPrimary`/`toolbarInput`
- Werkzeugleisten haben eine Bauform
- Der Weg in ein anderes Modul geht über die Seitenleiste und über die Suche
- Was aus einem Datumsfeld kommt, wird geprüft: `parseYmd` (core/datum.js).
- Wer eine `KursKlasseSelect` einbaut, gibt `kursValue` mit.

### Kalender, Stundenplan, WebUntis — [`docs/claude/kalender-und-stundenplan.md`](docs/claude/kalender-und-stundenplan.md)

- Fremde Termine gehen nur auf Wunsch mit hinaus — und „loeschen“ heisst dort ausblenden.
- Vergangene fremde Termine bleiben: `external_event_archive`.
- Ein Termin über mehrere Tage ist EIN Eintrag.
- Terminierte To-dos gehen in die Kalender nach draußen — read-only.
- Der Kalender wird gesucht, nicht durchgeblättert.
- Ein Tag wird von oben nach unten gelesen: die Einträge stehen nach Uhrzeit.
- Übersichtlich ist das Ziel des Kalenders, nicht Vollständigkeit.
- Was ausgeblendet ist, steht an EINER Stelle: einer Fläche über dem Kalender
- Externe Kalender lassen sich einzeln ausblenden.
- Die Zeitleiste zeigt den Kurs auf EINER Achse — und rechnet nichts Eigenes.
- Ein Kurs heißt „Fach · Kursname", und zwar überall gleich.
- Der Kalender geht in beide Richtungen — und die zwei Wege sind nicht dasselbe.
- Eine Serie ist EIN Eintrag plus Regel.
- Im fremden Kalender heißt ein Eintrag „Fach · Kurs" — immer.
- Die eigene Uhrzeit eines Eintrags schlägt die seiner Stunde — überall gleich.
- Ein leerer Tag zeigt das Raster, keinen Satz.
- Die Uhrzeit steht im Kopf des Eintrag-Dialogs, nicht zweimal.
- Der Verlaufsplan zeigt, wo man gerade steckt.
- Der Eintrag-Dialog zeigt fünf Felder, der Rest liegt unter „Erweitert".
- WebUntis wird gelesen, nie beschrieben — und die API ist der Hauptweg, nicht der einzige.
- Eine Klassenarbeit kann die Stunde ersetzen — und „entfällt" bleibt EINE Bauform.
- Eine Pause ist kein Datensatz, sondern der Abstand zwischen zwei Stunden.
- Der Stundenplan wird in einem MODUS bearbeitet, und ein Kurs kann in der Pause liegen.
- Die 0. Stunde ist ein Vorspann, keine verschobene Zählung.
- Ein Stundenplan gehört zu einem Halbjahr.

### Notenbuch, Anwesenheit, Klassenarbeiten, Rückmeldung, Förderung — [`docs/claude/noten-anwesenheit-klassenarbeiten.md`](docs/claude/noten-anwesenheit-klassenarbeiten.md)

- Die Anwesenheit öffnet in der Stunde, die gerade läuft — und behält die verlinkte Klasse.
- Frischer Serverstand und eigene Eingabe werden ZUSAMMENGEFÜHRT, nicht gegeneinander verworfen.
- Gefärbt wird nur, wo ein Tag DRANSTEHT.
- Eine Notenspalte gehört EINER Stunde, nicht dem ganzen Tag.
- Wer die Fehlzeiten holt, nennt seinen KURS.
- „Kanonisch" heißt überall dasselbe — sonst bleibt die Farbe aus.
- Ein Schultag ist ein Tag der SCHULE, kein UTC-Tag.
- „Bei dem Thema gefehlt" wertet wie ein Bonus, nicht wie ein Rabatt.
- Der Sitzplan zoomt mit zwei Fingern
- Hervorheben im Sitzplan hat drei Arten und EINE Anzeige.
- Anwesenheit ist immer pro Kurs — und der Übertrag aus einer früheren Stunde ist ein VORSCHLAG.
- Frühwarnung rechnet an einer Stelle und diagnostiziert nichts.
- Ein Klassenarbeitstermin kennt seine Themen.
- Eine E/G-Arbeit ist EINE Arbeit mit zwei Blättern.
- Das dritte Blatt einer Arbeit: „Förder“ (niveau F, `foerder_id`).
- Wahlaufgaben: zwei Blätter, je Kind und Aufgabe gewählt.
- Fehlerarten sagen WORAN, Punkte sagen WIE VIEL.
- Der Notenverlauf legt beide Quellen auf EINE Achse
- Die Rückmeldung rechnet an EINER Stelle — `apps/api/app/rueckmeldung.py`.
- Der Rückmeldebogen ist das Blatt des Kindes, nicht die Auswertung der Lehrkraft.
- Die Rückmeldung einer Klassenarbeit geht auch hinter den QR-Code — erst nach Freigabe.
- Themenstand rechnet gewichtet, nicht gemittelt.
- Aus dem Notenbuch wird nur ANGESEHEN.
- Was zur PERSON gehört, wird an einer Stelle geändert: `PATCH /api/classes/students/{id}`
- Fördermaßnahmen hängen am Kind, nicht am Modul.
- Das Förder-Vokabular ist fest und wortgleich

### Quiz, Fragesets, Karteikarten, Code-Detektiv — [`docs/claude/quiz-und-karteikarten.md`](docs/claude/quiz-und-karteikarten.md)

- Ein Quiz geht auf zwei Wegen hinaus, und sie sind nicht dasselbe.
- Die Excel-Vorlage für Fragen kennt E/G.
- Eine Antwort lässt sich in der Auswertung ändern — das Original bleibt.
- Quizze und Fragesets haben eine Reihenfolge.
- Ein Foto hat zwei Größen.
- E/G-Differenzierung liegt am Quiz, gewertet wird an einer Stelle.
- Ausnahme von Regel 3, ausdrücklich entschieden: Karteikarten werden über den Kalender ausgerollt.
- Karteikarten liegen in EINER Sammlung.
- Die Auswertung eines Kartenstapels fragt nach der KARTE, nicht nach dem Kind.
- Aus einem Reifegrad wird keine Note.
- Die Reihenfolge eines Stapels gehört dem STAPEL, das Mischen auch.
- Ein Fragenbild ist ein eigener Upload
- Code-Detektiv: ein Ergebnis gehört einem Rätsel der Sitzung und einem Spieler.

### Sicherheit und Datenschutz — [`docs/claude/sicherheit-und-datenschutz.md`](docs/claude/sicherheit-und-datenschutz.md)

- Ausgeteilte Zugänge verstummen mit ihrem Modul.
- Wer nicht ausgewiesen ist, hört nicht mit.
- Ein `folder_id` aus dem Rumpf ist eine fremde ID wie jede andere.
- Neue Paketnamen kommen nicht unbemerkt herein (Slopsquatting).
- Fehler melden geht von überall — und das Protokoll ist inhaltsfrei.
- Der Anhang einer Fehlermeldung darf Inhalte tragen — das Protokoll nicht.
- Eine Zeile ohne `owner_id` gehört niemandem.
- Wer viel auf einmal wegnimmt, braucht vier Riegel.
- Ein Rumpf, der Zeilen ENTFERNT, indem sie fehlen, braucht einen Deckel.
- Die schwerere Tat braucht die höhere Hürde.
- Ein Rückweg, der nur alles kann, ist keiner.
- Das Abmelden raeumt den BROWSER, nicht nur den Token — `apps/web/src/core/abmelden.js`.
- Was ohne Anmeldung erreichbar ist, verraet auch nicht, WER ein Konto hat.
- Ein ausgeteilter Link braucht eine Frist.
- Zugangsdaten stehen in keinem Protokoll.
- Ein Dateiname aus Nutzerdaten geht durch `uploads.anhang_kopf`.
- `connect-src` ist `'self'`, mehr nicht.
- Tabellen-Exporte entschärfen Formeln
- Fehlermeldungen verfallen nach 180 Tagen
- Ein Verschlüsselungsverfahren, und der Schlüssel lässt sich wechseln
- Besonders schützenswerte Daten
- Echte Client-Adresse hinter dem Tunnel: nur `NUVORA_REAL_IP_FROM`.
- Jede Route wird mit zwei Konten durchgespielt (`test_zwei_konten.py`).
- Registrierung ist gedeckelt, Beispielinhalt erst nach Bestätigung.
- Fremde Dateien wandelt nur der Dienst `wandler`.
- Die Container erreichen das Heimnetz nicht (`scripts/netz-sperre.sh`).

### Betrieb, Deploy, Release, Proxy — [`docs/claude/betrieb-und-release.md`](docs/claude/betrieb-und-release.md)

- Eine Release-Notiz zählt auf, was in DIESER Fassung neu ist — nichts sonst.
- Jeder Link aus dem Haus traegt `SITE_URL`, nicht die aufgerufene Adresse.
- Das Schema kommt vom vorgeschalteten Proxy, nicht von `$scheme`.
- Fremde Server ruft nur `apps/api/app/netz.py` an.
- Vor dem Deploy laufen zwei billige Proben, die den Start retten.
- Eine Seite gilt erst als geprüft, wenn ihr INHALT gerendert hat.
