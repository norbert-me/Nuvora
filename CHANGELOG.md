# Änderungen

Was in jeder Fassung dazugekommen ist — **eine Zeile je Änderung**, in der
Sprache der Oberfläche. Keine Begründungen: eine Fassung, die man in einer
halben Minute überfliegt, wird gelesen; drei Absätze je Punkt nicht, und bei
einer Zwischenfassung stehen zehn solcher Abschnitte untereinander.
Die technischen Begründungen stehen in [CLAUDE.md](CLAUDE.md), die
Entwicklungsgeschichte in `git log`.

Die Release-Notiz auf GitHub entsteht aus **genau einem** dieser Abschnitte —
dem der Fassung, um die es geht. Eine Zeit lang hängte die Notiz einer
Zwischenfassung (x.y.0) alle Abschnitte der vorigen Reihe an, damit sie nicht
dünner ausfällt als die der Zwischenschritte. Das war falsch: „Neu in 4.3.0"
muss aufzählen, was in 4.3.0 neu ist. Wer 4.1.x übersprungen hat, findet die
Notizen dieser Fassungen weiter unten — jede an ihrer Stelle, und keine zweimal.

## Noch nicht veröffentlicht

- **Sicherheit:** Rate-Limits gelten auch hinter Cloudflare Tunnel je Besucher (`NUVORA_REAL_IP_FROM`); Port-Bindung mit `NUVORA_BIND`.
- **Sicherheit:** QR-Bild einer Sitzung nur noch angemeldet; fremde Kurse in Notenbuch-Abschnitten, Quartalsstrichen und Import werden abgewiesen.
- **Sicherheit:** Datensätze ohne Besitzer sieht niemand mehr; der Start ordnet sie zu.
- **Sicherheit:** Beispielinhalt erst nach bestätigter E-Mail; unbestätigte Konten sind gedeckelt.
- **Behoben:** Excel-Export eines Quiz; beim Fortsetzen erscheint wieder dieselbe Fragenreihenfolge.
- **Gutachten:** Textbausteine zum Zusammenklicken, je Punkt in fünf Notenstufen; Hinweis, wenn das Gesamturteil nicht zu den Einzelpunkten passt.
- **Datenschutz:** Namen beim Code-Detektiv und in der Ausleihe sowie überschriebene Noten liegen jetzt verschlüsselt.
- **Sicherheit:** Office- und PDF-Dateien wandelt ein eigener Container ohne Zugangsdaten, Daten und Internet.
- **Sicherheit:** Der Umwandlungs-Container hat gar kein Netz mehr und räumt nach jeder Datei auf.
- **Sicherheit:** Auf dem Server erreichen die Container weder Router, Heimnetz noch den Server selbst.
- **Datenschutz:** Dateiablage, Termine, Sitzpläne, Tafeln und Notizen liegen jetzt verschlüsselt; Förderplan- und Nachteilsausgleich-Liste sind wieder nach Namen sortiert.
- **Beim Aktualisieren ohne `deploy.sh`:** vorher einmal `docker compose down` (ohne `-v`), weil das Netz neu angelegt wird.
- **Betrieb:** `NUVORA_REAL_IP_FROM=gateway` für Tunnel über `127.0.0.1`; Selbsttest mit `SELFTEST_URL=tunnel` durch SSH.

## 5.0.0 — 25.12.2026

- **KI-Rennen:** Felder stehen neben oder unter der Strecke statt darauf; der Start-Knopf verschwindet während der Erklärung.
- **ABB:** Seminar, Kernseminar- und Fachleitungen, wichtige Termine (UPP, Abgaben); die Abgabe-Spalten heißen „Gutachten digital / auf Papier“.
- **Jede Modulseite** beginnt mit derselben Überschrift; ein einzelner Reiter oben entfällt.
- **Neues Modul Gutachten:** Gutachten über Lehrkräfte in Ausbildung schreiben und drucken.
- **Neues Modul Ausbildungsbeauftragte:** Gutachten je Lehramtsanwärter:in und Mentor:in, mit Lückenprüfung.
- **E/G** lässt sich wieder direkt in der Kinderliste des Kurses umstellen.
- **Zurück** aus einem Kind führt in den geöffneten Kurs.
- **Klassenarbeitstermin** wird in einem Fenster hinter dem Plus angelegt.
- **CardVote:** Das Plus für Ordner und Sets steht über der Liste.
- **Notenbuch:** Unter dem Tabellenkopf scheint nichts mehr durch.
- **Widgets frei anordnen:** Stift auf der Startseite, dann ziehen oder mit den Pfeilen in eine von drei Spalten setzen.
- **Profil:** Reiter oben statt eines zweiten Seitenmenüs.
- **Design:** auch die übrigen Kästen und Tabellen sind weiße Karten.
- **Stille-Safari:** kein Tier läuft mehr rückwärts; das Gewicht sieht man am Tempo.
- **Hinzufügen steht oben:** Quizfragen, Aufgaben einer Klassenarbeit, Karteikarten, Stunden einer Reihe und Zeilen einer Klasse — ohne ans Ende zu scrollen.
- **Widgets:** neu „Schuljahr“, „Neue Aufgabe“, „Zufallskind“ und „Wecker“; die freien Tage zählen bis zum nächsten herunter. Keine Lücken mehr zwischen den Karten.

## 4.10.0 — 25.12.2026

- **Einstellungen:** Profil neu gegliedert — Bereiche links, Zeilen mit Beschriftung und Wert, Papierkorb, Sicherung, Export und Abmelden unter „Daten und Konto“.
- **Widgets:** neu „Meine Kurse“, „Nächste 7 Tage“, „Freie Tage“, „Tafeln“, „Kartenstapel“, „Läuft gerade“; sie stehen nebeneinander.
- **Startseite:** neben der Seitenleiste keine Modul-Kacheln mehr, nur Suche und Widgets.
- **Stille-Safari:** jedes Tier streift und flieht in seinem eigenen Tempo; kein ständiges Auf und Ab mehr.
- **KI-Rennen:** beim Neuron steht statt „tanh“ nun „immer zwischen −1 und 1“.
- **Navigation:** feste Seitenleiste mit allen Bereichen und aktiven Modulen, per Pfeil auf Symbole einklappbar; oben nur noch die Reiter. Am Handy dieselbe Liste im Menü.
- **Design:** getönter Seitengrund, weiße Karten mit Schatten, ein Akzentblau für Knöpfe und Auswahl.
- **Kurse:** wieder wie vorher — kein automatisches Aufklappen, kein Knopf auf der Karte.
- **Leere Seiten** (Themen, Karteikarten, Notenbuch) haben einen beschrifteten Knopf für den ersten Schritt.
- **Module:** aktive Module haben ein farbiges Symbol.
- **Rundgänge** starten nicht mehr über einem offenen Fenster.

## 4.9.0 — 24.12.2026

- **Erste Schritte:** neue Konten sehen auf der Startseite und im Tutorial, was als Nächstes dran ist — Kurs anlegen, Kinder eintragen, Module einschalten. Der Willkommens-Dialog entfällt.
- **Kurse:** ein neuer Kurs klappt gleich auf; jede Karte zeigt „Kinder eintragen“ bzw. die Zahl der Kinder.
- **Navigation:** „?“ führt zum Tutorial; Papierkorb und Sicherung liegen jetzt im Profil.
- **Tutorial:** gegliedert in Grundlagen, deine Module und Später.
- **Notenbuch:** E/G steht hinter dem Namen; am Handy rutscht die Zeile beim Eintragen nicht mehr oben hinaus.
- **KI-Rennen:** auf breiten Bildschirmen stehen die Felder neben der Strecke; das neuronale Netz flackert nicht mehr.
- **KI-Rennen, Experiment:** Werte beim Überfahren der Kurve; der Aufwand endet genau bei der gewählten Grenze; die Spalte „Erste Runde“ ist weg.
- **KI-Rennen:** die Anzeige „Belohnung“ ist wieder entfernt, ebenso der doppelte „Weiter“-Knopf.
- **Windows:** Auswahllisten auf dunklem Grund sind wieder lesbar.
- **Wartung:** Abhängigkeiten aktualisiert.

## 4.8.6 — 09.12.2026

- **Mails:** die Bestätigungsmail (und Passwort-Zurücksetzen, „Konto gibt es schon", neue Adresse) ist freundlicher gestaltet, mit Knopf; Kopfzeilen gegen Spam-Filter ergänzt.
- **Export:** Dateinamen enthalten keinen Punkt mehr außer dem vor der Endung („noten-7_5_…zip“ statt „noten-7.5_…zip“).
- **Tafel, Stille-Safari:** Tiere laufen bei Lärm wieder weg, auch wenn der Pegel um die Schwelle pendelt; ein rotes „!“ zeigt das Aufschrecken.
- **KI-Rennen:** Belohnung offen gelegt (Weg in Prozent einer Runde, am Auto und links oben); Strecke ragt nicht mehr unter den Fuß.
- **Mac-App:** Electron 45.

## 4.8.5 — 08.12.2026

- **Förderplan:** eigene Textbausteine und eigene Plan-Vorlagen anlegen.
- **Förderplan:** neuer Reiter „Maßnahmen je Kurs“ — wer bekommt was, druckbar.
- **Förderplan und Nachteilsausgleich:** fällige Überprüfungen als Startseiten-Widget und im Kalender (ohne Namen); Verweise auf der Personenseite.
- **Förderplan:** nach „Fortschreiben“ bleibt die alte Fassung nicht mehr „fällig“.
- **Erinnerung an Förderziele:** offene Ziele und Absprachen aufklappbar im Sitzplan und beim Entwerfen einer Klassenarbeit.
- **Sitzplan:** „Hausaufgaben vergessen“ und „Material vergessen“ mit einem Tipp; das Notenbuch zählt mit.
- **Hilfe, Tutorial, Datenschutzerklärung:** neuere Module ergänzt.

## 4.8.4 — 08.12.2026

- **Förderplan, Diagnose:** Standortcheck — 27 kurze Aufgaben aus den Standortbestimmungen von „Mathe sicher können“ (gekürzt, CC BY-NC-SA 4.0), am Bildschirm zu bearbeiten; je Teilkompetenz „sicher“ oder „noch nicht sicher“, mit einem Klick im Förderplan des Kindes.
- **Förderplan:** der Hinweis mit Link zu „Mathe sicher können“ im Plan entfällt.

## 4.8.3 — 08.12.2026

- **Klassenarbeit:** neben E und G ein drittes Blatt „Förder“ — eigene Aufgaben, Punkte und Notenschlüssel für Kinder mit Niveau F; Umbenennen, QR-Freigabe, Notenübernahme und Löschen gelten allen Blättern.
- **Kinder:** das Niveau kennt jetzt E, G und F (Förder); Karten und Quizze rechnen F wie G.
- **Förderplan, Diagnose:** Klassenraster (Kind × Teilkompetenz) und Hochhaus-Test; das Raster lässt sich aus Klassenarbeiten, Quizzen und Karten vorbelegen; Links zu alea.schule und „Mathe sicher können“.
- **Nachteilsausgleich:** PDF-Mitteilung an die Eltern; Formen lassen sich je Fach abweichend festlegen; die Geltung endet von selbst; Maßnahmen anderer Verfahren und von Hand bleiben beim Beenden stehen.
- **Kurse:** „Förder“ erscheint auch bei Lernen (LE).
- **Fehlerbehebungen:** Tagesdatum in Förderplan und NTA lokal statt UTC; das Raster findet auch einzeln hinzugefügte Kinder.
- **Aufgeräumt:** 405 ungenutzte Übersetzungsschlüssel, zwei ungenutzte Web-Pakete und einige tote Hilfsfunktionen entfernt.

## 4.8.2 — 08.12.2026

- **Nachteilsausgleich (neues Modul):** das Verfahren je Kind — Antrag, Beobachtungsauftrag mit Drei-Monats-Frist, Beobachtungen, Formen (zeitlich, technisch, räumlich, personell, Rechtschreibung nicht bewertet), Klassenkonferenz, Schulleitung, Eltern, Gültigkeit und Überprüfung; die Übersicht zeigt, was fällig ist; Inhalt verschlüsselt.
- **Nachteilsausgleich:** ein gewährter NTA markiert das Kind bei Anlass LRS als LRS und schreibt die Maßnahmen je Fach (Kurs) in die Kinderangaben; Beenden oder Löschen nimmt sie wieder weg.
- **Förderplan:** PDF-Export; Fach als Auswahlfeld; Formulierungshilfen zum Anklicken (auch überprüfbare Ziele und Zeiträume wie „mindestens 3-mal pro Stunde“, „bis zum nächsten Elterngespräch“).
- **Förderplan:** Einschätzung — Aussagen der Lehrkraft über das Kind in drei Stufen ergeben Stärken und abgestufte Förderziele; „Aus Vorlage“ entfällt.
- **Förderplan:** Mathematik gegliedert nach „Mathe sicher können“, mit NRW-Kernlehrplan (Kompetenzbereiche, Inhaltsfelder je Stufe) und Grundlagen bei Rechenschwäche; Informatik nach dem NRW-Kernlehrplan.
- **Förderplan:** der allgemeine Plan folgt der Entwicklungsplanung mit sechs Entwicklungsbereichen (höchstens zwei vorrangig); Noten stehen im Lernstand statt in den Förderbereichen; Beobachtungen mit Datum; neue Pläne nur für Kinder mit Förderbedarf, Kind suchbar.
- **Kurse:** die Kursliste markiert Kinder mit Förderschwerpunkt (Lernen, Sehen, Hören, Sprache, Sozial-Emotional, Motorik) als „Förder“.
- **KI-Rennen:** Play/Pause im Spielfeld, Netz bleibt bei Pause sichtbar, Info je Neuron beim Drüberfahren; gegen die KI startet nach einem Unfall beides neu; Tasten gehören Feldern und Dialogen; Experiment-Tabelle schlanker.

## 4.8.1 — 08.12.2026

- **Förderplan (neues Modul):** individuelle Förderpläne je Kind, allgemein oder fachbezogen, nach dem Muster der Hessischen Mustervorlagen — Vorlagen für Mathematik und Informatik, weitere Fächer frei; Ausgangslage aus Themenstand und Noten vorschlagen; Druck mit Unterschriftszeilen; Inhalt verschlüsselt.
- **Kurse:** die Kursliste markiert Kinder mit einem weiteren Förderschwerpunkt als „Förder“.
- **KI-Rennen:** Teilen-Link ohne Login (`/rennen-frei`, optional ohne Tutorial), Strahlen benannt, Netz-Legende, Oval als erste Strecke, Rundenzeit-Kurve fällt beim Lernen.
- **KI-Rennen:** Rechenaufwand in Rechnungen — ein größeres Netz kostet je Auto mehr; Einstellungen mit Bedeutung je Regler, einklappbar, weniger Anzeigen; Experiment vergleicht nach gleichen Rechnungen.
- **KI-Rennen:** Play/Pause im Spielfeld, Netz bleibt bei Pause sichtbar, beim Drüberfahren Eingang, Faktoren und Endwert je Neuron; Steuerung auch mit WASD, Tasten gehören Feldern und Dialogen.
- **KI-Rennen:** gegen die KI startet nach einem Unfall beides neu, Rundenzeit der KI wird angezeigt.
- **Tafel:** Stille-Safari mit eigenen gezeichneten Tieren, die umherstreifen; Start/Stopp als Symbol; Schwelle per Regler; Einstellungen nur im Zahnrad.
- **Orga:** Checkliste mit änderbarem Abgabedatum und Notiz je Kind.
- **Notenbuch:** der SuS-Modus verbirgt Quartalsnote, Statistik, LE und Zellfarben.
- **Fehler melden:** auch auf Schülerseiten, wenn die Administration es erlaubt.
- **Abhängigkeiten:** aktualisiert, darunter Sicherheitsmeldungen (tar, minimatch).

## 4.8.0 — 01.12.2026

- **Sicherheit:** Datenschlüssel lässt sich wechseln (`./deploy.sh --schluessel-wechseln`) — alles wird beim Start mit dem neuen Schlüssel neu verschlüsselt, der alte bleibt nur zum Lesen älterer Sicherungen.
- **Sicherheit:** Untis-Mobile-Zugang mit demselben Verfahren verschlüsselt wie alle Personendaten (AES-256-GCM); bestehende Verbindungen werden beim Start umgestellt.
- **README:** Verschlüsselung der Daten, Schlüssel und Quantensicherheit beschrieben.

## 4.7.7 — 01.12.2026

- **Klassenarbeit:** Rückmeldung für den QR-Zugang freigeben — die Kinder sehen Punkte, Note, was saß und was fehlt.
- **Klassenarbeit:** Verknüpfung ins Notenbuch nimmt immer beide Blätter (E und G) mit.
- **Klassenarbeit:** Notenform (Tendenz / Zahl / ganze Note) im ⋯-Menü wählbar, am Konto gemerkt.
- **Klassenarbeit:** Auswertungsreiter mit Themen, schwachen Gruppen und Fehlerarten auch bei E/G-Arbeiten; Kennzahlen entschlackt; „Genau hinschauen“ entfernt.
- **Klassenarbeit:** Vergleich stellt nur Blätter desselben Niveaus nebeneinander.
- **Noten:** Notenzahl folgt der Tendenz — 5+ = 4,7, 5 = 5,0, 5− = 5,3 (vorher 5+ als 5,1).
- **Notenbuch:** Ansicht hinter ⋯, Export/Zeugnis/Import hinter eigenem Symbol; LE-Kinder nicht mehr fälschlich als „Note fehlt“ markiert.
- **CardVote-Auswertung:** Exporte hinter eigenem Export-Symbol.
- **Kalender:** Aufgaben stehen über den ganztägigen Terminen; QR-Code des Abos lässt sich wieder schließen.
- **Dialoge:** Auswahlfragen schließen über das Kreuz oben rechts.
- **Sicherheit:** cross-spawn aktualisiert (nur Entwicklungswerkzeuge).

## 4.7.6 — 28.11.2026

- **Karteikarten:** archivierte, gelöschte und Vorjahres-Kurse geben keine Stapel mehr an die Kinder aus.
- **Karteikarten:** QR-Code unter „QR-Zugänge“ anklicken öffnet die Seite des Kindes.
- **Karteikarten:** Diagnose in der Entwicklerkonsole — `nuvoraDebug.karten("Name")` zeigt, warum ein Kind welchen Stapel sieht.
- **Schülerseite:** keine Noten mehr aus Vorjahres- oder archivierten Kursen; das laufende Halbjahr steht nicht doppelt neben der aktuellen Note.
- **Schülerseite:** ist PAP-Editor oder Waage aus, keine Fehlermeldungen mehr in der Konsole.

## 4.7.5 — 28.11.2026

- **Schülerseite:** unter den Noten ein Hinweis — vorläufiger, automatisch berechneter Zwischenstand, keine Zeugnisnote, ohne Anspruch auf Vollständigkeit; verbindlich ist allein die Note der Lehrkraft.

## 4.7.4 — 28.11.2026

- **CardVote:** Antworten in der Auswertung per Klick ändern, das gescannte Original lässt sich jederzeit zurückholen. Die übernommene Notenspalte folgt der Auswertung wie bei der Klassenarbeit.
- **Notenbuch:** Suche im Tabellenkopf, Statistik als Knopf in der Leiste, die Tabelle nutzt die ganze Höhe. Die Statistik folgt Nachkommastellen und Teilnoten aus der Ansicht. Zellen nehmen NB und X an.
- **Klassenarbeit:** Auswertung und Rückmeldebogen im eigenen Reiter (Punkte | Auswertung bzw. E | G | Auswertung); „Noten aller“ folgt Alle | E | G. Kinder ohne Punkte sind hervorgehoben. Umbenennen und Kopieren im ⋯-Menü, Notenschlüssel hinter dem Stift.
- **Sortierung** der Kinder gilt für Notenbuch und Klassenarbeit gemeinsam.
- **Boxplot** nutzt die ganze Breite; Note und % sehen gleich aus.
- **Genau hinschauen:** ohne Befund nur noch eine schmale Zeile.
- **Kurse:** Kurs-Info — Beschriftung „Wiederholungsbedarf“ überlappt nicht mehr.

## 4.7.3 — 27.11.2026

- **Namen:** Vorname, weitere Vornamen (mit +) und Nachname je ein eigenes Feld — auf der Personenseite und in der Kinderliste des Kurses. Angezeigt wird überall Vorname + Nachname; Zeugnis und Export behalten den vollen Namen. Namenslisten erkennen „Nachname, Vorname“ und aus Excel kopierte Spalten; die Klassen-Vorlage hat die Spalten Vorname / Weitere Vornamen / Nachname.
- **Notenbuch:** Spalte Q1 (bzw. Q3) mit der Quartalsnote; die Spalten bis zum Quartalsstrich lassen sich einklappen. Die Tabelle passt sich der Fensterhöhe an — die Seite scrollt nicht mehr, die Fußzeile bleibt sichtbar (PC und Handy).
- **Schülerseite:** die Kinder sehen je Kurs auch Q1 · 1. HJ · Q3 · 2. HJ.
- **Tafel:** PDF einfügen, darin scrollen und mit Stift, Marker und Radierer hineinzeichnen (PowerPoint vorher als PDF speichern). Die Safari-Einstellung „Tiere zählen“ bleibt beim Speichern erhalten.
- **Klassenarbeit:** sichtbarer NB-Schalter neben der Note jedes Kindes.

## 4.7.2 — 27.11.2026

- **Notenbuch:** Eingabe **X** = keine Note erhalten (zählt nicht, gilt nicht als fehlend); unter der Tabelle stehen die möglichen Eingaben. Das Plus für einen neuen Abschnitt sitzt im Tabellenkopf; der Klassenname steht dort nicht mehr. Beobachtungen nachträglich mit Datum anlegen und bearbeiten. Klick auf einen Namen zeigt kein E/G und keinen Förderbedarf mehr.
- **Notenbuch:** ein Link auf einen archivierten Kurs öffnet ihn auch dann, wenn die Klasse in einem aktiven Kurs liegt. „Details“ an einer CardVote-Spalte öffnet die Auswertung des Tests; übernommene CardVote-Noten tragen keinen Kommentar „Aus Test: …“ mehr.
- **Noten:** unter der 5er-Grenze wird die 6 gedrittelt (6+ / 6 / 6-).
- **Karteikarten:** Stapel, die nur an der Klasse hängen, gehen nur noch über einen aktiven Kurs desselben Fachs hinaus — ein Kurs mit abgeschalteten Karten (z. B. Mathe) gibt sie nicht mehr über einen anderen Kurs derselben Klasse (z. B. GA) weiter.
- **Klassenarbeit:** die Zeilen „Gewicht“ und „Ø Klasse“ unter der Tabelle entfallen (stehen in der Auswertung).
- **Themenauswahl:** zeigt Fach und Stufe und ist durchsuchbar (Einstiege, Kartenstapel, Notenspalte, Klassenarbeit).
- **Tafel:** Stille-Safari mit Einstellungen am Feld (wie leise, Einmessen, bei Lärm weglaufen/anhalten, wie oft, zählen, alle Tiere zeigen); das erste Tier kommt nach spätestens 30 Sekunden Ruhe.
- **Sitzplan:** Namen linksbündig, abgeschnitten wird höchstens der Nachname.
- **Fehler melden:** nach dem Absenden nur ein kurzes „Danke!“ statt eines zweiten Fensters.
- **Kalender:** die Knöpfe an fremden Terminen brechen nicht mehr mitten im Text um.

## 4.7.1 — 27.11.2026

- **Noten:** der Notenwert bleibt in seiner Note — oben im Band glatt (5,0), an der Grenze 5,4, unter der 5er-Grenze 6; die Tendenz (5+/5/5-) kommt aus den Dritteln des Bandes. 34 % bei „5 ab 18 %“ ist jetzt 5,2 statt 4,9.
- **Sitzplan:** mehrere Sitzpläne je Kurs (z. B. Klassenraum und Computerraum) — neu anlegen, kopieren, umbenennen, löschen; die Planwahl steht neben der Kurswahl.
- **Notenbuch:** ein archivierter Kurs öffnet sein eigenes Notenbuch (statt des ersten aktiven); die Vorjahresnote kommt auch aus älteren Notenbüchern, die noch an der Klasse hängen; im Vergleich stehen nur noch die Noten, ohne Abstände.
- **Hilfe:** Suchfeld über alle Bereiche; ein Klick auf einen Reiter verstellt die Navigation oben nicht mehr.

## 4.7.0 — 27.11.2026

- **Notenbuch:** am Namen eines Kindes steht der Vergleich — Vorjahresnote (aus dem Vorgängerkurs), je Quartal der Stand am Quartalsstrich, Halbjahre und Jahr, jeweils mit Abstand zur vorigen Note.
- **Noten:** eine Rechnung für Klassenarbeit, CardVote und Notenbuch — „Note 2 ab 73 %“ heißt: an der Grenze 2-, oben im Band 2+; unter der 5er-Grenze 6+ bis 6. **Bestehende CardVote-Noten können sich dadurch verbessern** (87 % war bisher 2,0, jetzt 1-).
- **Notenbuch:** der Verlauf der Gesamtnote zeigt nur noch Punkte, an denen das Kind eine Note hat; Notenbuch und Klassenarbeit nutzen am PC die volle Breite.
- **Klassenarbeit:** Kinder mit LE oder „nicht bewertet“ zählen als mitgeschrieben und stehen in den Listen und auf dem Rückmeldebogen (ohne Note).
- **Sitzplan:** Erweitern nach links/oben flackert nicht mehr, am Rand scrollt die Fläche mit; zum Entfernen auf „Noch nicht platziert“ ziehen; Markierungen deutlich sichtbar; „Namen ganz zeigen“ und „Nachnamen kürzen“ entfallen.
- **Checklisten:** das Datum des Abhakens steht unter dem Haken; Export als Text (vorhanden/fehlt) oder Excel.
- **Anwesenheit:** die Färbung der Status-Knöpfe läuft nicht mehr über die runde Ecke.
- **Sicherheit:** aktualisierte Python-Abhängigkeiten (FastAPI 0.165 u. a.), Pfadprüfung der lokalen App neu gebaut.

## 4.6.1 — 23.11.2026

- **Notenbuch:** Quartalsstriche stehen nicht mehr in der Tabelle, sondern im Verlauf der Gesamtnoten — per Datum setzen („Strich setzen“) und mit dem Kreuz wieder entfernen. Bestehende Striche werden einmalig in das Datum ihrer Spalte umgewandelt.
- **Hilfe:** neue FAQ — Noten den Kindern mitteilen, Notenbuch am Beamer, Daten aus einer Sicherung zurückholen, Quartal im Verlauf markieren, fremden Kalendertermin ändern, fehlende Stunde bei Untis, Datenschutz.

## 4.6.0 — 23.11.2026

- **Sicherheit:** Namen, Noten, Förder- und Maßnahmenangaben, Fotos, Notizen und die Konto-E-Mail liegen jetzt **verschlüsselt** in der Datenbank (AES-256-GCM). Der Schlüssel steht nur in der `.env` des Servers (Kopie: `.deploy.env`), nie in der Sicherung. **Beim ersten Deploy zeigt `deploy.sh` ihn einmal an — in den Passwortmanager legen.**
- **Sicherheit:** Pillow 13.0.0 und aktualisierte Abhängigkeiten (schließen die offenen GitHub-Warnungen); Pfadprüfung in der lokalen App gehärtet.
- **Wiederherstellung:** neu unter `/wiederherstellung` (Link im Papierkorb): je Modul mit einer Sicherung vergleichen und zurückholen — was fehlt, was anders ist, was neu ist. Nur eigene Daten, nichts wird gelöscht.
- **Sicherung:** das Zurückspielen läuft jetzt auch mit den echten Daten (Kurs-Vorgänger und verwaiste Bezüge brachten es zum Scheitern); Chiffretext bleibt in der Sicherung verschlüsselt.
- **Notenbuch:** deutlich flotter bei vielen Noten (Klick, Eintragen, Scrollen); Kinder sortierbar nach Nachname, Vorname oder Klasse; Quartalsstriche im Verlauf der Gesamtnoten; schlägt das Laden fehl, steht ein Hinweis mit „Erneut laden“ statt einer leeren Tabelle.
- **Startseite:** die Widgets halten beim Laden ihren Platz und springen nicht mehr.
- **Untis:** ausgefallene Stunden verschwinden aus dem Stundenplan (kein „Entfall“-Eintrag mehr); ersetzte Klasse, Fach oder Lehrkraft wird als Vertretung erkannt, auch wenn Untis die Stunde als normal führt.
- **Kurse:** Klick auf den Namen zeigt Kinder, nächste Arbeit, Notenschnitt und Wiederholungsbedarf.
- **CardVote:** Bilder als SVG lassen sich wieder einfügen (werden zu PNG), Upload-Fehler werden angezeigt; die Note einer Auswertung landet nicht mehr im Standard-Kurs der Klasse, wenn die Klasse in mehreren Kursen liegt.
- **Klassenarbeit:** der Vergleich nimmt nur Klassen derselben Stufe; ein Klick auf eine Klasse öffnet deren Arbeit.
- **Kalender:** ein fremder Termin lässt sich als eigener übernehmen und ändern — das Original wird dabei ausgeblendet.
- **Menüs und Seite:** Aufklappmenüs werden nicht mehr von abgerundeten Karten abgeschnitten; die Fußzeile steht auch bei kurzen Seiten unten.
- **Fehler melden:** Dateien per Drag & Drop oder als eingefügter Screenshot anhängen.

## 4.5.8 — 13.11.2026

- **Klassenarbeit:** die Auswahl der Arbeiten bleibt nach Datum sortiert, die älteste oben (in 4.5.7 sortierte sie danach noch einmal nach Namen).
- **Notenbuch:** NB steht nicht mehr als Kommentar da — der Kommentar-Dialog öffnet sich bei einer NB-Zelle leer.
- **Reihen:** in der Auswahl stehen alle Stunden des Kurses (auch ohne Inhalt), abhaken was in die Reihe soll; beim „In einen Kurs spielen“ lassen sich einzelne Stunden der Reihe abhaken.

## 4.5.7 — 13.11.2026

- **Klassenarbeit:** ein Klick auf die Note wechselt zwischen NB (nicht bewertet) und der Note; der UB-Knopf am Namen entfällt, überall heißt es jetzt NB. Die Auswahl der Arbeiten ist nach Datum sortiert, die älteste oben.
- **Notenbuch:** ein Kind, das in der Arbeit auf NB steht, zeigt dort NB statt einer fehlenden Note; Klassenarbeits-Noten tragen keinen Kommentar „Klassenarbeit“ mehr.
- **Verteilung:** Notenbuch, Klassenarbeit und CardVote zeigen dasselbe Feld — Balken oder Boxplot, Noten oder Teilnoten, % oder Note, immer gleich hoch; beim Boxplot steht die gute Seite links.
- **Reihen:** vorhandene Stunden eines Kurses lassen sich mit Häkchen auswählen und als neue Reihe speichern oder an eine bestehende Reihe anhängen; im Kalender steht „In einen Kurs spielen“ im ⋯-Menü. Die Liste ist nach Fach, Stufe und Reihe gegliedert.
- **Startseite:** „Schwache Lernende“ erscheint nur, wenn die Frühwarnung jemanden meldet.
- **Kurs:** der Knopf „Lernstand“ ist wieder entfernt.

## 4.5.6 — 13.11.2026

- **Notenbuch:** die Kommentar-Ecke oben rechts ist dunkel und auch auf gelb oder rot markierten Zellen zu sehen; die Zellen von LE-Kindern in Klassenarbeits-Spalten sind schraffiert markiert.
- **Boxplot:** klassisch gezeichnet — die Antennen reichen bis zum kleinsten und größten Wert, keine roten Ausreißer-Punkte mehr.
- **Kurs → Lernstand:** zeigt jedes Kind mit seinem Stand (Auffällige zuerst), nicht nur die gemeldeten.
- **CardVote-Auswertung:** „Werten“ steht jetzt als Häkchen-Zeile unten in der Ergebnistabelle (statt Knöpfe in „Fragen“); ausgenommene Fragen stehen rechts daneben und lassen sich wieder anhaken.
- **CardVote-Sitzung:** abwesende Kinder verschwinden auch dann aus der Liste der noch zu scannenden, wenn sie in einer anderen Klasse des Kurses stehen (die Anwesenheit wird für alle Klassen des Kurses geholt).

## 4.5.5 — 12.11.2026

- **Kurs:** unter „Im Kurs öffnen“ gibt es „Lernstand“ — die Frühwarn-Darstellung über Quizze **und** Klassenarbeiten. In der CardVote-Auswertung zählen wieder nur die Tests.
- **CardVote-Auswertung:** eine Frage lässt sich nachträglich „nicht werten“ (Ansicht „Alle Fragen“) — sie zählt dann in Note, Themen, Rückmeldung und Zugang der Kinder nicht mehr, z. B. wenn der Versuch abbrach und sie nie gestellt wurde. Zurücknehmen mit „Wieder werten“.
- **Klassenarbeit:** unter dem Punkte-Raster stehen die Zeilen „Gewicht“ (Anteil jeder Aufgabe an der Arbeit) und „Ø Klasse“ (Schnitt in Prozent je Aufgabe und Teilaufgabe); die Gewichtung nach Themen ist eingeklappt.
- **Notenbuch:** beim Öffnen sind immer alle Spalten ausgeklappt; die Notenverteilung lässt sich direkt am Diagramm auf Teilnoten umschalten (wie in der Klassenarbeit).
- **Startseite:** neues Widget „Schwache Lernende“ (aus; im Bearbeiten-Bereich einzuschalten) — die Kinder, die die Frühwarnung über mehrere Tests und Arbeiten hinweg meldet, mit Abstand zur Klasse und Sprung in die Ansicht des Kindes. Am Beamer bleibt es verborgen.
- **CardVote-Auswertung:** die Vorschläge verlinken auf die betroffenen Fragen (F3 öffnet Frage 3) und nennen Gewichtungsempfehlungen mit Sprung zur Gewichtung; kleine Balken in der Antwortverteilung (z. B. 1 von 23) tragen ihre Beschriftung daneben statt halb darin.
- **Klassenarbeit:** einzelne Kinder lassen sich als „UB“ (unbewertet) markieren — Punkte und Rückmeldung bleiben, das Kind zählt aber nicht in Notenverteilung und Schnitt und geht nicht ins Notenbuch.
- **Rückmeldebogen:** der Dateiname beim „Als PDF sichern“ ist „Rückmeldebogen_<Name der Arbeit>“ (Klassenarbeit und CardVote-Test).
- **LE:** ein Kind mit „Lernen“ an der Zeile, aber nur „LRS“ an der Person, bekam am Zugang trotzdem eine Note — jetzt gilt LE, sobald Person oder Zeile es sagt.
- **Zugang der Kinder:** der Hinweis „Dein Übungsstand wird unter deinem Namen gespeichert …“ steht nicht mehr da.
- **Seiten öffnen sich auch bei kurzer Unterbrechung des Internets:** der Service-Worker antwortet nach 3 Sekunden aus dem Zwischenspeicher (die genaue Seite, sonst die Hülle), statt zu warten, bis der Abruf scheitert; ohne Verbindung sofort. Gilt auch für die Lernpfad-Seite.
- **CardVote-Auswertung:** nur noch Prozent — Kacheln, Boxplot und die Ansicht je Kind ohne erreichte Punkte; auch am Zugang der Kinder steht nur Prozent. Im Rückmeldebogen entfällt „1 / 3“ unter „Daran müssen wir arbeiten“.
- **QR-Zettel drucken (Karteikarten):** keine leeren Blätter mehr — 12 Zettel je Seite mit festem Seitenrand (10 mm), die Seite passt auf jedem Gerät.
- **Handy:** Zahlenstrahl und KI-Rennen ragen nicht mehr aus dem Bild (Aufgabenart bzw. Betriebsart als Auswahl).
- **Zahlenstrahl: Plättchenmethode (Guthaben und Schulden).** Eine zweite Ansicht im Modul: 5 − 3 heißt fünf Guthaben, drei abziehen; „minus eine Schuld“ heißt Schulden wegnehmen — wo keine liegen, erst Nullpaare dazulegen. Als Aufgabe Schritt für Schritt oder frei zum Selberlegen.

## 4.5.4 — 11.11.2026

- **Zugang der Kinder (Ergebnisse), neu gestaltet:** Handy untereinander, am PC Note und Lernstand nebeneinander und die Tests darunter in voller Breite. Teilnoten als Tabelle (Name, Note, Gewicht in festen Spalten); der Lernstand gruppiert nach Oberthema („Rationale Zahlen“ einmal als Kopf) und nennt den Status nur noch, wo etwas zu tun ist; jeder Test zeigt ein Ergebnis groß und das Übrige klein darunter.
- **Zugang der Kinder:** die Teilnoten zeigen ihr Gewicht in Prozent („Klassenarbeiten 3 · 40 %“). Eine leere Seite hat keinen Scrollbalken mehr (die volle Fensterhöhe wurde durch den Seitenzoom um 6 % zu groß; gilt auch für die Code-Detektiv-Seiten der Kinder).
- **Zugang der Kinder:** unter der aktuellen Note stehen die Teilnoten als Bereiche („Mündlich 2−  Klassenarbeiten 3+“); der Pfeil erscheint erst ab einer halben Note Unterschied (vorher schon bei 0,3) und gar nicht bei „gleich“; die Aussage im Lernstand passt zu den Balken („Alle Themen sitzen“ nur, wenn es stimmt; die Zeile „Hier fehlt noch etwas Sicherheit“ ist weg); das Fach steht ohne Klasse („Mathematik“ statt „7.5 Mathematik“).
- **Notenbuch:** „UB“ in eine Zelle tippen setzt dieses Kind in dieser Spalte auf „nicht benotet“ (zählt nicht, gilt nicht als fehlend); LE-Kinder mit UB in der Klassenarbeit werden nicht mehr als „Note fehlt“ markiert; Tab/Enter überspringt Kinder, die an dem Tag gefehlt haben (und LE-Kinder in Klassenarbeits-Spalten).
- **Zugang der Kinder:** die aktuelle Note nennt nur das Fach („Mathematik“), nicht „7.5 Mathematik“.
- **Zugang der Kinder:** „Impressum & Datenschutz“ klebt am unteren Rand und ist ohne Scrollen sichtbar (auch bei Code-Detektiv); der Testname wird umgebrochen statt abgeschnitten und beginnt nicht mehr mit der Klasse.
- **Ergebnisse (Zugang der Kinder):** der Lernstand steht nur noch oben, nicht mehr zusätzlich unter jedem einzelnen Test.
- **CardVote-Sitzung am Beamer:** die Liste zeigt nur noch, auf wen noch gewartet wird — gescannte und abwesende Kinder verschwinden daraus (statt die Farbe zu wechseln). Beim Scannen poppt kurz der Name auf, bei einer Karte, die nochmal gescannt wurde, mit „nochmal gescannt“ bzw. „Antwort geändert“. Die Anwesenheit wird alle 45 Sekunden und beim Zurückkehren auf die Seite neu geholt.
- **CardVote-Note stimmt überall überein:** Auswertung, Zugang der Kinder, PDF und Excel rechnen jetzt mit demselben Notenschlüssel und derselben Bonusregel — ohne eigene Angabe an der Auswertung gilt das Profil (der Zugang der Kinder nahm bisher die eingebaute Vorgabe).
- **LE-Kinder:** am Zugang steht keine Note, sondern „Keine Note“; in der CardVote-Auswertung „LE“ statt Note, ohne Einfluss auf Notenverteilung.
- **CardVote starten:** „Nicht benotet“ lässt sich schon beim Start der Sitzung anhaken.
- **CardVote bei Netzausfall:** die gezeigte Reihenfolge der Fragen (und die gemischten Antworten) wird gemerkt — wer die Seite neu lädt und die Sitzung fortsetzt, sieht dieselbe Reihenfolge statt der des Sets. Scanner und Host verbinden sich nach einem Ausfall von selbst neu, der Scanner bekommt den Zustand des Hosts nachgereicht, der Host holt die verpassten Scans der aktuellen Frage.
- **Ergebnisse (Zugang der Kinder):** neuer Block „Dein Lernstand“ — je Thema Prozent über alle Tests, mit „Als Erstes nochmal ansehen“. Themen entstehen nur aus Fragen mit zugeordnetem Thema.
- **Themenstand je Kurs:** Karteikarten zählen nur noch im Kurs, dem der Stapel zugewiesen ist (7.5 LZ zeigte Karten aus 7.5 Mathe, weil beide dieselbe Klasse teilen).
- **Karteikarten, QR-Zettel drucken:** feste Seiten mit je 12 Zetteln — kein QR-Code wird mehr in der Mitte durchgeschnitten.
- **CardVote-Auswertung:** „Nicht benotet“ lässt sich auch an der einzelnen Auswertung setzen; die Kinder sehen an ihrem Zugang „Übung“.

## 4.5.3 — 10.11.2026

- **Neues Modul Zahlenstrahl (Beta):** Rechnen mit Pfeilen, auch mit negativen und Dezimalzahlen. Die Achse ist fest (−10 bis +10, mit Zehnteln −2 bis +2). Bei einer Aufgabe entstehen die Pfeile Schritt für Schritt; bei „minus“ zuerst der Pfeil der Zahl, im nächsten Schritt wird er umgedreht. Im freien Modus ohne Aufgabe lassen sich Start und Pfeile ziehen. Zeigt, warum „minus eine negative Zahl“ plus ist.
- **Profil:** unter „Hilfe und App“ lassen sich die letzten Änderungen jederzeit nachlesen.
- **Profil:** Optionen neu geordnet — Konto, Unterricht, Teile der Module, „Dieses Gerät“ (Sprache, Beamer, Datensparen, Melde-Knopf), „Hilfe und App“; mit Sprungleiste oben. Der Bonus für E-Aufgaben erscheint nur noch mit CardVote.
- **iPhone/iPad-App entfernt:** die Capacitor-Hülle, ihr Profil-Eintrag und der Release-Job sind weg; für iPhone und iPad bleibt der Weg über Safari („Zum Home-Bildschirm“).
- **Klassenarbeit:** Auswahl nach Datum sortiert, die gemeinsame Auswertung nennt die Zahl der E- und G-Kinder.

## 4.5.2 — 10.11.2026

- **Eingebaute App (Vorarbeit):** die API läuft jetzt auch auf SQLite und liefert die Oberfläche selbst aus (`NUVORA_LOKAL=1`) — Grundlage für Nuvora ohne Server auf Mac und Windows. Plan: `docs/eingebaute-app.md`.
- **Körper:** perspektivische Darstellung (die hintere Kante erscheint kürzer, statt nach hinten breiter zu wirken), richtige Zeichenreihenfolge, feinere Kugel.
- **CardVote:** Ordner und geöffnetes Quiz stehen in der Adresse — der Zurück-Knopf (Safari, Maus, Wischgeste) geht eine Ebene hoch.
- **Notenbuch:** die Notenform (2,5 / 2+) wird im Dialog des Kindes umgeschaltet statt in der Werkzeugleiste.
- **Klassenarbeit:** die Auswahl nennt das Datum der Arbeit (Termin aus dem Kalender, sonst Anlegedatum).
- **Einstiege:** Beim Löschen (oder Abwählen im Kalender-Eintrag) verschwindet auch die Phase „Einstieg“ aus dem Verlaufsplan.
- **Notenbuch:** fehlende Noten leuchten jetzt in der Zelle selbst (nicht nur am Namen); Spalten lassen sich als „Optional (freiwillig)“ markieren (Raketenaufgaben) und werden dann nie hervorgehoben.
- **Willkommen-Dialog:** wird am Konto gemerkt, nicht mehr in jedem Browser neu gezeigt.
- **CardVote: Quiz „Nicht benotet“.** Schalter am Quiz: Rückmeldung mit Prozent und Themen, aber ohne Note;
  die Schülerseite sagt „Übung“ und „Schau dir das nochmal an“. Keine Notenübernahme, keine Notenverteilung.
- **Klassenarbeit:** LE-Kinder bekommen keine Note mehr (der Kursliste fehlte die Angabe); im Notenbuch steht „UB“.
- **Rückmeldebogen:** Unterschrift der Lehrkraft mit Datum, darunter die Erziehungsberechtigten; „Tendenz“ ohne Kommazahl.
- **Notenbuch:** Tendenz ohne Zahl in Klammern; „Details“ einer verknüpften Spalte öffnet die Klassenarbeit.
- **Klassenarbeit-Auswertung:** Anzahl der E- und G-Kinder.
- **Kurse:** E/G rechtsbündig, kein doppeltes NTA-Kürzel neben dem Förder-Kürzel; ein Klick auf ein Kind öffnet genau diese Person.
- **Beamer-Modus:** Strg/Cmd + Umschalt + B als Schnellschalter (Apples Übertragung ist im Browser nicht erkennbar).
- **CardVote: E-Aufgaben als Ausgleich.** Neue Wertungsart „Als Ausgleich“ (Auswertung → Anforderungsaufgaben):
  richtige E-Aufgaben gleichen verpasste G-Punkte aus — 5 von 6 plus beide E richtig ergibt 6 von 6 (100 %),
  nie darüber. „Als Bonus“ bleibt die Vorgabe (hebt höchstens um eine Notenstufe).
- **CardVote: Weiter ohne Aufdecken.** Im Testmodus geht „Weiter“ / „Test beenden“ auch, ohne die Frage
  vorher aufzudecken (am Rechner und am Handy). Im Spielmodus bleibt das Aufdecken Pflicht, dort entstehen die Punkte.
- **Abonnierte Kalender:** „Exportieren“ jetzt je Kalender statt für alle, mit Name und Farbe;
  die Adresse steht nur noch beim Hinzufügen. Fehlende Namen holt Nuvora aus dem Kalender selbst.
- **CardVote-Auswertung:** die Dezimalnote in der Tabelle wird aus dem genauen Prozentwert
  gerechnet, nicht aus dem gerundeten (89 % → „1,8“, während die Verteilung 2,0 zählte).
- **Untis automatisch, ohne Passwort.** Im Untis-Dialog verbindest du den Untis-Mobile-Schlüssel
  (QR-Code aus WebUntis, gilt nur für Apps und ist dort widerrufbar). Nuvora holt dann
  Vertretungen, Entfälle und Zusatzstunden mit Fach, Klasse, Raum, Info-Text und dem
  ursprünglichen Lehrer beim Öffnen des Kalenders selbst (höchstens alle 30 Minuten).
  Der Schlüssel liegt verschlüsselt auf dem Server und lässt sich mit „Trennen“ löschen.
- **Untis: „Vertretungen holen“.** Im Untis-Dialog holt ein Knopf mit deiner Anmeldung
  die nächsten Wochen und zeigt Vertretung, Entfall und Zusatz im Kalender mit Fach,
  Klasse, Raum und Info-Text (das Passwort wird nicht gespeichert; der Stand gilt
  bis zum nächsten Abruf). Nötig, weil der Abo-Link bei manchen Schulen keine Titel liefert.
- **Untis-Import überschreibt keinen Kurs mehr:** eine Stunde, die schon einem
  Kurs oder einer Klasse gehört, bleibt unberührt, wenn der Import keine
  Zuordnung mitbringt (vorher wurden Kurs und Farbe durch reinen Text ersetzt).
- **Untis ohne Betreff:** liefert der Abo-Link nur Zeiten (Schule hat Fach, Klasse
  und Raum im Export abgeschaltet), zeigt der Kalender Termine, die zu einer
  Uhrzeit zusätzlich zu den Stunden des eigenen Plans stehen, als „Zusätzlicher
  Termin“ — etwa eine Fremdvertretung.
- **Rückmeldebogen:** Baustein „Zwischenstand Gesamtnote“ (Bereiche mit Gewicht
  und Note, darunter der Stand insgesamt).
- **Notenbuch:** schneller Schalter in der Leiste — berechnete Noten als Zahl
  oder als Tendenz mit Zahl in Klammern („2− (2,46)“).
- **QR-Code zu Links:** Waage, PAP und Kalender-Abo zeigen den Link auf
  Wunsch als QR-Code (Knopf „QR“).
- **LE-Kinder:** „NB“ (nicht bewertet) statt Note — in Notenbuch und
  Klassenarbeit.
- **Namen kürzen („Anna M.“)** als Anzeigeoption im Notenbuch und im Sitzplan
  (je Gerät, gespeichert bleibt der volle Name).
- **CardVote:** ein Test lässt sich nachträglich einem anderen Kurs derselben
  Klasse zuweisen (Auswertung, Auswahl „Kurs“).

## 4.5.1 — 09.11.2026

- **Neues Modul Reihen (Beta):** Unterrichtsreihen als Vorlage — Stunden mit
  Thema, Ablauf, Notizen, Verweisen auf Quiz/Karten/Lernleiter/Einstieg,
  Dateien (PDFs, Arbeitsblätter) und **Notizen fürs nächste Mal**. Mit dem
  Kalender: gehaltene Stunden als Reihe speichern oder eine Reihe in einen Kurs
  spielen (Ferien und Ausfälle übersprungen, Vorschau vorher).
- **Kalender:** mehrere Themen und mehrere Karteikarten-Stapel je Stunde;
  Ausblenden ist nur Ansicht und sperrt den Export an geteilte Kalender nicht;
  Untis-Entfall wird angezeigt (bei Vertretung ausgeblendet); kein
  „Unterrichtsfrei“ am Wochenende auf der Startseite.
- **CalDAV:** eine gültige Anmeldung wird nie mehr wegen einer Bremse
  abgelehnt — Apple fragt das Passwort nicht mehr neu ab.
- **Notenbuch:** fehlende Noten markieren den Namen (nicht bei Abwesenheit oder
  Kommentar); LE-Kinder haben keine Gesamtnote und zählen nicht in den
  Klassenwerten (auch in der Klassenarbeit); Suche filtert auch die
  Jahresansicht; neue Spalten sind nach dem Umsortieren gleich sichtbar;
  markierte Spaltenüberschrift deckend; Details-Dialog vor unscharfem
  Hintergrund.
- **Kurse:** Kürzel für die zwei Sonderfälle der Benotung in der Kinderliste;
  Karteikarten abgeschaltet gilt auch für Stapel, die nur an der Klasse hängen.
- **Waage:** die Zehner-Stange greift zehn; Doppelklick zerlegt sie in zehn
  Einer und bündelt zurück; beide Seiten durch eine Zahl teilen; Gleichung auf
  Wunsch unter der Waage.
- **Kartenliste (CardVote)** nennt den Kurs in der Zeile.
- **Schutz vor „Slopsquatting“:** neue Paketnamen brauchen eine Freigabe,
  Lock-Dateien müssen lückenlos sein, die CI prüft Alter und Existenz.

## 4.5.0 — 09.11.2026

- **Notenbuch: Trend-Pfeil** (↗ besser, ↘ schlechter, → gleich) je Teilnote
  und bei der Endnote, auch in der Übersicht eines Kindes (ab zwei Noten).
- **Notenbuch:** Kinder suchen; **SuS-Modus** blendet alle Noten aus;
  Nachkommastellen der Schnitte wählbar (1 oder 2); die Spalten-Auswertung
  steht vor unscharfem Hintergrund.
- **Beamer-Modus** (Profil): blendet Kalender und Noten aus — automatisch bei
  zweitem Bildschirm, sonst von Hand.
- **Kinder-Seite:** Noten mit Tendenz (3+, 4−), dazu die **aktuelle Note aus
  dem Notenbuch** je Kurs mit Trend-Pfeil; Quizze vor der letzten
  Klassenarbeit entfallen.
- **Rückmeldebogen:** Notenform wählbar (4+, 3,7 oder 4), Gesamtpunkte auf
  halbe Punkte gerundet.
- **CardVote:** Bonus der E-Aufgaben einstellbar (je Auswertung, Vorgabe im
  Profil); Fragenzahl je Sammlung in der Liste.
- **Karteikarten je Kurs** an/aus (Kurs bearbeiten); auch Stapel, die nur an
  der Klasse hängen, folgen dem Schalter. Kartenliste nennt den Kurs.
- **Kalender:** mehrere Themen je Stunde; Untis-Entfall wird angezeigt und bei
  einer Vertretung ausgeblendet.
- **Sitzplan:** alle Förderschwerpunkte eines Kindes markiert, beim Öffnen
  eingepasst, Namen auf Wunsch ganz statt gekürzt.
- Klick auf ein Kind im Kurs öffnet es unter **Personen**; Checklisten-Spalten
  per Klick umbenennen; Klassenarbeiten alphabetisch; Spalte aus der
  Klassenarbeit ohne überflüssige Notiz.

- **Neues Modul KI-Rennen (Beta).** Ein Autorennen von oben: mit den
  Pfeiltasten (am Tablet mit Tasten unter der Strecke) Runden drehen, die
  Zeit läuft mit, Bestzeit wird gemerkt. Daneben **lernt eine KI das Fahren
  durch Mutation**: eine Generation Autos mit kleinen neuronalen Netzen fährt
  gleichzeitig, sieht die Strecke über fünf Sensorstrahlen, und die besten
  werden kopiert und leicht verändert. Generation, Fortschritt und beste
  Rundenzeit je Generation laufen als Kurve mit; Mutationsstärke, Anzahl der
  Autos und Tempo (bis 10×) sind einstellbar. Danach: gegen die beste KI fahren.
  **Ziel ist die schnellste Runde**: ein Auto ist nach einer Runde fertig und
  wird nach ihrer Zeit gewertet. Einstellungen, Rundenzeit-Kurve (beste und
  Durchschnitt, Anteil mit Runde), maximale Fahrzeit und das **neuronale Netz
  der besten KI live** liegen auf der Karte; ein Startbild erklärt jeden Modus.
  Wer selbst fährt und den roten Rand berührt, beginnt neu am Start.
  **Vier Strecken** (Rundkurs, Oval, Schikane, Haarnadel).
  **Modus „Experiment“**: bis zu vier Einstellungen (Mutation, Autos, Fahrzeit)
  lernen gleich viele Generationen ohne Bild, jede ab null und auf Wunsch
  mehrmals; danach liegen ihre Rundenzeit-Kurven übereinander, und eine Tabelle
  nennt erste Runde, Bestzeit und Anteil mit Runde — zum Vergleichen statt
  Mitschreiben.
  **„KI lernt“ wird Schritt für Schritt erklärt** (sieben Bilder: fünf
  Strahlen, sechs Zahlen, zwei Ausgänge von −1 bis +1, ein Beispiel „Wand
  links → nach rechts“, Zufall am Anfang, Auswahl und Mutation, wo was auf
  der Karte steht); danach eine Kurzfassung mit „Erklärung von vorn“. Beim
  erneuten Öffnen lernt die gespeicherte KI weiter — vorher waren 28 von 30
  Autos Zufall, und es sah aus, als sei sie gelöscht.
  **Gewertet wird der Rundenschnitt**: jedes Auto fährt bis zur eingestellten
  Fahrzeit (nicht mehr nur eine Runde); wer am weitesten kommt, fährt im
  Schnitt am schnellsten. **Rechenaufwand wird sichtbar** (gefahrene Zeit aller
  Autos), und das Experiment vergleicht wahlweise nach **gleichem Aufwand** —
  „alle Regler nach rechts“ ist nicht mehr automatisch besser. **Das Netz ist
  einstellbar** (0–3 versteckte Schichten, 2–16 Neuronen). **Mutation heißt
  jetzt Stärke**: jedes Gewicht wackelt ein wenig — bei 1 % schaffen Kopien
  einer guten KI fast alle eine Runde (vorher kam selbst da nur die Hälfte an).
  **Gegen die KI**: die KI fährt endlos Runden, ohne Netz-Anzeige. **Weichere
  Lenkung** und bei hohem Tempo etwas weniger Einschlag. Pause und
  Streckenwechsel zeigen die Erklärung nicht erneut („?“ holt sie zurück).
  **Streckenwechsel heißt Neuanfang**: die KI vergisst beim Wechsel der
  Strecke alles und beginnt bei null (kein Übertrag mehr).
  **Schickeres Auto**: ein Formel-Rennwagen von oben (Flügel, Reifen, Cockpit,
  Helm) — auf der Strecke und in der Erklärung dieselbe Form.
- Kurse: **die Stufe ist zurück** (neben dem Fach, auch „7/8“). Mit Fach und
  Stufe zeigen die Themenauswahlen nur noch die Themen dieses Kurses —
  Klassenarbeitstermin, Kalendereintrag, Notenspalte und die Aufgaben der
  Klassenarbeit. Themen ohne Stufe gelten für alle; schon Gewähltes bleibt.
- Klassenarbeitstermin (Kalender): **Themen nur aus dem Fach des Kurses**
  (ein Informatikkurs sieht keine Bruchrechnung; „Themen aller Fächer zeigen“
  holt den Rest), **mit Nummer** und Klasse. **Stunde nach Stundenplan**: hat
  der Kurs an dem Tag Unterricht, stehen nur seine Stunden zur Wahl, und eine
  einzige ist gleich vorgewählt.
- Waage: **ein gezogenes Teil hängt dort am Zeiger, wo man es gegriffen hat**,
  und abgelegt wird nach der Lage des Teils — vorher sprang es mit seiner
  Mitte unter den Zeiger, und der Zeiger stand auf dem Mülleimer, das Teil
  daneben. Die Legende unter der Waage ist entfallen.
- Rückmeldebogen: **Anzahl der Wiederholungsaufgaben anteilig** — je Thema
  so viele, wie fehlen (0 % ergibt das Maximum, mindestens eine), das
  Maximum wählt man im Dialog (1–5, am Konto gemerkt). Ohne Aufgabennummer,
  „Das saß“ ohne Anteile, und kein „Keine Wiederholung nötig“ unter „Weiter so“.
- Waage: **Umformen per Drag and Drop** — ein Teil auf den Mülleimer ziehen
  (er erscheint beim Ziehen) löscht es, auf die andere Schale legt es hinüber,
  anderswo kehrt es zurück; die Waage zeigt schon beim Ziehen, was passiert.
  **Teilen ist dasselbe Wegnehmen**: von 3x = 12 zwei x und acht Einer weg
  ergibt „| : 3“ im Lösungsweg. Keine Eingabefelder, keine Knöpfe.
- Körper: **die Drehrichtung folgt dem Finger** — nach links ziehen dreht die
  Vorderseite nach links (vorher gespiegelt, auch bei den Pfeilen).
- Rückmeldebogen: Themen ohne Lernpfad-Aufgabe stehen als **hervorgehobener
  Kasten im Dialog** — je Thema eine Zeile mit Fach und Klasse vorn und dem
  Pfad Ober- › Unterthema —, statt den Druck mit einer Rückfrage aufzuhalten.
- Lernpfad: **Themenfilter zeigt Fach, Klasse und Nummer** („Mathematik ·
  Kl. 7 · 1 Rechnen mit Brüchen“), Unterthemen mit Nummer, sortiert nach
  Nummer. Gefiltert wird nach dem Thema selbst, nicht nach dem Namen —
  gleichnamige Themen verschiedener Klassen fielen vorher in einen Eintrag.
- Rückmeldebogen: **Wiederholungsaufgaben finden auch Schulbuch-Verweise**
  (Aufgaben ohne Text, mit „S.11 Nr.8“ — sie fielen vorher alle heraus, und
  der Druck meldete fälschlich „keine Aufgabe“); Themennamen werden ohne
  führende Nummer verglichen. Die **Auswahl der Bausteine merkt sich das
  Konto**, nicht nur der Browser.
- Körper: **Drehen geht leichter** — der Körper bleibt beim Drehen gleich groß
  (vorher passte sich die Größe jedem Drehschritt an). Darunter liegt ein
  **Bodenraster**, das mitdreht und auf dem die Grundfläche steht (ein
  Kästchen = eine Einheit). Dazu **Zoom** (Knöpfe, zwei Finger, Strg+Rad) und
  ein Knopf, der den Körper **langsam ohne Pause rundherum dreht**. Das
  **Prisma steht jetzt auf seinem Dreieck**. Die Auswahl zeigt **Bilder statt
  Namen**; Flächen heißen Grundfläche, Deckfläche, Seitenfläche, Mantelfläche
  statt „vorne/links“. **Radierer und „Gegenüber“ sind entfallen** (dieselbe
  Farbe noch einmal nimmt sie weg).
- **Neues Modul Waage (Beta): Äquivalenzumformungen an der Balkenwaage.**
  Eine Gleichung liegt als Päckchen x und Gewichte auf zwei Schalen — die
  Gleichung selbst steht nicht da, die Kinder lesen sie von der Waage ab.
  Umgeformt wird durch Antippen: nimmt man nur auf einer Seite etwas weg,
  kippt die Waage, bis auf der anderen Seite dasselbe passiert; nur das
  Teilen hat einen Knopf. Nach dem Lösen erscheint der Weg als Zeilen am „=“
  ausgerichtet, samt Probe. Frei üben ohne Konto
  (`/waage-frei`, vier Stufen oder eigene Gleichung) oder Aufgabenblätter mit
  mehreren Gleichungen, die die Kinder über ihren QR-Zugang lösen und
  abgeben — je Kind „3 / 5 gelöst“ und jeder Weg; ob gelöst, rechnet der
  Server nach.
- Tafel (Lautstärke, Stille-Safari): **die Mikrofon-Meldung nennt den
  Grund** — kein Gerät angeschlossen, Zugriff verweigert, von einem anderen
  Programm belegt oder kein https — statt alle drei in einem Satz.
- Klassenarbeit: **Rückmeldebogen mit Bausteinen** — vor dem Druck wählt man
  Vorlage (Wiederholung / Rückmeldung / Alles) oder einzeln: Punkte und Note,
  „Das saß“, Fehlerart-Hinweis, Wiederholungsaufgaben, Notizzeilen, Datum
  und Unterschrift. **Wiederholungsaufgaben** kommen aus dem Lernpfad: je
  Thema, das in einer (Teil-)Aufgabe unter der Hälfte blieb, eine andere
  Aufgabe aus der Aufgabenliste des Lernpfads — gesucht nach Thema, gleichnamigem
  Thema, Unter- und Oberthema, nie die Original-Aufgabe der Arbeit. Wie viele,
  richtet sich nach dem Thema: unter 25 % drei, unter 50 % zwei, sonst eine.
  Fehlt zu einem Thema jede Aufgabe, sagt es der Dialog vor dem Druck. Je
  Kind möglichst verschiedene; nur mit aktivem Lernpfad. Auch in der Auswertung, für beide Blätter.
  „Wiederholung erzeugen“ ist entfallen.
- Klassenarbeit, Auswertung: **Anteil jedes Themas an der Note** je
  E- und G-Arbeit (Punkte und Prozent, Darstellung als eigene Zeile);
  unter „Alle“ beide nebeneinander. Gegliedert nach Oberthema (mit Summe)
  und Unterthemen darunter; der Kasten steht schon ab einem Thema.
- Klassenarbeit, Auswertung: **E-Kurs/G-Kurs zeigen die Aufgaben dieser
  Arbeit** (weiter über alle, die sie schrieben), „Alle“ beide. Die
  **Trennschärfe steht in jeder Zeile** neben der Quote; aus weniger als
  acht Kindern ist sie blass und löst kein „Aufgabe prüfen“ mehr aus.
  Die **SuS-Ansicht blendet die Notenliste** aus.
- Kalender teilen: **„Auf diesem Mac einrichten“** — dasselbe
  Konfigurationsprofil wie fürs iPhone, mit dem Weg über die
  Systemeinstellungen.
- Klassenarbeit, **Auswertung einer E/G-Arbeit prüft die Arbeit**: jede
  Aufgabe wird über alle Kinder ausgewertet, die genau diese Fassung
  geschrieben haben — die E-Aufgabe also mit dem E-Kurs und den G-Kindern,
  die sie gewählt haben (und umgekehrt), nach Position nebeneinander
  (E · 1., G · 1., …). Themen-Trefferquote, schwache Gruppen und Fehlerarten
  stehen dort nicht mehr; sie bleiben im einzelnen Blatt.
- Klassenarbeit: **Trefferquote je Aufgabe aufgeräumt** — eine Zeile je
  Aufgabe mit kurzem Hinweis („Aufgabe prüfen“, „Wiederholen“); Kennzahlen,
  Begründung und Teilaufgaben per Klick. Unter „Alle“ steht die Liste nur
  noch je Blatt.
- Klassenarbeit: **Prozent-Boxplots laufen von 100 % links nach 0 % rechts** —
  wie bei den Noten steht das Bessere links.
- **Notenbuch-Statistik:** auch in **Teilnoten** (2+, 2, 2−) und wahlweise als
  **Boxplot** — in der Spalten- und in der Halbjahres-Statistik.
- **Neues Modul „Körper“** (Beta): Quader, Würfel, Prisma, Pyramide, Zylinder,
  Kegel und Kugel drehen, mit einem Regler zum Netz auffalten, Flächen
  einfärben, gegenüberliegende Flächen entdecken; Oberfläche und Volumen
  mit Formel laufen mit den Maßen mit.
- **Tafel: Stille-Safari** — solange die Klasse leise ist, kommen nach und nach
  Tiere in eine Savanne; bei Lärm laufen sie weg oder alles hält still.
  Schwelle, Tempo (alle 2/5/8 min) und Verhalten einstellbar.
- **Konto löschen** scheiterte, wenn das Konto CardVote-Sitzungen hatte
  (Datenbank-Fehler „sessions_class_id_fkey“).
- **Scrollbalken immer sichtbar** (Notenbuch und überall sonst) — in Chrome
  blendete der Mac sie wieder aus.
- **Ablage ohne Grenze:** je Konto gibt es keine Obergrenze mehr für Anhänge
  (vorher 200 MB); wer Nuvora öffentlich anbietet, setzt `MATERIAL_QUOTA_MB`.

## 4.4.6 — 03.10.2026

- Klassenarbeit: **Gewichtung der Themen** unter den Aufgaben — Punkte und
  Anteil je Thema, deutliche Abweichungen vom gleichen Anteil markiert.
- **Notenbuch:** beim Eintragen sind Zeile und Spalte der offenen Zelle
  hervorgehoben (wie bei den Punkten der Klassenarbeit).
- **Kalender:** ein abonnierter Termin über mehrere Tage wird beim Ausblenden
  an allen Tagen ausgeblendet (und beim Zurückholen an allen wieder gezeigt).
- **Einstiege** und **Tafel** sind keine Beta mehr.
- **Feiertage und Ferien auf dem richtigen Tag:** ein freier Tag, der auf
  Mitternacht lag, stand im Handy-Kalender, auf der Startseite und bei der
  Anwesenheit einen Tag zu früh (z. B. Tag der Deutschen Einheit am 2.10.).
- **Klassenarbeit:** beim Eintragen sind Zeile und Spalte des Feldes
  hervorgehoben; „abwesend" steht nicht mehr zusätzlich hinter der Punktzahl.
- Klassenarbeit: die Darstellung hat keinen E/G-Umschalter mehr und steht
  nicht mehr in der Trefferquote je Aufgabe; die Trennschärfe der übrigen
  Aufgaben rechnet ohne sie.
- **iPhone:** Notizzettel und Aufgaben lassen sich umsortieren (lange drücken,
  dann ziehen); die Notiz im Termin-Dialog wächst mit dem Text.
- **CardVote-Sitzung:** die Namen stehen über der Frage.
- Fehler melden: kein „Knopf ausblenden“ mehr im Dialog (weiter im Profil).
- **Kalender-Abo und CalDAV:** was im Kalender ausgeblendet ist (fremde
  Kalender, ganztägige Termine), geht nicht mehr ans Handy; die Auswahl hängt
  jetzt am Konto.
- **Startseite:** Termine aus abonnierten Kalendern stehen unter „Heute“ mit
  (wie im Kalender ausblendbar).
- **Fehler melden: mehrere Anhänge** (bis 5, z. B. „vorher" und „nachher").
- **Gesamtauswertung zeigt die Klassenarbeiten** als eigene Spalten (mit Modul
  Auswertung); Gesamt und % rechnen weiter nur über die Quizze.
- Klassenarbeit: nach dem Wechsel E → G → E stand wieder der alte Stand da
  (z. B. ein geändertes Thema), obwohl gespeichert war.
- Klassenarbeit: Umschalter **E | G | Auswertung** — oben eine Auswertung,
  umschaltbar Alle / E-Kurs / G-Kurs (im selben Aufbau wie im einzelnen Blatt),
  darunter die Noten aller Kinder mit ihrem Kurs.
- Klassenarbeit: **Aufgaben zuklappbar** — zu, sobald es welche gibt; die Zeile
  nennt Anzahl und Punkte.
- **Hochladen abbrechen:** × neben dem Fortschrittsbalken (Anhänge an
  Klassenarbeit, Themen, Stunden).
- **Anhänge bis 50 MB** (vorher 15; der Proxy wies schon alles über 10 MB ab);
  zu große Dateien meldet die Seite sofort.
- **Noten und Klassenarbeitspunkte speichern sich selbst** — kurz nach der
  Eingabe, ohne Knopf. Spalten, Aufgaben und Notenschlüssel behalten die
  Speichern-Leiste.

## 4.4.5 — 01.10.2026

- **Klassenarbeit: Wahlaufgaben E/G** — in einer E/G-Arbeit wählt man im
  Raster je Kind und Aufgabe, ob es die Aufgabe des anderen Blatts geschrieben
  hat. Basis ist die eigene Punktzahl, Punkte darüber zählen als Bonus
  (höchstens eine Notenstufe).
- Klassenarbeit: **„+ Darstellung"** unter den Aufgaben statt eines Hakens an
  jeder Aufgabe; der Knopf verschwindet, sobald es sie gibt.
- **Speichern-Leiste** verschwindet wieder, wenn man eine Änderung von Hand
  zurücknimmt.
- **Stundenplan:** ein neuer Stand (auch aus dem Untis-Import) ersetzt eine
  Fassung, die erst später im Halbjahr begann — vorher blieb sie ohne Kurs
  daneben stehen.
- **Vertretungen aus WebUntis im Kalender** — mit gespeichertem Abo-Link
  erscheinen Vertretungen und Zusatzstunden von selbst (orange, alle
  10 Minuten neu abgefragt); die Anleitung zum Abo-Link stimmt jetzt.
- **Notenbuch:** kein Punkt und kein Trendpfeil mehr hinter dem Namen; die
  Kommentar-Ecke sitzt oben rechts in der Zelle.
- **Verlaufsplan: Tabellen im Phasentext** — Knöpfe „Tabelle", „Zeile",
  „Spalte" unter dem Textfeld, Vorschau darunter; der Termin-Dialog ist
  breiter.
- Abhängigkeiten aktualisiert, gemeldete Sicherheitslücken in Bibliotheken behoben.

## 4.4.4 — 24.09.2026

- **Klassenarbeit und Notenbuch sind verknüpft:** „Mit Notenbuch verknüpfen"
  legt die Spalte einmal an, danach folgt sie jedem Speichern der Arbeit.
- Klassenarbeit: Punktsummen mit höchstens zwei Nachkommastellen (keine
  100,00999… mehr).
- **Notenbuch-Statistik** wahlweise in ganzen oder halben Noten (Zahnrad).
- **Themen:** Anlegen im Dialog mit allen Feldern; eigenes Feld Nummer;
  automatische Ordner nach Fach und Stufe, darin nach Nummer sortiert; Unterthemen per Ziehen ordnen; die
  Themen-Auswahl zeigt Stufe und Nummer.
- **Anwesenheit:** mit „mit abwesend beginnen" sprang ein gespeichertes „da"
  nicht mehr auf „fehlt" zurück.
- **Startseite:** laufende Stunden und Termine bleiben stehen, bis sie vorbei
  sind.
- Der Knopf „Fehler melden" lässt sich je Gerät ausblenden (z. B. am Beamer),
  wieder einschalten im Profil.
- **Karteikarten: Reiter „Fortschritt" heißt jetzt „Auswertung"** — dort steht
  neben dem Stand je Kind auch, welche Karte schwerfällt.
- **„Als Note übernehmen" bei den Karteikarten ist entfernt.** Aus einem
  Reifegrad lässt sich keine Note rechnen; die Klassenarbeit rechnet mit
  echten Punkten und bleibt mit dem Notenbuch verknüpft.
- **Der QR-Link eines Kindes meldet die Lehrkraft nicht mehr ab.** Auf den
  ausgeteilten Wegen heißt 401 „dieser Zugang gilt nicht mehr", nicht
  „Sitzung abgelaufen".
- **Karteikarten sagen, welche Karte schwerfällt.** Im Stapelkopf steht die
  Kartenzahl; die Auswertung steht im Reiter „Fortschritt" unter der
  Schülerliste: je Karte Trefferquote, Versuche, beteiligte Kinder und
  Reifegrad, schwerste zuerst. Karten mit zu wenigen Versuchen bekommen keine
  Quote, sondern „zu wenig Daten".
- **Zufällige Reihenfolge je Stapel** (Stapel-Einstellungen): die Karten dieses
  Stapels kommen bei jedem Lernen in anderer Folge.
- **Karten lernen:** kein leerer Bereich mehr über der Karte und keine
  Scrollleiste ohne Inhalt.
- **Karten lernen:** Am Ende steht je Reifegrad, wie viele Karten dort liegen
  und wann sie wieder drankommen.
- **Karten ausrollen:** „Zuweisen" aktualisiert die Anzeige wieder — der Stapel
  stand als „keinem Kurs zugewiesen" da, obwohl die Zuweisung gespeichert war;
  ein Fehler des Servers bleibt jetzt nicht mehr unsichtbar.
- **Konflikt-Dialog zeigt die Unterschiede:** eigene Änderung und anderer Stand
  nebeneinander, Abweichungen hervorgehoben, mit Zeitpunkt.
- **Bestehende Klassenarbeit in E und G teilen:** Knopf „E/G“ in der Leiste;
  die Aufgaben gehen in beide Blätter, die Punkte der G-Kinder ins G-Blatt.

## 4.4.3 — 17.09.2026

- **Klassenarbeit mit E und G ist eine Arbeit:** in der Auswahl steht sie
  einmal, der Umschalter E | G wechselt das Blatt (oder legt das fehlende an).
- **Vergangene Termine abonnierter Kalender bleiben mindestens 5 Jahre.**
  Im Dialog „Abonnieren" steht, was archiviert ist, und lässt sich löschen.
- **Tutorial und geführte Touren für alle Module**, die Hilfe kennt den
  PAP-Editor. Das Tutorial zeigt nur eingeschaltete Module.
- **Datenschutzerklärung überarbeitet:** Protokolle, Sicherungen,
  Fehlermeldungen (Löschung nach 180 Tagen) und Übermittlungen an
  WebUntis und Kalenderdienste sind beschrieben.
- **Passwort nötig** für Sicherungen und das Ernennen zur Administration.
- Nach einem Passwortwechsel müssen Kalender-Geräte neu eingerichtet werden;
  eine Anmeldung gilt höchstens 90 Tage.
- Sicherheit: Live-Abstimmung nicht mehr blockierbar, Konto-Sperre nur nach
  eigenen Fehlversuchen, Formeln in Exporten entschärft, fremde Bild- und
  Server-Adressen abgewiesen, weitere Wege zu fremden Daten geschlossen.
- Datenschutz: Förderangaben und Notizen liegen nicht mehr im
  Browser-Speicher des Lernpfads.
- Kalender: Stundenplan-Stunden stehen in Woche und Monat nach Uhrzeit;
  Pausen-Stunde und 0. Stunde richtig beschriftet.
- Oberfläche: größere Knöpfe, Suchfelder für Themen und Kurse, Notenbuch
  und Personen mit gemeinsamer Werkzeugleiste, Tafel mit Symbolen,
  Speichern-Knopf für Marktplatz-Name und Modulteile im Profil.
- Hilfe und Texte an die heutige Oberfläche angepasst; die
  Klassenarbeit-Tour startet wieder.
- Selbsttest: eigenes Wegwerf-Konto je Lauf, danach gelöscht; zwei
  Läufe können nicht mehr gleichzeitig starten.

## 4.4.2 — 17.09.2026

- **Stundenplan im Bearbeiten-Modus.** Der Stift schaltet Uhrzeiten,
  Stundenzahl, 0. Stunde, Pausen und Belegung frei; „Fertig" speichert.
- **Kurse auch in der Pause.** Im Bearbeiten-Modus hat jede Pausenzeile ein
  Plus; die Stunde erscheint mit der Pausenzeit in Kalender, Anwesenheit und
  auf dem Handy.
- **Korrektur-To-do nennt den Kurs** („Mathe · 7.5: 2. KA korrigieren") und
  verlinkt Termin und Auswertung.
- Klassenarbeiten: Speichern/Abbrechen als Symbole, Löschen nur im
  Bearbeiten, Umschalter Datum/Fach entfernt.
- Anwesenheit: die 0. Stunde zählt als Stunde, nicht mehr als ganzer Tag;
  Nachtragen im Verlauf ändert genau die eine Zeile.
- Sicherheit: Sicherungen nur für das Betreiberkonto; mehrere Wege zu
  fremden Daten geschlossen (Beobachtungen, Schülernamen, Kartenstapel);
  eine fremde Registrierung kann kein Konto mehr übernehmen; eine ungültige
  Stundennummer legt den Server nicht mehr lahm.
- Datenschutz: Schülerzugänge stehen nicht mehr im Referer des
  Protokolls, die Datenauskunft enthält die Abo-Adresse nicht mehr.

## 4.4.1 — 17.09.2026

- **Klassenarbeit mit E und G in einem Griff.** Das Plus öffnet ein kleines
  Fenster: eine Arbeit — oder gleich zwei, eine für E und eine für G. Die
  Liste zeigt nur die Kinder des jeweiligen Niveaus.
- **Person: ein Klick auf die Kursnote zeigt, woraus sie entsteht.** Je
  Halbjahr die Oberkategorien mit Gewicht und Bereichsnote, darunter der
  Notenverlauf aus Klassenarbeiten und Quizzen.
- **Klassenarbeit: statt des Themenstands ein Hinweis auf den Lernstand.**
  Die Auswahl einzelner Kinder war die falsche Stelle, um auf Lücken
  hinzuweisen; der Weg in die Klassenauswertung steht jetzt daneben.
- Kalender: die Stundenzahl wird jetzt wirklich ausgeblendet, wenn die
  Jetzt-Beschriftung darüberliegt — verglichen wurden die Linien statt der
  Beschriftungen, und die sitzen unterschiedlich hoch.

## 4.4.0 — 16.09.2026

- **Sicherheit: kein Quiz aus fremden Fragen mehr.** Beim Ändern eines Quiz
  wurden fremde Fragen-IDs ungeprüft übernommen — und die Antwort gab deren Text
  samt Lösung heraus. Dieselbe Prüfung gilt jetzt auch für Ordner unter fremden
  Ordnern, Notenkommentare und den Live-Ton einer Abstimmung.
- **Datenschutz: das Abmelden räumt den Browser wirklich leer.** Liegen blieben
  bisher der Offline-Vorrat (Noten, Anwesenheit, Klassenlisten **aller** Klassen),
  die Tafel, die Code-Detektiv-Runde und die Fehlerliste. Am geteilten Rechner
  war das der Weg zur nächsten Person. Offline getippte, noch nicht gesendete
  Änderungen bleiben — sie tragen jetzt ihr Konto und gehen nie unter einem
  anderen hinaus.
- **Sicherheit: die Anmeldung verrät nicht mehr, welche Adressen ein Konto
  haben** — weder über die Registrierung noch über die Antwortzeit. Dazu eine
  zweite Bremse je Konto gegen verteiltes Ausprobieren.
- **Bestätigungslinks laufen nach 14 Tagen ab.** Bisher galten sie ewig.
- Sicherheit: Schüler-Token und Kalender-Abo-Adressen stehen in keinem
  Zugriffsprotokoll mehr; der Kalender-Zugang von Geräten ist zusätzlich je
  Adresse gebremst.
- **Der Papierkorb zeigt wieder alles.** Gelöschte Aufgaben, PAP-Aufgaben und
  Personen waren zwar gelöscht, aber nirgends zu sehen — Personen verschwanden
  nach 30 Tagen endgültig, ohne dass jemand sie hätte zurückholen können.
- **Lernpfad: „Alle Daten importieren" löschte.** Ein älterer Export nahm jede
  seitdem angelegte Aufgabe mit. Jetzt wird angehängt, nie ersetzt.
- **Lernpfad: die Liste war beim Öffnen leer, bis der Server antwortete** — der
  Sofortstart aus dem Zwischenspeicher war seit dem Umbau wirkungslos.
- Lernpfad: die Suche findet endlich den Aufgabentext; „Alle auswählen" sagt,
  dass es die angezeigten meint; das Aufräumen doppelter Aufgaben läuft nicht
  mehr im Kreis und meldet „gelöscht" erst, wenn es beim Server angekommen ist;
  Teilaufgaben gehen beim Übertragen auf einen anderen Kurs nicht mehr verloren.
- **Material: dieselbe Datei liegt nur noch einmal auf dem Server.** Wird ein
  Foto ein zweites Mal hochgeladen, verweist der neue Eintrag auf das vorhandene
  — und kostet keinen Speicherplatz.
- **Material: Fotos werden beim Hochladen verkleinert** (JPEG, hohe Qualität;
  Foto-PNGs werden zu JPEG). Die Auflösung bleibt, die Ortsangaben aus der
  Kamera fallen weg.
- **Einstiege: Dateien hochladen geht nur noch im Bearbeiten-Dialog** — beim
  Ansehen stehen sie eingebunden da.
- **Karteikarten: G-Karten gehen jetzt auch an E-Schüler.** E ist die höhere
  Stufe und darf den Grundstoff mitüben; ein G-Kind bekommt weiterhin nie eine
  E-Karte.
- **Anwesenheit: die Vorauswahl lässt sich im Profil wählen** — anwesend oder
  abwesend. Wer mit „abwesend" beginnt, hakt die Anwesenden ab; der Übertrag aus
  der Vorstunde entfällt dann.
- **Kalender: ein Klick auf eine noch nicht geplante Stunde zeigt die Übersicht**
  statt sofort das Erstellen-Formular — angelegt wird erst beim Speichern.
- Kalender: ein hinterlegter Einstieg steht immer als erste Phase im
  Verlaufsplan; „Erweitert" startet eingeklappt; Cmd-/Strg-Klick auf eine
  Verlinkung öffnet einen neuen Tab und lässt den Dialog offen; die Jetzt-Linie
  nennt die genaue Uhrzeit, wandert in 5-Minuten-Schritten und verdeckt die
  Stundenzahl nicht mehr.
- **Noten: die Tabelle lässt sich mit den Pfeiltasten begehen** (hoch/runter
  zwischen Kindern, seitwärts zwischen Spalten).
- Noten: das Datum einer Spalte lässt sich per × wieder leeren; die
  Spaltenstatistik zeigt die schlechteste Note nicht mehr doppelt zum Graphen.
- **Konflikte zeigen beide Fassungen.** Trifft eine Offline-Änderung auf einen
  neueren Stand, stehen „deine Änderung" und „Serverstand" Feld für Feld
  nebeneinander — dann wird entschieden.
- Sitzplan: der Punkt für SEGEL/Anwesenheit liegt nicht mehr hinter dem
  Dreh-Griff.
- Code-Detektiv: der MakeCode-Import (.hex) funktioniert wieder — er scheiterte
  in der ausgelieferten Fassung lautlos.
- Alle Meldungen, die jeder zu sehen bekommt (Update-Hinweis, Offline-Balken,
  Fehlerseiten, Konfliktfragen), sind jetzt übersetzt.
- Sicherung: die Datei wird sortiert geschrieben — sonst konnte das
  Zurückspielen an einer Verschachtelung scheitern.

- **Material: Bilder zeigen einen Daumennagel.** „image.jpg" sagt nichts darüber,
  was drauf ist — und das ist beim Material die einzige Frage.
- **Gelöschte Aufgaben lassen sich aus einer Sicherung zurückholen** — einzeln
  und ohne den Rest der Installation zurückzusetzen
  (`apps/api/aufgaben_zurueckholen.py`). Sie stehen danach wieder in ihren
  Lernleitern.
- **Lernpfad: „ohne Zuordnung aufräumen" löschte auch verwendete Aufgaben.**
  Waren die Lernpfade noch nicht geladen, galt jede Aufgabe als unbenutzt. Jetzt
  wird vorher nachgesehen — und ohne Antwort wird nichts gelöscht.
- **Sicherheit: ein fremdes Konto zu löschen verlangt jetzt das eigene Passwort**
  — und geht nicht mehr im Sekundentakt. Bisher reichte ein Klick; die
  Selbstlöschung daneben verlangte seit jeher eins.
- **Sicherheit: die Klassenmaske leert keine Klasse mehr aus Versehen.** Kinder
  fallen dort durch Abwesenheit im gesendeten Stand — ein halb geladener Stand
  hätte die halbe Klasse samt Noten mitgenommen. Ab der Hälfte wird abgelehnt.
- Passwortabfragen im Dialog zeigen das Passwort nicht mehr im Klartext.
- Sicherheit: „Papierkorb leeren" hat eine Bremse.
- **Aufgaben liegen jetzt im Papierkorb.** Gelöschte Lernpfad-Aufgaben sind 30
  Tage wiederherstellbar, statt sofort weg zu sein — beim Aufräumen doppelter
  Importe gehen hunderte auf einmal.
- **Sicherheit: Löschen kennt keine Nachsicht mehr.** Datensätze aus der Zeit vor
  der Mandantentrennung (ohne Besitzer) galten als „gehören allen" — beim Ansehen
  bleibt das so, beim Löschen nicht. Der Besitzer wird beim Start nachgetragen, wo
  er sich herleiten lässt.
- Sicherheit: das Massenlöschen von Aufgaben hat eine Obergrenze (500 je Anfrage)
  und eine Bremse; das endgültige Löschen eines Themas fasst nur noch eigene
  Inhalte an.
- Lernpfad: das Aufräumen zeigt einen Fortschrittsbalken und meldet erst „fertig",
  wenn es auch beim Server angekommen ist.
- **Lernpfad: viele Aufgaben löschen geht jetzt in EINER Anfrage.** Beim
  Aufräumen einer doppelt importierten Sammlung lief der Browser vorher in die
  Bremse des Servers — die Löschungen kamen nicht an, und in der Konsole stand
  „Fetch API cannot load … due to access control checks".
- **Lernpfad: eine Gruppe gleicher Aufgaben lässt sich am Stück aufräumen** —
  bei acht Zeilen derselben Quelle sah das Einzelklicken aus, als passiere nichts.
- Tafel: der Warnton kommt jetzt nach einer halben Sekunde statt nach drei — ein
  einzelner Knall reicht weiterhin nicht.
- Selbsttest: hängt Chromiums Offline-Ablage im Profil, wendet der Desktop-Test
  den dokumentierten Handgriff selbst an („Offline-Speicher zurücksetzen") und
  prüft erneut — rot wird es erst, wenn das nichts hilft.
- **Lernpfad: „Doppelte aufräumen" fragt, bevor es löscht** — mit der Zahl. Und
  es erkennt Doppelte nur noch an einer echten Quellenangabe: „Schulbuch" ohne
  Seite und Nummer ist eine Herkunft, keine Aufgabe, und warf vorher alle solchen
  Aufgaben in eine Gruppe.
- Lernpfad: keine „404"-Flut mehr in der Konsole — zwei gleichzeitige Abgleiche
  schickten dieselben Löschungen zweimal.
- **Tafel: der Warnton der Lautstärke-Anzeige kommt jetzt wirklich.** Er lief in
  einem Tonkanal, den der Browser stumm hält, weil ihn kein Klick eröffnet hat.
  Dazu ein Knopf „Ton testen" — man will vor der lauten Stunde wissen, ob er da
  ist. Der Timer-Ton hatte dasselbe Problem in klein.

## 4.3.7

- **Tafel: eine Lautstärke-Anzeige mit Warnton.** Balken mit Schwelle, Warnton
  erst nach ein paar Sekunden über der Grenze und danach frühestens alle 20
  Sekunden wieder. Das Mikrofon läuft erst auf Knopfdruck; aufgenommen und
  gesendet wird nichts.
- Tafel: die Einstellungen der Felder (Timer-Minuten, Lautstärke-Schwelle)
  überleben jetzt das Speichern.

## 4.3.6

- **Lernpfad: Doppelte ohne Zuordnung lassen sich in einem Zug aufräumen** —
  behalten wird je Paar die vollständigere Fassung; der Knopf sagt vorher, wie
  viele es sind.
- **Lernpfad: „Nächste freie" setzt eine freie Nummer ein**, wenn zwei Aufgaben
  dieselbe tragen.
- Abhängigkeiten aktualisiert: React 19.3, Vite 8.3, numpy 2.5.3.

- **Lernpfad: Teilaufgaben je Kind.** An jeder Stufe steht ein Feld — „nur a, b"
  —, und genau das steht dann auf dem Blatt und im Lösungsblatt. Leer heißt wie
  bisher: die ganze Aufgabe.
- **Lernpfad: „Doppelte aufräumen" geht sie mit dir durch.** Eindeutige Kopien
  (in allem gleich, keine oder genau eine in Lernleitern) verschwinden von selbst;
  der Rest kommt paarweise nebeneinander, mit Vorschlag und markierten
  Unterschieden.
- Lernpfad: Doppelte werden an der Quelle erkannt (nicht mehr an Thema, Kategorie
  und Operator zusammen) — nach einem Import fand der alte Vergleich kaum etwas.
- **Lernpfad: die Aufgabenliste sortiert nach Klick auf den Spaltenkopf** — auch
  nach Kategorie, Quelle (Seite/Nummer) und „Verwendet".
- **Lernpfad: eine Aufgabe wird im Popup bearbeitet, und ihre Nummer lässt sich
  ändern.**
- **Personen und Kurs: der Speichern-Knopf steht am unteren Bildschirmrand**,
  sobald etwas offen ist — die Maske klappt in einer langen Namensliste auf, und
  der Knopf lag sonst irgendwo dazwischen.
- **Personen lassen sich löschen** — solange sie in keinem Kurs mehr stehen; die
  Absage nennt die Kurse.
- **Kurs: Förderschwerpunkte, Klassenleitung und Notiz werden nicht mehr dort
  bearbeitet.** Sie gehören der Person und stehen unter „Personen"; im Kurs
  bleiben E/G und der Nachteilsausgleich, dazu ein Weg zur Person.
- Kurs: Umbenennen an der Kinderliste ist weg — der Name gehört der Person.
- **Anwesenheit: ein abgelehnter Vorschlag kommt nicht wieder.** Wer „das Kind ist
  in meiner Stunde da" sagt und speichert, bekommt denselben Vorschlag beim
  nächsten Aufschlagen nicht erneut. Gezählt wird er nirgends.
- **Kalender: die Stunde führt jetzt auch ins Notenbuch** — neben Anwesenheit,
  Checkliste und Sitzplan.
- **Kalender: das Material des Themas steht an der Stunde** (nur zum Nachschlagen;
  gepflegt wird es unter „Themen").
- Kalender: „Ergebnis als Note übernehmen" ist am Termin weg — dort steht die
  Planung, übernommen wird in der Auswertung.
- Kalender: der Kursname steht nicht mehr doppelt im Eintrag.
- **Kalender: der Klick auf eine Aufgabe öffnet die Aufgaben, nicht die Notizen.**
- **CardVote: die Auswertung hat eine SuS-Ansicht** — Namen, Punkte und Noten je
  Kind aus, der Rest bleibt. Zum Besprechen vor der Klasse, wie in der
  Klassenarbeit.
- **CardVote: Quizze lassen sich im Ordner per Ziehen sortieren.**
- Frage bearbeiten: Speichern und Abbrechen kleben unten am Dialog, statt aus dem
  Bild zu scrollen.
- **CardVote-Auswertung: die E/G-Regel steht auf der Seite — und lässt sich
  umstellen.** Drei Möglichkeiten je Auswertung: E-Aufgaben als Bonus (wie
  bisher), E-Aufgaben zählen gar nicht, oder alle rechnen alles. Bestehende
  Auswertungen bleiben beim Bonus.
- Der Boxplot sagt jetzt, dass seine Achse Prozent (bzw. Punkte) zeigt und keine
  Noten.
- **CardVote-Auswertung: E und G werden auf der ganzen Seite getrennt.** Der
  Niveau-Umschalter steht jetzt oben und wirkt auf Kacheln, Notenverteilung,
  Boxplot, Fragen-Statistik, Vorschläge und Themenanalyse — nicht mehr nur auf die
  Namenstabelle. Stehen beide zusammen, sagt ein Hinweis, dass Streuung und
  Verteilung zwei Maßstäbe mischen.
- **CardVote: die Live-Session weiß, wer heute fehlt.** Abwesende zählen nicht
  mehr zu „x / y erfasst" und stehen durchgestrichen am Ende der Namensliste —
  ohne Modul Orga ändert sich nichts.
- **CardVote-Auswertung: ein Reiter „Fragen" zeigt den Test zum Nachlesen** —
  Wortlaut, richtige Antwort und wie viele sie hatten. Vorher kam man an eine
  Frage nur über die senkrechten Spaltenköpfe der Tabelle.
- **CardVote: schon EINE richtige Anforderungsfrage bringt Bonus** — anteilig
  statt erst ab zwei. Bei nur einer E-Frage im Quiz hebt sie höchstens um eine
  halbe Notenstufe (ein Zufallstreffer soll keine volle Stufe wert sein).
- **Live-Session: die Frage bekommt den Platz.** Kursname und Fehler-Knopf sind
  weg, „Aufdecken" und „Weiter" stehen oben in der Leiste neben der Frage-Zahl,
  Frage und Antworten füllen ihre Felder aus, „x / y erfasst" steht bei den Namen
  — und die Namen sind größer.
- **CardVote: die zwei Export-Knöpfe am Quiz sind ein Menü**, wie beim Import
  daneben: „Als JSON sichern" und „Als Excel sichern" stehen als Sätze da.

## 4.3.5

- Abhängigkeiten aktualisiert: pydantic 2.13.5, KaTeX 0.18.7, react-router-dom
  7.18.3, @vitejs/plugin-react 6.1.1.
- **Lernpfad: eine fertige Lernleiter lässt sich auf einen anderen Kurs
  übertragen.** Jedes Kind bekommt die Aufgaben der Gruppe, die seinem Niveau und
  seinen Förderschwerpunkten entspricht; gibt es die Gruppe dort nicht, greift das
  Niveau. Die Übertragung landet in der Vorschau — gespeichert wird auf Knopfdruck.
- Lernpfad: die Spalte „erledigt" auf dem Blatt ist weg — „Lösung geprüft" und
  „korrigiert" sagen dasselbe.
- **Lernpfad: die Suche findet Wörter, und eine Zahl sucht eine Zahl.** „16 4
  links" findet „Schulbuch [S.16 Nr.4 links]" — nicht mehr auch Nr.5 und Nr.7,
  weil irgendwo in der Nummer eine 4 stand. „26" findet weiterhin #000026.
- **Lernpfad: der Trenner „Zusatzaufgaben" bleibt stehen, auch wenn nichts
  dahintersteht** — dorthin gezogen wird eine Aufgabe zur Zusatzaufgabe. Auf dem
  gedruckten Blatt erscheint die Überschrift nur, wenn es wirklich welche gibt.
- Lernpfad: der Knopf heißt „Automatisch generieren".
- **Lernpfad: „Lernpfad nicht gefunden" beim Anklicken eines Pfads ist behoben.**
  Die angezeigte Liste konnte älter sein als die Daten; jetzt wird der Pfad über
  den Namen und notfalls nach frischem Laden wiedergefunden.
- Lernpfad: sehr große Listen wandern gar nicht erst in den Anzeige-Cache, statt
  den Browserspeicher zu füllen und wieder zu leeren.
- **Lernpfad: bei Gruppenbearbeitung steht je Gruppe nur noch EINE Leiter** — der
  Kopf nennt die Kinder, für die sie gilt.
- **Lernpfad: der G-Kurs hat jetzt drei Anteile** (Basis / G / E, E steht auf 0 %)
  — dieselbe Bedienung wie beim E-Kurs.
- Lernpfad: „Aufgaben pro Schüler" ist ein Zahlenfeld statt eines Schiebers.
- **Lernpfad: die Aufgabenliste zeigt, wie oft eine Aufgabe in Lernleitern steht**,
  und ein Filter zeigt nur die mutmaßlichen Doppelten.
- **Lernpfad: eine Aufgabe wird aus der Leiter entfernt statt abgewählt.** Rechts
  an der Stufe steht jetzt ein Mülleimer; die abgewählte, durchgestrichene Zeile
  gibt es nicht mehr.
- **Lernpfad: eine neue Aufgabe wird nicht mehr doppelt angelegt.** Speichern und
  Abgleich konnten dieselbe Aufgabe gleichzeitig anlegen — danach stand sie
  zweimal mit derselben Nummer in der Liste.
- **Lernpfad: „Basis 0 %" heißt jetzt wirklich null.** Ein auf 0 gestellter
  Regler wurde als „nicht gesetzt" gelesen und still durch die Vorgabe ersetzt —
  der E-Kurs bekam trotzdem Basisaufgaben.
- **Lernpfad: Aufgaben in der Vorschau lassen sich ziehen.** Eine nachträglich
  hinzugefügte Aufgabe blieb für immer Zusatzaufgabe; jetzt zieht man sie über
  den Trenner, und sie zählt zur Pflicht. Bei Gruppen gilt der Zug für alle
  Leitern der Gruppe.
- **Lernpfad: ein E-Kurs bekommt keine Basisaufgaben mehr, wenn Basis auf 0 %
  steht.** Beim Auffüllen wurden vorher alle Töpfe gemischt.
- Lernpfad: die Farbe steht nur noch an der Ziffer — getönter Hintergrund,
  Farbbalken am Rand, die Schiene links und die doppelte Legende sind weg.
- **Lernpfad: „Lernpfad nicht gefunden" bei vollem Browserspeicher.** Bei vielen
  Aufgaben sprengte der Anzeige-Cache das Speicherlimit; das Laden brach mitten
  im Vorgang ab. Jetzt räumt die App den Cache und arbeitet notfalls ohne ihn.
- Beim Abmelden wird auch der Lernpfad-Cache geleert — dort standen
  Schülernamen.
- **CardVote: ein Quiz lässt sich als Excel sichern** — in denselben Spalten wie
  die Vorlage, also auch wieder importierbar. Die JSON-Sicherung bleibt daneben:
  nur sie trägt Bilder und die Quiz-Einstellungen.
- Die JSON-Beispieldateien zeigen jetzt ebenfalls E/G.
- **CardVote: die Excel-Vorlage hat eine Spalte für E/G.** Ein „E" in der Zeile
  macht die Frage zur Anforderung und schaltet die Unterscheidung im Quiz an;
  leer bleibt G.
- Kalender-Eintrag: die Uhrzeit steht nur noch im Kopf, nicht zusätzlich als
  eigene Zeile; im Verlaufsplan steht sie wieder an jeder Phase.
- Desktop-App: „Server → Offline-Speicher zurücksetzen …" hilft, wenn die App
  offline nichts mehr anzeigt. Angemeldet bleibt man, wartende Änderungen
  bleiben erhalten.
- Desktop-App: hängt der Offline-Speicher, merkt die App das jetzt selbst und
  repariert ihn beim Start (höchstens einmal am Tag).

## 4.3.4 — 11.09.2026

- **Layout auf Handy und PC durchgemessen**: keine Seite scrollt mehr
  waagerecht (auch nicht bei 320 px), Tippziele sind groß genug, Schriften
  stehen wieder auf der Leiter, die Namensspalte im Notenbuch lässt den Noten
  Platz.
- **Startseite: „Heute" zeigt nur noch, was heute ist.** Ein Eintrag von
  gestern stand unter der Überschrift von heute.
- **Anwesenheit gehört dem Kurs, nicht dem Tag.** Wer in der ersten Stunde
  fehlte, war bisher in jedem Kurs des Tages abwesend. Jetzt wird er in der
  nächsten Stunde nur noch **vorgeschlagen** — bestätigt wird per Speichern.
  Gezählt wird weiter je Tag, nicht je Kurs.
- Selbsttest: ein mit Strg-C abgebrochener Lauf meldet „abgebrochen" statt roter Scheinbefunde.
- „Was ist neu?" zeigt fett hervorgehobene Stellen wieder fett statt mit Sternchen.
- **Der Speichern-Knopf klebt jetzt wirklich — auf jeder Seite und in jedem
  Dialog.** In einem Dialog lag er hinter der Verdunklung, und hinter der
  Navigationsleiste galt er als „sichtbar", obwohl man ihn nicht sah.
- **Kalender: eine verlegte Stunde bleibt verlegt.** Die Tagesansicht malte
  einen Eintrag immer auf die Uhrzeit des Stundenplans — gespeichert war die
  neue Zeit, zu sehen die alte, und es sah aus, als spränge die Änderung von
  selbst zurück.
- **Kalender: ein leerer Tag zeigt das Raster mit Uhrzeiten** statt „kein
  Eintrag". Damit lässt sich auch dort wieder blättern (auf dem Handy wischen),
  und ein Klick ins Raster legt den ersten Termin an.
- Aufgaben: die Uhrzeit lässt sich wieder entfernen — auf dem iPhone ging das
  gar nicht.

## 4.3.3 — 10.09.2026

- **Notenbuch: rot wird nur, wer in der Stunde DIESES Kurses gefehlt hat.**
  Bisher zählte der ganze Tag — wer morgens fehlte, war auch im
  Nachmittagskurs rot, in dem er saß.
- Startseite: Suche und Einrichten-Knopf stehen in einer Zeile — die leere
  Zeile darüber ist weg.
- Kalender-Eintrag: im Verlaufsplan ist die Phase markiert, in der man gerade
  steckt.
- **Anwesenheit öffnet in der Stunde, die gerade läuft.** Sie sprang auf die
  erste Stunde des Tages — dort steht nichts, und es sah aus, als würde nichts
  geladen. Aus dem Kalender heraus bleibt jetzt auch die verlinkte Klasse
  stehen, und eine Eingabe während des Ladens geht nicht mehr verloren.
- Desktop-App: der Hinweis „neue Fassung" stand dauerhaft oben, weil die Hülle
  im Quelltext noch die Fassung 0.1.0 trug.
- Notenbuch: eine Spalte ohne „Datum der Leistung" wird nicht mehr eingefärbt.
  Sie erbte das Anlagedatum — und war rot, wenn das Kind am Tag des Anlegens
  gefehlt hatte.
- **Fehlzeiten färben die Notentabelle — jetzt wirklich.** Der Aufruf nannte
  seinen Kurs nicht; liegt eine Klasse in zwei Kursen, passte kein Schlüssel und
  es blieb bei einer Tabelle ohne Rot.
- **Fehlzeiten färben die Notentabelle wieder.** Anwesenheit und Notenbuch
  meinten mit „dieselbe Person" verschiedene Zeilen, sobald ein Kurs aus
  mehreren Fach-Klassen besteht — dann passte kein Schlüssel und es wurde nichts
  markiert.
- Deploy: der Lauf sagt jetzt im Kopf, WELCHER Stand hochgeht (Commit, Uhrzeit,
  Warnung bei ungespeicherten oder ungepushten Änderungen). Und der Service
  Worker wird nicht mehr gecacht — sonst wirkt ein Deploy stundenlang „gleich".
- **Die App aktualisiert sich mit einem Klick.** „Jetzt aktualisieren" lädt die
  neue Fassung, legt sie über die alte und startet neu — kein Umweg mehr über
  GitHub, kein DMG zum Selberziehen.
- **Notenbuch, Klick auf einen Namen: der Dialog zeigt jetzt an, statt zu
  bearbeiten** — und zeigt die **Fehlzeiten** (fehlt, entschuldigt, verspätet).
  Leere Angaben bleiben weg, der Kursname steht nicht mehr doppelt.
- **Sitzplan: Ziehen auf den Mülleimer löscht wieder.** Die Speicherleiste lag
  genau darüber und verdeckte ihn; eine abgebrochene Geste löscht jetzt nicht
  mehr.
- Kalender-Eintrag: Material wird im Bearbeiten-Modus hochgeladen; die Ansicht
  zeigt die Dateien nur noch zum Nachschlagen.
- Kalender-Eintrag: „Zum Sitzplan" steht neben Anwesenheit und Checkliste.
- Kurs: das Feld „Jahrgang" ist weg — das Schuljahr sagt ihn.
- **Sitzplan: zoomen mit zwei Fingern** (und mit der Zangengeste am Trackpad).
- Textfelder zeigen die Ecke zum Größerziehen wieder — als kräftiger Keil in der
  Akzentfarbe statt der grauen Treppe, die in der runden Ecke verschwand.
- Person: der Knopf „Maßnahmen" an der Kurszeile ist weg.
- Notenbuch: die Auswahl „Teilkurs" ist weg — das gibt es nicht.
- Notenliste: der Schülerdialog schließt über das Kreuz oben rechts; der
  „Schließen"-Knopf unter der Maske ist weg.
- **Stundenplan: Pausen mit Uhrzeiten.** Zwischen den Stunden steht die Pause
  mit Anfang, Ende und Dauer — und lässt sich dort eintragen.
- Kurs: der Sprung „Dieser Kurs in …" führt jetzt auch zu den Checklisten.
- Fehlzeiten-Zähler, Verlauf, PDF und der Ferienabgleich rechnen mit demselben
  Schultag: der erste Ferientag zählte als Fehltag, im PDF stand ein Datum zu
  früh. Auch der Vorschlag „bei dem Thema gefehlt" trifft jetzt zu.
- **Fehlzeiten stehen im Notenbuch am richtigen Tag.** Sie landeten eine Spalte
  zu früh und blieben dort. Verspätungen färben die Tabelle nicht mehr — das
  Kind war da.
- Profil: der Abschnitt „Offline-Bereitschaft" ist wieder weg.
- **Notenliste: der Umschalter „Einzelne Noten" verschwindet nicht mehr.** Gab
  es für die Kurve zu wenige Noten, war mit dem Diagramm auch der Schalter weg —
  und damit der Weg zurück. Jetzt steht dort ein Satz statt einer Linie.
- **Bemerkungen aus dem Sitzplan stehen in der Notenliste.** Sie entstehen ohne
  Halbjahr und fielen deshalb aus der Halbjahres-Ansicht heraus: geschrieben,
  gespeichert, unsichtbar.
- **Kalender: die Einträge eines Tages stehen nach Uhrzeit**, nicht in der
  Reihenfolge, in der sie angelegt wurden.
- **Rückmeldebogen mit Unterschrift.** Unter jedem Blatt (Klassenarbeit und
  CardVote-Quiz) stehen Datum und eine Linie für die Erziehungsberechtigten.
- **„App laden" zeigt nur, was es wirklich gibt.** Plattformen ohne Datei
  standen als „In Vorbereitung" daneben.
- **Auf dem iPhone ist Nuvora eine App.** Startbilder für alle gängigen
  iPhone-Größen in hell und dunkel (statt einer weißen Fläche beim Start),
  Navigationsleiste und schwebende Leisten weichen Statusleiste und
  Wischstrich aus, und in Safari steht einmal der Weg dorthin: Teilen → „Zum
  Home-Bildschirm".
- **Wartende Änderungen bleiben sichtbar, auch neben einer Absage.** Stand
  eine abgelehnte Änderung im Weg, verschwand die Zahl der noch wartenden.

- **Terminierte Aufgaben stehen im abonnierten Kalender.** Ein To-do mit
  Fälligkeitsdatum erscheint als „Aufgabe: …" im ICS-Abo und im CalDAV-Kalender
  (mit Uhrzeit als halbstündiger Termin, sonst ganztägig). Erledigte fallen
  heraus; geändert und abgehakt wird im Notizbrett, im fremden Kalender sind sie
  schreibgeschützt.
- **CardVote erkennt die Karten im Gerät.** Der Scanner schickte bisher jedes
  Kamerabild an den Server — mehrere je Sekunde, eine Unterrichtsstunde lang;
  fiel das Schulnetz aus, fiel die Abstimmung aus. Erkannt wird jetzt im
  Browser (mitgeliefertes `opencv.js`, dieselbe Bibliothek wie auf dem Server).
  Der Server bleibt der Rückfall, wenn das auf einem Gerät nicht startet, und
  die Seite sagt es dann. Bestätigte Karten warten offline in der
  Warteschlange, der Scanner zeigt an, wie viele.
- Nuvora bittet beim Start um dauerhafte Ablage des Offline-Vorrats — ohne
  Dialog.
- Die iPhone-App entsteht in der Release-Pipeline; lokal baut sie
  `scripts/ios-bauen.sh` mit einem Befehl, ohne Xcode zu öffnen.

## 4.3.2 — 08.09.2026

**Offline und schlechtes Netz**

- Bei langsamer Verbindung zeigen Listen nach kurzer Wartezeit den zuletzt
  geladenen Stand, statt leer zu bleiben; die frische Antwort kommt nach.
- Die Desktop-App lädt zusätzlich die Daten je Kurs vor.
- Änderungen aus dem Offline-Betrieb überschreiben keinen neueren Stand mehr
  still: passt beides nicht zusammen, entscheidet Nuvora zugunsten der neueren
  Änderung — und fragt nur, wenn inzwischen wirklich woanders gearbeitet wurde.

**Kalender und Startseite**

- Startseite „Heute": Stunden und Termine stehen in einer Liste nach Uhrzeit —
  der Termin um 8 Uhr stand vorher hinter der sechsten Stunde. Eine Stunde
  heißt dort „Mathe · 7.5" wie im Kalender, nicht nur „7.5".
- Tagesansicht: eine Linie zeigt die aktuelle Uhrzeit (im Viertelstundentakt).
- Beim Öffnen einer Stundenplan-Stunde stehen deren Uhrzeiten in den Feldern
  statt „--:--".
- Der Weg zur Anwesenheit stand im Stunden-Dialog zweimal; er steht jetzt
  einmal unter „Öffnen" und springt auf den Tag des Termins.
- Verlaufsplan: das Feld „Dauer" ist breit genug für seine Beschriftung.
- WebUntis-Import: fehlende Kurse schlägt der Dialog zum Anlegen vor
  („Mathe 7.5"), Fach und Jahrgang kommen mit.

**Kurse und Personen**

- Kurs bearbeiten: ein Klick auf ein Kind öffnet seine Angaben — Niveau,
  Förderschwerpunkt und der Nachteilsausgleich für diesen Kurs an einer Stelle.
  Die beiden eigenen Listen darunter sind weg; die Kinderliste zeigt „NTA" und
  E/G als Merkzeichen. Umbenannt wird mit dem Stift.
- Das Schuljahr wird ausgewählt, „andere …" legt ein neues an.
- Kurs und Thema: das Feld „Jahrgang" ist weg — das Schuljahr sagt es bereits.
- Die E/G-Zeile im Schülerdialog erscheint nur in Kursen mit E/G-Einteilung.
- Person: ein vorhandenes Foto lässt sich neu zuschneiden, ohne es noch einmal
  auszuwählen. Die Klassenleitung steht wieder im Dialog, und der Platzhalter
  der Notiz schlägt keinen Nachteilsausgleich mehr vor — der gehört an den
  Kurs, damit er bei Klassenarbeiten erscheint.
- Fördermaßnahmen: der Knopf heißt wieder „+ Maßnahme" statt „+ + Maßnahme".

**Sitzplan, Tafel, Notenbuch**

- Sitzplan: wer heute fehlt, verspätet oder entschuldigt ist, steht am Platz.
  Ein Klick auf ein Kind schreibt eine Bemerkung ins Notenbuch. Gelöscht wird
  ein Platz, indem man ihn auf den Mülleimer zieht, der beim Ziehen erscheint.
- Tafel: mehrere Tafeln lassen sich unter einem Namen speichern und wieder
  öffnen — sie hängen am Konto, nicht am Browser. Im Vollbild steht der
  Schließen-Knopf wieder vollständig im Bild.
- Notenbuch: fehlende Kinder werden auch dann an der Spalte markiert, wenn der
  Kurs aus mehreren Fach-Klassen besteht.
- „Vergleichen" ist aus dem Spaltenmenü verschwunden: es war für Klassenarbeiten
  gedacht und stand trotzdem an jeder Spalte. Klassenarbeiten haben ihren
  Vergleich als eigene Seite; was eine einzelne Spalte hergibt, steht unter
  „Details".
- Ein Kommentar an einer Note lässt sich per Rechtsklick oder langem Druck auf
  die Zelle schreiben — nicht mehr nur über die kleine Ecke.
- Das Thema einer Spalte schlägt sich aus dem Kalendereintrag des Tages vor.
- Der Wechsel von Halbjahr, Klasse oder Kurs fragt nicht mehr erneut nach
  Änderungen, die man vorher aufgegeben hat.

**Bedienung und Apps**

- Der Speichern-Knopf bleibt am Bildschirm: scrollt er aus dem Bild, während
  etwas offen ist, erscheint er unten.
- Die Teile eines Moduls stehen nur noch im Profil — im Zahnrad der Modulseite
  standen dieselben Schalter ein zweites Mal. Die Checklisten in Orga lassen
  sich jetzt ebenfalls ausblenden, und die Schalter stehen in einer Spalte.
- Der Kurs verlinkt auf „Karteikarten" statt auf „Karten".
- Fehler melden: ein angehängtes Bild wird im Dialog gezeigt.
- Desktop-App: „Neuer Tab" (Cmd+T) öffnet einen zweiten Tab, Zurück und
  Vorwärts stehen im Menü (Cmd+[ / Cmd+]).
- In der App und in der installierten Web-App steht ein Zurück-Pfeil in der
  Navigationsleiste — dort gibt es keinen des Browsers.
- Neu: das Gerüst der iPhone-/iPad-App (`apps/ios`) — dieselbe Hülle wie am
  Mac, mit Einrichtungsseite für die Serveradresse.

## 4.3.1 — 07.09.2026

**Kalender und Tafel**

- Der Verlaufsplan eines Kalendereintrags zeigt zu jeder Phase die Uhrzeit und
  über der Liste die Summe gegen die Länge der Stunde.
- Neues Tafel-Feld: der Verlaufsplan der laufenden Stunde, die aktuelle Phase
  hervorgehoben, daneben die Restzeit.
- Die Startseiten-Kachel „Heute" zeigt nur noch, was noch kommt.

**Auswertung**

- CardVote: „bei dem Thema gefehlt" je Kind — dessen Fragen zählen nicht zur
  Basis, richtige Antworten geben Bonus (höchstens eine Notenstufe), Abzüge
  greifen dort nicht. Vorschlag aus der Anwesenheit, entschieden wird per Haken.
- Notenbuch: wer am Tag der Spalte gefehlt hat oder zu spät kam, ist in der
  Spalte farbig markiert.

**Lernpfad und Unterricht**

- Im automatischen Entwurf bekommen E- und G-Kinder dieselben Aufgaben; E-Kinder
  zusätzlich die E-Aufgaben.
- Die Zahl der vorangestellten Wiederholungsaufgaben ist einstellbar (0 = keine).
- Eine aus einer Klassenarbeit erzeugte Wiederholungsaufgabe verlinkt die Arbeit.
- Anwesenheit: eine ohne Stunde erfasste Verspätung gilt jetzt auch in den
  Folgestunden.
- Kalender: das Plus des Verlaufsplans steht unter der Liste; Fehlermeldungen
  nennen, welche Verknüpfung klemmt.
- PAP: „Hinzufügen" sagt, was fehlt, statt nichts zu tun.

**Schulnetz und Apps**

- Weniger Datenverkehr: alte Schriftfassungen werden nicht mehr vorgeladen
  (2,7 statt 3,7 MB), und auf langsamer Verbindung lädt Nuvora nur, was gerade
  gebraucht wird. Dazu ein Schalter „Datensparen" im Profil.
- Die Desktop-App sagt, wenn eine neuere Fassung bereitsteht — mit Ladeknopf,
  wegklickbar je Fassung.

**Personen und Kurse**

- Die Personenseite zeigt Angaben, Förderbedarf, Noten beider Halbjahre je Kurs,
  Fehlzeiten und Verspätungen sowie den QR-Zugang; Foto und Name sind dort
  änderbar, Kinder lassen sich anlegen und Kursen zuweisen, und die
  Nachteilsausgleiche eines Kurses sind dort einstellbar.
- Kurse haben kein Klassen-Feld mehr; Kinder werden über eine Personensuche
  hinzugefügt. Der Jahrgang darf jetzt „7/8" heißen.
- Die Liste der E/G-Zuordnungen erscheint nur noch, wenn E/G im Kurs an ist.
- Archivieren wirkt sofort und wartet nicht mehr auf „Speichern".
- Die Begrüßung auf der Startseite ist weg.

**Kalender und Orga**

- Eine Klassenarbeit kann die Stunde im Stundenplan ersetzen — der Unterricht
  entfällt an dem Tag.
- Aus dem Kalendereintrag führen zwei Wege in die Orga der Klasse (Anwesenheit,
  Checkliste).
- In der Checkliste löscht ein Klick auf den Spaltenkopf die Spalte; der
  Mülleimer je Spalte ist weg.
- Die Stundenwahl der Anwesenheit zeigt jede Stunde nur noch einmal.
- Die CalDAV-Angaben stehen mit der Beschriftung über dem Feld — „Serveradresse"
  passte daneben nicht mehr hin.

**Zeitleiste**

- Ohne eingetragenes Schuljahr sagt die Zeitleiste, warum die Halbjahrs-Wahl
  nichts ändert — mit dem Weg ins Profil.

**Startseite und Sitzplan**

- Ein Klick auf die Stunde öffnet ihren Kalendereintrag statt der Anwesenheit.
- Sitzplan: Ziehen auf dem iPhone reißt nicht mehr mitten in der Bewegung ab.

**Fehler melden**

- Die Kennung des Browsers geht nur noch mit, wenn „Technische Angaben
  mitschicken" angehakt ist.
- In der Übersicht der Administration ist zu sehen, welche Meldung einen Anhang
  hat; Bilder stehen direkt als Bild darin.

**Kleinigkeiten**

- Die Datei-Vorschau hat ein Schließkreuz.
- Der Erklärtext über den externen Kalendern ist weg.

## 4.3.0 — 08.09.2026

**Auswertung und Profil**

- Die CardVote-Auswertung geht nach Kurs statt nach Klasse — und wahlweise
  nach Person, mit Suchfeld.
- Alle abschaltbaren Teile der eingeschalteten Module stehen zusätzlich im
  Profil, an einer Stelle.

**Fehler melden**

- Meldungen werden gespeichert statt gemailt. Die Administration sieht im
  Profil alle Meldungen mit Absender, kann sie löschen, den Anhang öffnen und
  das Melden ganz abschalten.
- Keine Begrenzung mehr, wie oft gemeldet werden darf.
- Der Melde-Dialog ist kürzer: kein Einleitungssatz, größeres Textfeld,
  „Was wird mitgeschickt?" und „Datei anhängen" in einer Zeile, und nach dem
  Absenden steht nur noch „Danke!".
- Der Hinweis auf Rückmeldungen in der Fußzeile ist weg — er führte über das
  Kontaktformular an Protokoll und Umgebung vorbei.

**Kern: die Person**

- „Klassen" ist aus der Navigation verschwunden: Kinder werden im Kurs
  gepflegt, ein einzelnes Kind findest du unter „Personen". Die Seite bleibt
  erreichbar, solange es Bestandsklassen gibt.
- Ein Kind gibt es jetzt einmal — auch wenn es in mehreren Kursen sitzt.
  Name, Foto, Niveau, Förderangaben und Zugang hängen an der Person, nicht
  mehr an jeder einzelnen Liste. Bestehende Daten wandern beim Start mit,
  es geht nichts verloren.
- Neue Seite „Personen": jedes Kind einmal, mit seinen Kursen und dem
  Themenstand je Kurs nebeneinander.
- Die Kinder eines Kurses werden im Kurs gepflegt: anlegen, umbenennen,
  sortieren, Foto, Angaben, entfernen — ohne den Umweg über die
  Klassenmaske. Eine Namensliste füllt den Kurs in einem Zug.
- Foto und Name gehören jetzt dem Kind, nicht mehr jeder einzelnen Liste.
- Ein Kurs lässt sich „aus einem anderen entwickeln" — seine Kinder kommen
  mit, Noten und Karten bleiben beim alten Kurs.

**Kalender**

- Die Zeitleiste zeigt das Datum rechts (links staute sich auf dem Handy
  alles Übrige), schreibt „1. Stunde" aus, und ein Klick darauf führt in den
  Tag, wo die Stunde geplant wird.
- Lange Auswahllisten (Thema, Einstieg, Quiz, Kartenstapel, Lernleiter) haben
  ein Suchfeld — tippen statt scrollen. Kurze Listen bleiben, wie sie waren.
- Wischen nach links oder rechts blättert Tag, Woche und Monat.
- Trägt ein Eintrag einen anderen Kurs als die Stundenplan-Vorlage, zeigt der
  Tag jetzt den des Eintrags — vorher stand im Kalender „7.5 LZ" und im
  geöffneten Eintrag „7.5 GA".
- Kurze Stunden (etwa eine 0. Stunde über zehn Minuten) legen sich nicht mehr
  über die nächste: nebeneinander gestellt wird, was sich als Kasten
  überlappt, nicht nur, was sich zeitlich überschneidet.
- Wird der Kurs einer Stundenplan-Stunde gewechselt, heißt sie danach auch so.
  Die Auswahl sprang bisher auf den alten Kurs zurück.
- Der Dialog heißt „Neuer Eintrag", solange es noch keinen gibt — vorher stand
  „Eintrag bearbeiten" über leeren Feldern, und der fehlende Papierkorb wirkte
  wie ein Fehler.
- Beim Anlegen aus einer Stunde steht der Kurs im Kopf, wie in der Ansicht.

**Klassen**

- Die Klassenmaske hat nur noch einen Ausgang: die Überschrift. Der zweite
  „Abbrechen"-Knopf neben „Speichern" ist weg.
- Der Satz zur CardVote-Grenze steht nicht mehr unter jeder Klasse, sondern
  nur noch, wenn sie erreicht ist.
- Der Hinweis „Reihenfolge = Kartennummer" erscheint erst, wenn wirklich
  umsortiert wurde.
- QR-Zugang und CardVote-Abstimmkarte werden klar auseinandergehalten: der
  Menüpunkt heißt „QR-Zugänge drucken (je Kind einer)" und sagt auf
  Nachfrage, wofür er ist und was er nicht ist.

## 4.2.0 — 06.09.2026

**Karteikarten**

- Ein Stapel lässt sich im Ausrollen-Menü direkt einem oder mehreren Kursen
  zuweisen — die Planung im Kalender bleibt, ist aber nicht mehr der einzige
  Weg. Ein Stapel für die AG hängt an keiner einzelnen Stunde.

**Module**

- Jedes Modul mit unabhängigen Teilen lässt sie einzeln ein- und ausblenden:
  Notenbuch und Klassenarbeiten, Sitzplan/Anwesenheit/Ausleihe, Notizzettel
  und Aufgaben, Stundenplan/Zeitleiste/freie Zeiträume, Karten-Fortschritt.
  Ausgeblendetes verschwindet aus Navigation, Suche und Startseiten-Kachel.
- Orgas eigener Reiter „Optionen" ist weg — er machte, was jetzt das Zahnrad
  jedes Moduls macht, und stand als vermeintlicher Inhalt in der Suche.
- Der Vergleich der Klassenarbeiten steht immer in der Navigation, nicht mehr
  nur neben den Arbeiten.
- Schülerfotos lassen sich beim Zuschneiden herauszoomen; der Rand wird
  schwarz, statt das Gesicht abzuschneiden.
- Die abschaltbaren Teile eines Moduls (z. B. SEGEL-Stufen) stellst du jetzt
  im Modul selbst ein — im Zahnrad neben den übrigen Ansichts-Schaltern,
  nicht mehr in der Modulauswahl.

**Neues Modul: PAP-Editor**

- Doppelklick auf ein Symbol öffnet die Beschriftung als Popup.
- Verbindungen lassen sich anklicken, beschriften und löschen; der
  Verbinden-Modus sagt unter dem Blatt, was er gerade will.
- Ein neues Symbol hängt sich unter das gewählte und wird gleich verbunden.
- Neuer Link zum freien Editor ohne Anmeldung (/pap-frei) zum Austeilen —
  daneben steht, wie der überwachte Weg über den QR-Zugang läuft.
- Die Palette zeigt die Symbole in ihrer Form, nicht als Textknöpfe.
- Symbole wachsen mit ihrer Beschriftung, statt sie abzuschneiden.
- Verbinden ist ein Modus: einschalten, Start und Ziel anklicken.
- Ein Raster lässt sich ein- und ausschalten; Kommentare gibt es dazu.
- Die Reiter stehen in der Navigation; „Neues Blatt" heißt jetzt
  „Alles löschen" und fragt nach.
- Programmablaufpläne zeichnen (Start/Ende, Anweisung, Verzweigung, Ein- und
  Ausgabe, Unterprogramm), verbinden, verschieben, drucken.
- Zwei Wege: frei zeichnen ohne Konto und ohne Zuordnung — oder als Aufgabe,
  die die Kinder über ihren QR-Zugang öffnen und abgeben.
- Die Abgabenliste zeigt auch, wer noch nichts gezeichnet hat.

**Notizbrett**

- Eine Aufgabe am unteren Rand rutscht beim Bearbeiten oder Aufklappen der
  Notiz ins Bild — vorher tippte man in ein Feld, das man nicht sah.

**Konto und Zugänge**

- Nach einem Update zeigt Nuvora beim nächsten Anmelden, was neu ist.
- Im Profil steht „App laden": die Desktop-App für macOS lässt sich direkt
  herunterladen. Windows, Linux, Android und iPhone stehen schon in der Liste
  und sagen, dass sie in Vorbereitung sind.

**Kalender**

- Externe Kalender und der WebUntis-Abo-Link lassen sich wieder abrufen, wenn
  der Anbieter weiterleitet (Apple, Google und WebUntis tun das häufig).
- WebUntis-Zeiten in UTC werden umgerechnet — sonst landeten die Stunden auf
  der falschen Stundennummer oder der Import blieb leer.
- Neuer Knopf „Wo finde ich die Adresse meines Kalenders?" — der Weg dorthin
  für Apple, Google, WebUntis und Outlook, Schritt für Schritt.
- Das Tutorial erklärt den Kalender in beide Richtungen: fremde Kalender
  einblenden, Stundenplan aus WebUntis holen, Nuvora ins Handy bringen.

## 4.1.8 — 05.09.2026

**Startseite und Kalender**

- Die Einrichtung der Startseite und die Start-Ansicht des Kalenders hängen am
  Konto statt am Browser — am zweiten Gerät stand sonst wieder der alte Stand.

**Konto und Zugänge**

- Links, die aus dem Haus gehen (Bestätigungsmail, QR-Zettel, Kalender-Abo,
  CalDAV-Profil, Code-Detektiv-Beitritt), tragen jetzt immer die öffentliche
  Adresse der Installation — nicht mehr die, über die man gerade zugreift.
- Die Anmeldemaske heißt „Nuvora", nicht mehr „CardVote".

**Kalender**

- Der Stundenplan kennt eine 0. Stunde — eine Zeile vor der ersten, mit
  eigener Uhrzeit. Die Nummern der übrigen Stunden bleiben, wie sie waren.
- Der Raum lässt sich für eine einzelne Stundenplan-Stunde setzen oder mit
  einem Häkchen für alle Stunden des Kurses.
- Der Eintrag-Dialog nennt im Kopf die Uhrzeit der Stunde — „2. Stunde" allein
  sagt nicht, wann sie ist. Der Hinweis unter den Zeitfeldern ist dafür weg.
- Neuer Reiter „Zeitleiste": der Kurs von oben nach unten — Unterrichtsstunden,
  Themen, Freischaltungen (Quiz, Karten, Lernleiter, Rätsel) und
  Klassenarbeiten auf einer Achse.
- Der Stoffverteilungsplan ist entfernt; was unterrichtet wird, steht am
  Kalendereintrag und erscheint auf der Zeitleiste.

**Sitzplan**

- Der Plan lässt sich in jede Richtung erweitern; die Fläche wächst mit dem,
  was darauf steht. Vorher hingen die Tische am Rand „wie an einer Wand".
  Nach links und oben sieht man den Tisch jetzt schon beim Ziehen an seinem
  Platz, statt erst beim Loslassen.
- Das Foto füllt die Höhe des Platzes; der Name steht darunter über die ganze
  Breite. Alle Plätze sind gleich groß, egal ob mit Foto oder ohne.
- Der Dreh-Griff sitzt wieder in der Ecke oben rechts.
- „Einpassen" rechnet mit einem festen Rand statt mit 30 % Zuschlag — der Plan
  stand sonst winzig in der Mitte.
- Ein Tisch ließ sich am Foto nicht ziehen — der Browser nahm stattdessen das
  Bild mit.

**Klassen**

- Ein vorhandenes Foto lässt sich neu zuschneiden, ohne die Datei erneut zu
  suchen.
- Ein Klick auf „Klassen" in der Navigation schließt die Bearbeiten-Maske.

- Ein Klassenfoto wird beim Hinzufügen quadratisch zugeschnitten; verschieben
  und zoomen geht im Dialog.
- Im Sitzplan sind die Fotos größer und eckig.
- Ein Klick auf die Überschrift führt zurück zur Klassenliste.

**Dateien**

- Hochladen zeigt einen Fortschrittsbalken (Material, Klassenfotos).

**Notizbrett**

- Die Aufgabenliste steht mittig, auch im Notizbrett.
- Eine Aufgabe kann eine Notiz für längeren Text tragen; in der Liste klappt
  sie auf Klick auf.
- Was heute fällig ist, steht rot (vorher gelb wie „demnächst").
- Der Kalender-Knopf trägt sofort das heutige Datum ein und öffnet die Auswahl.

## 4.1.7 — 01.09.2026

**Orga**

- Der Sitzplan stürzte beim Öffnen ab („Can't find variable: abs") — ein Rest
  der entfernten Aufruf-Ansicht.

**Sicherheit**

- Die Content-Security-Policy verbietet Inline-Javascript (`script-src` ohne
  `unsafe-inline`) und erlaubt nur noch, was ausdrücklich dasteht
  (`default-src 'none'`, `object-src 'none'`).
- Neue Schutz-Kopfzeilen: HSTS (nur über https), X-Permitted-Cross-Domain-
  Policies, Cross-Origin-Resource-/Opener-/Embedder-Policy.

**Module**

- Das Notizbrett ist nicht mehr „beta".

**Notizbrett**

- Ein Fälligkeitsdatum aus einem anderen Jahr trägt die Jahreszahl.
- Eine neue Aufgabe steht oben in der Liste, nicht unten.

**Fehlermeldung**

- Der Melde-Knopf ist auf großen Bildschirmen ein Viertel größer.

- An eine Meldung lässt sich eine Datei anhängen (Screenshot, Export, PDF) —
  selbst ausgewählt, bis 3 MB. Protokoll und Umgebung bleiben inhaltsfrei.

**Startseite**

- Die Kachel „Heute" zeigte entfallene Stunden weiter an und ließ bei Terminen
  ohne Stundenplan-Stunde die Uhrzeit weg. Auch die Zeiten der Stunden fehlten.

**Kalender**

- Der Klick auf eine Aufgabe führt zu genau dieser Aufgabe, nicht nur in die
  Liste.
- Die gewählte Startansicht (Monat/Woche/Tag) wirkt wieder: sie galt nur ohne
  Ansichts-Parameter in der Adresse, und der blieb nach jedem Reiterklick stehen.
- Die Aufgabe „… korrigieren" heißt nach der Notiz der Klassenarbeit (sonst
  nach ihrem Titel) und zieht bei Änderungen mit. Ein selbst umformulierter
  Text bleibt unberührt.

**Noten**

- Der Klick auf einen Namen zeigt E-/G-Kurs, Förderschwerpunkte, Maßnahmen und
  Notiz — und lässt sie dort auch ändern. Vorher lag E/G im Kurs und der
  Förderschwerpunkt in der Klasse, und im Notenbuch stand nichts davon.

**Kurse**

- Die E/G-Zuordnung stand am rechten Rand ihrer Spalte, also direkt vor dem
  nächsten Namen. Jetzt steht sie vor dem eigenen Namen, mit Trennlinie
  zwischen den Spalten.
- Der Jahrgang wird ausgewählt statt getippt; „andere …" legt einen neuen an.

## 4.1.6 — 01.09.2026

**Module**

- Das Modul „Auswertung" heißt „Noten".

**Konto**

- Die geführte Tour merkt sich am Konto, dass sie gelaufen ist — sie startete
  auf jedem Gerät neu, auf dem Handy immer wieder.

**Kalender**

- Der Kalender hat eine Suche (Lupe): Titel, Notiz, Ort und Kurs über den
  ganzen Zeitraum, auch in abonnierten Kalendern — ein Klick auf einen Treffer
  springt zum Tag und öffnet ihn.
- Termine über mehrere Tage: ein Eintrag mit „bis"-Datum, im Monat als
  durchgehender Balken, in der Woche mit Pfeilen an den Rändern. Aus Apple und
  Outlook kommen mehrtägige Termine jetzt an, statt abgelehnt zu werden.
- Die Datumseingabe in der Tagesansicht konnte die Seite beim Tippen im
  Jahresfeld abstürzen lassen.

**Noten**

- Eine Beobachtung braucht keine Spalte mehr; ohne Bewertungsstruktur steht die
  Namensliste mit dem Beobachtungs-Knopf da.
- Der „Vergleich" steht bei den Klassenarbeiten statt neben dem Notenbuch.

**Kurse**

- Der Sprung aus einem Kurs ins Notenbuch (Sitzplan, Orga, Klassenarbeit) zeigte
  den falschen Kurs, wenn zwei Kurse dieselbe Klasse haben.

**Lernpfad**

- Die Lernleiter lässt sich als A5 quer ausdrucken (A4 war für eine kurze Leiter
  halb leer; zwei A5 passen auf ein Blatt). Das Format steht neben den
  PDF-Knöpfen und wird gemerkt. Auf dem flachen Blatt sitzen die Zeilen enger,
  damit die Leiter auf eine Seite passt.
- Ein offener Lernpfad zeigte nach dem Anlegen einer Lernleiter im Generator die
  neue Lernleiter erst nach dem Neuladen.
- Die Unterthema-Auswahl im Generator war anders groß als die Felder daneben.

## 4.1.5 — 31.08.2026

**Module**

- Das Modul „Unterrichtsplanung" heißt „Einstiege".

**Kalender**

- Der Raum lässt sich im Stundenplan eintragen.
- Klassenarbeiten haben ein Suchfeld und einen Kurs-Filter.
- Ein Quiz aus einem Ordner ließ sich nicht an eine Stunde hängen („Verknüpfter
  Eintrag nicht gefunden").

**Noten**

- Die Übernahme eines CardVote-Tests bot Abschnitte fremder Fächer an; die
  Spalte landete im falschen Notenbuch.
- Eine Beobachtung lässt sich anlegen, ohne vorher eine Spalte zu bauen.
- Der Satz „Der Gesamtschnitt ist eine Rechenhilfe" unter der Tabelle ist weg.

**CardVote**

- Eine gelöschte Auswertung führt auf die Startseite statt auf
  „Verbindungsfehler".

**Aufgaben**

- Das Fälligkeitsdatum trägt eine Ampel: vorbei rot, innerhalb einer Woche gelb,
  sonst blau.

**Lernpfad**

- Lernpfade lassen sich umbenennen.
- Eine Lernleiter zeigte im Reiter „Lernpfade" einen fremden Kurs an.

## 4.1.4 — 31.08.2026

**Kurse**

- Ein Kurs kann einen Stammraum tragen.

**Kalender**

- Der Raum des Kurses steht als Ort am Termin — im Abo und im CalDAV-Kalender.
- Zeit und Raum lassen sich für eine einzelne Stundenplan-Stunde anpassen; der
  Termin zeigt jetzt auch die Uhrzeit der Stunde.
- Der Termin nennt die Art der Wiederholung statt nur „wiederholt sich".
- Die Startansicht (Monat/Woche/Tag) ist einstellbar.
- Abonnierte Kalender bekommen verschiedene Farben statt alle dasselbe Grau.
- Klassenarbeiten lassen sich nach Fach sortieren, tragen eine Notiz und nennen
  die Kalenderwoche.

**Stundenplan**

- Die Stundenzahl sitzt senkrecht mittig.

**Stoffverteilungsplan**

- Der ganze Plan lässt sich in einem Zug verwerfen.

**Karteikarten**

- Der QR-Reiter stürzte ab und zeigte nur noch „Diese Seite konnte nicht geladen
  werden".

**Lernpfad**

- Lernleiter-PDF: der Titel läuft nicht mehr rechts aus dem Blatt.
- Lernleiter-PDF: der QR-Code der Karten-App ist voreingestellt angehakt.
- Lernleiter-PDF: Smileys stehen an allen Aufgaben außer Erklärungen.
- Lernleiter-PDF: Kästchen, Smileys und Text sitzen auf einer Mitte; der
  Trennstrich liegt genau zwischen den Zeilen.

**CardVote**

- Der Abschnitt „Schwache Themen" ist weggefallen — seine beiden Knöpfe legten
  etwas Leeres an, und die Themen-Analyse darüber sagt dasselbe.
- Themen-Analyse: der Satz, der die Liste darunter noch einmal vorlas, ist weg.

**Karten-App (Schülerseite)**

- „Das üben wir noch" heißt jetzt „Das musst du noch üben".

**Startseite**

- „Offene Aufgaben" führt zum Aufgaben-Reiter statt auf die Notizzettel.

## 4.1.3 — 30.08.2026

**Kalender**

- Fremde (abonnierte) Termine gehen auf Wunsch im Abo und im CalDAV-Kalender mit
  hinaus. Schalter im Teilen-Dialog, aus als Vorgabe.
- Einen fremden Termin im Handy löschen blendet ihn in Nuvora aus.
- Über dem Kalender steht, was im gezeigten Zeitraum ausgeblendet ist — ein Klick
  holt es zurück.
- Freie Tage: Kommende / Vergangene / Alle.

**CalDAV**

- iPhone und iPad richten sich per Konfigurationsprofil ein, statt alles
  abzutippen.

**Oberfläche**

- Kein waagerechtes Scrollen mehr auf Kontakt, Anmelden und Passwort; die
  Formularseiten sind etwas breiter.
- Ein Seitenwechsel fängt oben an.
- Tutorial steht im Profil statt in der Fußzeile.
- Weniger Erklärtext im Profil und im Melde-Dialog.
