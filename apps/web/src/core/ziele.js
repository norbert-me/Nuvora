// Alles, wohin man springen kann — eine Liste, die die Suche durchsucht.
//
// Der Grund: Nuvora hat 14 Module mit je zwei bis fünf Reitern. Man weiß, dass
// es „Ausleihe" gibt, aber nicht, dass sie unter Orga sitzt. Die Navigation
// zeigt immer nur den Bereich, in dem man gerade steht — wer im Kalender ist,
// sieht die Kartenreiter nicht. Diese Liste macht jeden Reiter auffindbar,
// ohne ihn vorher zu kennen.
//
// `option: "<key>"` haengt ein Ziel an einen abschaltbaren TEIL seines Moduls
// (REGISTRY, modules.py). Ist der Teil aus, verschwindet der Reiter aus
// Navigation, Suche UND der Modul-Kachel auf der Startseite — sonst zeigte die
// Kachel Inhalte auf, die es fuer diese Lehrkraft gar nicht mehr gibt.
//
// `modul: null` heißt Kern (immer da). Alles andere erscheint nur, wenn das
// Modul für diese Lehrkraft läuft (Regel 3 — kein Weg zu einem Modul, das die
// Lehrkraft nicht hat). `worte` sind zusätzliche Suchbegriffe: wonach man
// sucht, ist selten das, wie der Reiter heißt („Fehlzeiten" → Anwesenheit).

/** @typedef {{pfad: string, key: string, modul: string|null, worte?: string[], eltern?: string}} Ziel */

export const ZIELE = [
  // ── Kern ──
  { pfad: "/", key: "nav.start", modul: null, worte: ["start", "dashboard", "übersicht"] },
  // Nicht mehr in der Navigation, aber auffindbar: Bestandsklassen leben dort
  // weiter, bis der Umbau auf Kurse abgeschlossen ist.
  { pfad: "/classes", key: "nav.classes", modul: null, worte: ["klasse", "klassen", "bestand", "alte klassen"] },
  { pfad: "/kurse", key: "kurse.title", modul: null, worte: ["fach", "fächer", "gruppen"] },
  { pfad: "/personen", key: "personen.titel", modul: null, worte: ["kind", "person", "einzeln", "über alle kurse", "gesamtbild", "wie steht"] },
  { pfad: "/topics", key: "nav.topics", modul: null, worte: ["thema", "themen", "unterthema", "lehrplan", "jahresplanung"] },
  { pfad: "/modules", key: "nav.modules", modul: null, worte: ["module", "einschalten", "aktivieren", "werkzeuge"] },
  { pfad: "/papierkorb", key: "nav.trash", modul: null, worte: ["gelöscht", "wiederherstellen"] },
  { pfad: "/wiederherstellung", key: "wh.title", modul: null, worte: ["sicherung", "rollback", "zurückholen", "backup", "verloren", "weg", "noten weg", "wiederherstellen"] },
  { pfad: "/profile", key: "nav.profile", modul: null, worte: ["konto", "passwort", "sprache", "abmelden", "design"] },
  { pfad: "/marktplatz", key: "nav.marketplace", modul: null, worte: ["teilen", "veröffentlichen", "übernehmen"] },
  // Sicherungen sind Kern, aber nur die Administration sieht den Navigationspunkt.
  // Die Schranke sitzt im Server (_require_admin) — hier trotzdem auffindbar,
  // damit niemand die Adresse auswendig können muss.
  { pfad: "/backup", key: "nav.backup", modul: null, worte: ["sicherung", "backup", "datensicherung", "wiederherstellen", "dump", "administration"] },
  { pfad: "/help", key: "help.title", modul: null, worte: ["hilfe", "anleitung", "faq"] },
  { pfad: "/tutorial", key: "nav.tutorial", modul: null, worte: ["einführung", "tour", "erste schritte"] },
  { pfad: "/legal", key: "legal.title", modul: null, worte: ["impressum", "datenschutz", "dsgvo"] },
  { pfad: "/contact", key: "contact.title", modul: null, worte: ["kontakt", "melden", "fehler"] },

  // ── CardVote ──
  { pfad: "/cardvote/questions", key: "nav.questions", modul: "cardvote", worte: ["frage", "fragen", "quiz", "frageset", "ordner"] },
  { pfad: "/cardvote/session", key: "nav.session", modul: "cardvote", worte: ["abstimmung", "scannen", "beamer", "live"] },
  { pfad: "/cardvote/tests", key: "nav.tests", modul: "cardvote", worte: ["ergebnisse", "auswertung", "test"] },
  { pfad: "/cardvote/cards", key: "nav.cards", modul: "cardvote", worte: ["karten drucken", "aruco", "abstimmkarten"] },
  { pfad: "/cardvote/scan", key: "nav.scanner", modul: "cardvote", worte: ["scannen", "scanner", "kamera", "handy", "abfotografieren", "erkennen", "aruco"] },
  { pfad: "/cardvote/marketplace", key: "market.kindQuiz", modul: "cardvote", worte: ["marktplatz", "quiz teilen", "frageset übernehmen", "veröffentlichen", "fremde fragen"] },

  // ── Lernpfad ──
  { pfad: "/lernpfad?tab=aufgaben", key: "nav.exercises", modul: "lernpfad", worte: ["aufgabe", "aufgaben", "pool"] },
  { pfad: "/lernpfad?tab=generator", key: "ziele.lpGenerator", modul: "lernpfad", worte: ["lernleiter", "generieren", "erzeugen"] },
  { pfad: "/lernpfad?tab=lernpfade", key: "ziele.lpPfade", modul: "lernpfad", worte: ["lernpfad", "leitern", "zuweisen"] },

  // ── Auswertung ──
  { pfad: "/auswertung?tab=noten", key: "auswertung.tabGrades", modul: "auswertung", option: "noten", worte: ["note", "noten", "notenbuch", "zeugnis", "schnitt", "gewichtung", "kommentar", "beobachtung", "notiz"] },
  { pfad: "/auswertung?tab=klassenarbeit", key: "auswertung.tabWorks", modul: "auswertung", option: "klassenarbeit", worte: ["klassenarbeit", "arbeit", "punkte", "erwartungshorizont"] },
  { pfad: "/auswertung/vergleich", key: "klassenarbeit.navCompare", modul: "auswertung", option: "klassenarbeit", worte: ["vergleich", "klassen vergleichen", "statistik"] },

  // ── Karteikarten ──
  { pfad: "/karten?tab=cards", key: "karten.tabCards", modul: "karten", worte: ["karteikarten", "stapel", "deck", "üben"] },
  { pfad: "/karten?tab=progress", key: "karten.tabProgress", modul: "karten", option: "fortschritt", worte: ["auswertung", "fortschritt", "lernstand", "schwere karten"] },
  { pfad: "/karten?tab=qr", key: "karten.tabQr", modul: "karten", worte: ["qr", "zugang", "code", "zettel drucken"] },
  { pfad: "/marktplatz?area=karten&kind=karten_deck", key: "market.kindDeck", modul: "karten", worte: ["marktplatz", "stapel teilen", "deck übernehmen", "fremde karten"] },

  // ── Kalender ──
  { pfad: "/kalender", key: "kalender.title", modul: "kalender", worte: ["termin", "woche", "monat", "tag"] },
  { pfad: "/kalender?view=timetable", key: "kalender.timetable", modul: "kalender", option: "stundenplan", worte: ["stundenplan", "stunden", "slots"] },
  { pfad: "/kalender?view=breaks", key: "kalender.breaksTab", modul: "kalender", option: "freieTage", worte: ["ferien", "feiertag", "frei"] },
  { pfad: "/kalender?view=klassenarbeit", key: "kalender.examsTab", modul: "kalender", worte: ["klassenarbeit termin", "arbeit planen"] },
  { pfad: "/kalender?view=zeitleiste", key: "zeitleiste.tab", modul: "kalender", option: "zeitleiste", worte: ["zeitleiste", "zeitstrahl", "verlauf", "was steht an", "kursverlauf"] },

  // ── Orga ──
  { pfad: "/orga?tab=checklisten", key: "orga.tabChecklists", modul: "orga", option: "checklisten", worte: ["checkliste", "haken", "eingesammelt", "zettel"] },
  { pfad: "/orga?tab=anwesenheit", key: "anwesenheit.title", modul: "orga", option: "anwesenheit", worte: ["fehlzeiten", "krank", "entschuldigt", "fehlt", "abwesend"] },
  { pfad: "/orga?tab=ausleihe", key: "ausleihe.title", modul: "orga", option: "ausleihe", worte: ["ausleihe", "buch", "material", "zurückgeben"] },
  { pfad: "/orga?tab=sitzplan", key: "sitzplan.title", modul: "orga", option: "sitzplan", worte: ["sitzplan", "plätze", "tische", "aufruf"] },

  // ── Übrige Module ──
  { pfad: "/code-detektiv/admin", key: "cd.create", modul: "code-detektiv", worte: ["rätsel", "blöcke", "programmieren"] },
  { pfad: "/code-detektiv/solo", key: "cd.solo", modul: "code-detektiv", worte: ["üben", "einzeln"] },
  { pfad: "/code-detektiv/home?join=1", key: "cd.join", modul: "code-detektiv", worte: ["beitreten", "sitzungscode", "code eingeben", "mitmachen", "raum"] },
  { pfad: "/zufall", key: "zufall.navDraw", modul: "zufall", worte: ["ziehen", "würfeln", "wer ist dran", "zufällig"] },
  { pfad: "/zufall?tab=gruppen", key: "zufall.navGroups", modul: "zufall", worte: ["gruppen bilden", "teams", "einteilen"] },
  { pfad: "/unterrichtsplanung", key: "unterrichtsplanung.tabEinstiege", modul: "unterrichtsplanung", worte: ["einstieg", "methode", "stundenanfang"] },
  // Die beiden gefilterten Marktplatz-Ansichten haengen am jeweiligen Modul
  // (Regel 3): ohne Unterrichtsplanung bzw. Karten gibt es dorthin keinen Weg.
  { pfad: "/marktplatz?area=methoden&kind=method", key: "market.kindMethod", modul: "unterrichtsplanung", worte: ["marktplatz", "methoden teilen", "einstiege übernehmen", "fremde einstiege"] },
  { pfad: "/notizbrett?tab=notizen", key: "notizbrett.tabNotes", modul: "notizbrett", option: "notizen", worte: ["notiz", "zettel", "merken"] },
  { pfad: "/notizbrett?tab=aufgaben", key: "notizbrett.tabTodos", modul: "notizbrett", option: "aufgaben", worte: ["to-do", "todo", "aufgabe", "erledigen"] },
  { pfad: "/tafel", key: "tafel.title", modul: "tafel", worte: ["tafel", "whiteboard", "anschrieb"] },
  { pfad: "/pap", key: "pap.tabZeichnen", modul: "pap", worte: ["pap", "ablaufplan", "flussdiagramm", "programmablaufplan", "struktogramm", "informatik", "zeichnen"] },
  { pfad: "/pap?tab=aufgaben", key: "pap.tabAufgaben", modul: "pap", worte: ["pap aufgabe", "abgabe", "flussdiagramm aufgabe"] },
  { pfad: "/mathespiele", key: "mathefussball.title", modul: "mathespiele", worte: ["spiel", "fußball", "üben"] },
  { pfad: "/reihen", key: "reihen.title", modul: "reihen", worte: ["reihe", "unterrichtsreihe", "stundenplanung", "vorlage", "nächstes jahr", "wiederverwenden", "stunden", "bibliothek"] },
  { pfad: "/foerderplan", key: "foerder.title", modul: "foerderplan", worte: ["förderplan", "foerderplan", "förderung", "fördern", "förderziele", "individueller plan", "lrs", "dyskalkulie", "nachteilsausgleich", "mathe sicher können", "förderschwerpunkt"] },
  { pfad: "/foerderplan?tab=massnahmen", key: "foerder.tabMassnahmen", modul: "foerderplan", worte: ["maßnahmen", "massnahmen", "übersicht", "wer bekommt was", "förderung", "kurs"] },
  { pfad: "/foerderplan?tab=diagnose", key: "foerder.tabDiagnose", modul: "foerderplan", worte: ["diagnose", "alea", "online-check", "standortbestimmung", "mathe sicher können", "lernstand", "fähigkeiten testen", "check"] },
  { pfad: "/gutachten", key: "gutachten.title", modul: "gutachten", worte: ["gutachten", "lia", "laa", "beurteilung", "referendar", "lehrkraft in ausbildung"] },
  { pfad: "/abb", key: "abb.title", modul: "abb", worte: ["abb", "laa", "ausbildungsbeauftragte", "gutachten", "referendar", "mentor", "lehramtsanwärter", "seminar"] },
  { pfad: "/nta", key: "nta.title", modul: "nta", worte: ["nachteilsausgleich", "nta", "lrs", "lese-rechtschreib", "rechtschreibung", "zeitzuschlag", "klassenkonferenz", "antrag", "autismus", "hörbeeinträchtigung", "sehbeeinträchtigung", "beobachtung", "verfahren"] },
  { pfad: "/waage", key: "waage.tabUeben", modul: "waage", worte: ["waage", "gleichung", "äquivalenzumformung", "umformen", "balkenwaage", "variable", "algebra", "lösen"] },
  { pfad: "/waage?tab=aufgaben", key: "waage.tabAufgaben", modul: "waage", worte: ["waage aufgabe", "gleichungen aufgabe", "abgabe"] },
  { pfad: "/rennen", key: "rennen.titel", modul: "rennen", worte: ["rennen", "auto", "ki", "künstliche intelligenz", "neuronales netz", "evolution", "mutation", "maschinelles lernen", "informatik"] },
  { pfad: "/zahlenstrahl", key: "zahlenstrahl.title", modul: "zahlenstrahl", worte: ["zahlenstrahl", "zahlengerade", "pfeile", "negative zahlen", "dezimalzahlen", "minus", "addieren", "subtrahieren"] },
  { pfad: "/koerper", key: "koerper.title", modul: "koerper", worte: ["körper", "netz", "quader", "würfel", "zylinder", "pyramide", "oberfläche", "volumen", "geometrie"] },
];

/**
 * Passt der Suchbegriff? Bewusst schlicht: alle Wörter der Eingabe müssen
 * irgendwo vorkommen (Titel, Zusatzwörter, Pfad). Kein Fuzzy-Matching — das
 * liefert bei 40 Zielen mehr Rauschen als Nutzen, und „note" soll das
 * Notenbuch finden, nicht „Notizen" mit auf Platz eins spülen.
 */
export function passt(text, begriff) {
  const worte = begriff.toLowerCase().split(/\s+/).filter(Boolean);
  const heu = text.toLowerCase();
  return worte.every((w) => heu.includes(w));
}

/** Treffer weiter oben, wenn der Titel selbst anfängt wie die Eingabe. */
export function rang(titel, begriff) {
  const t = titel.toLowerCase(), b = begriff.toLowerCase();
  if (t === b) return 0;
  if (t.startsWith(b)) return 1;
  if (t.includes(b)) return 2;
  return 3;
}
