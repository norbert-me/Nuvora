from datetime import datetime, date, timezone
# Alias: eine Spalte, die selbst "date" heißt, würde den Typ `date` im
# Klassenkörper verdecken (Name wird vor der Annotation gebunden). Für solche
# Spalten den Alias verwenden.
PyDate = date
from typing import Optional

from sqlalchemy import event, ForeignKey, String, Text, DateTime, Date, Integer, JSON, Boolean, LargeBinary, UniqueConstraint, func
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

# Optimistisches Sperren fuer die Tabellen, die offline bearbeitet werden
# (siehe app/versionierung.py). Ein Blatt — es importiert nichts von hier.
from .versionierung import Versioniert
from .krypto import EncStr, EncJSON, EncFloat, EncInt, EncBytes, suchwert


class Base(DeclarativeBase):
    pass


class AppSetting(Base):
    """Instanzweite Einstellungen als Key-Value (z. B. der Update-Kanal)."""
    __tablename__ = "app_settings"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    value: Mapped[str] = mapped_column(String(255), default="", server_default="")


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(EncStr("users.email"))
    # Suchwert der E-Mail (HMAC, nicht umkehrbar): die Adresse selbst steht
    # verschluesselt da, gefunden wird ueber diesen Wert. Gepflegt wird er in den
    # Ereignissen unter der Klasse — kein Schreibweg kann ihn vergessen.
    email_idx: Mapped[Optional[str]] = mapped_column(String(64), unique=True, index=True, nullable=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    name: Mapped[str] = mapped_column(EncStr("users.name"), default="")
    salutation: Mapped[str] = mapped_column(String(10), default="Hr.")
    marketplace_name: Mapped[str] = mapped_column(String(100), default="", server_default="")
    grade_scale: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    # Welche gefuehrten Touren dieses Konto schon gesehen hat (Liste von IDs:
    # "kern", "noten", …). Am KONTO und nicht im localStorage: sie lief sonst je
    # Geraet neu — auf dem Handy bei jedem Aufruf, weil Safari den Speicher der
    # Seite nach ein paar Tagen raeumt.
    tours_done: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)
    # Ansichts-Einstellungen, die frueher nur im Browser lagen: die Einrichtung
    # der Startseite (Reihenfolge, ausgeblendete Kacheln, Widgets) und die
    # Start-Ansicht des Kalenders. Sie sind kein Inhalt — aber sie gehoeren zur
    # Person, nicht zum Geraet: wer am Rechner aufraeumt und abends am Tablet
    # weiterarbeitet, will dieselbe Startseite sehen. Form: {"dash": {...},
    # "kalender": {"start": "month"}} — je Bereich ein Schluessel.
    ansichten: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    # Noten mit Tendenz (2+/2-) statt ganzer Note (2). Default an — Module (Klassen-
    # arbeit, CardVote) übernehmen das als Voreinstellung.
    grade_tendency: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    # Vorauswahl in der Anwesenheit: "da" (anwesend) oder "fehlt" (abwesend).
    # Wer mit "abwesend" beginnt, hakt die Anwesenden ab — dann ist auch der
    # Uebertrag aus der Vorstunde sinnlos und wird uebergangen (siehe
    # anwesenheit.get_day / Anwesenheit.jsx).
    anwesenheit_default: Mapped[str] = mapped_column(String(10), default="da", server_default="da")
    token_version: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    email_verified: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    pending_email: Mapped[Optional[str]] = mapped_column(EncStr("users.pending_email"), nullable=True)
    # Wurde das Konto schon einmal ans Modulregister angeschlossen? Verhindert,
    # dass der Backfill beim Start ein abgeschaltetes Modul wieder aktiviert.
    modules_initialized: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    # Unratbares Token fuer den ICS-Kalender-Abo-Feed (Apple/Google abonnieren
    # per URL ohne Login). Erst bei Bedarf gesetzt.
    calendar_token: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, unique=True, index=True)
    # Stand des Abo-Feeds. `calendar_sig` ist der Fingerabdruck des zuletzt
    # ausgelieferten Inhalts, `calendar_rev` zaehlt hoch, sobald er sich aendert
    # — daraus wird SEQUENCE/ETag. Ohne mitzaehlende SEQUENCE behaelt Apple pro
    # UID stur die alte Fassung. `calendar_fetched_at` haelt fest, wann der
    # abonnierende Kalender zuletzt geholt hat: die einzige ehrliche Antwort auf
    # „warum steht die Aenderung noch nicht im Handy?".
    calendar_rev: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    calendar_sig: Mapped[str] = mapped_column(String(64), default="", server_default="")
    calendar_changed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    calendar_fetched_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    # Externer Kalender (ICS-URL, z.B. Google/Apple), den Nuvora read-only
    # einblendet — die „andere Richtung". Leer = aus. Isoliert/leicht entfernbar.
    external_ics_url: Mapped[Optional[str]] = mapped_column(EncStr("users.external_ics_url"), nullable=True)
    # Eigene Anzeigefarbe für abonnierte (externe) Termine (Hex, "" = Standard).
    external_ics_color: Mapped[str] = mapped_column(String(9), default="", server_default="")
    # Mehrere externe Kalender: Liste [{url, color, name}]. Löst external_ics_url/
    # _color ab (die bleiben als Altbestand und werden beim ersten Lesen migriert).
    external_calendars: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)
    # Schuljahr: Beginn der beiden Halbjahre und das Jahresende.
    #
    # Am KONTO und nicht an der Klasse: das Schuljahr ist fuer alle Klassen
    # dieser Lehrkraft dasselbe. Je Klasse waere es dieselbe Angabe fuenfzehnmal
    # — und beim ersten Abweichen wuesste niemand, welche stimmt. Auch nicht im
    # Kalender: der kennt Ferien als freie ZEITRAEUME, aber ein Halbjahr ist
    # keine Unterbrechung, sondern die Achse, auf der die Planung liegt.
    #
    # Gebraucht vom Stoffverteilungsplan (ohne Anfang und Ende gibt es keine
    # Wochen, ueber die verteilt wird) und von allem, was „dieses Halbjahr"
    # sagt, statt „die letzten N".
    # Administration. Konto 1 ist es immer (es hat die Installation aufgesetzt
    # und laesst sich nicht herabstufen — sonst koennte sich niemand mehr
    # aussperren als alle); weitere Konten lassen sich dazu ernennen. Vorher
    # hing die Rolle allein an der ID, und eine zweite Administration gab es
    # nicht: bei Krankheit oder Wechsel kam niemand mehr an die Verwaltung.
    is_admin: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    hj1_start: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    hj2_start: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    jahr_ende: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    # WebUntis: woher der Stundenplan der Schule geholt wird.
    #
    # Das PASSWORT steht hier bewusst NICHT. Ein WebUntis-Zugang ist das
    # Schulkonto der Lehrkraft — damit sieht man Noten, Abwesenheiten und
    # Klassenbuecher der ganzen Schule, also deutlich mehr, als Nuvora selbst
    # jemals haelt. Es dauerhaft zu speichern (auch verschluesselt) hiesse,
    # dieses Risiko fuer eine Bequemlichkeit einzukaufen, die ein paar Mal im
    # Schuljahr gebraucht wird. Das Passwort wird deshalb bei jedem Import neu
    # eingegeben und nach dem Abruf verworfen.
    #
    # Server, Schulkennung und Benutzername sind harmlos und ersparen genau die
    # Tipparbeit, die beim Wiederholen nervt.
    untis_server: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    untis_schule: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    untis_benutzer: Mapped[Optional[str]] = mapped_column(EncStr("users.untis_benutzer"), nullable=True)
    # Der Ausweichweg: der persoenliche ICS-Abo-Link aus WebUntis. Er darf
    # gespeichert werden — er ist read-only, traegt sein eigenes Geheimnis und
    # laesst sich in WebUntis jederzeit neu erzeugen; dieselbe Art Adresse wie
    # in external_calendars.
    untis_ics_url: Mapped[Optional[str]] = mapped_column(EncStr("users.untis_ics_url"), nullable=True)
    # Der zuletzt per Anmeldung geholte Stand der Abweichungen (Vertretung, Entfall,
    # Zusatz) mit echten Titeln: {"stand","von","bis","stunden":[…]}. Das Passwort
    # bleibt ungespeichert — der Stand ist ein Abbild, kein laufender Abgleich.
    untis_stand: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    # Untis-Mobile-Zugang (Host, Schule, Benutzer, Schluessel) als JSON, VERSCHLUESSELT
    # wie alle Personendaten (app/krypto.py; bis 4.7 app/geheimnis.py) — kein Passwort.
    # Der Schluessel gilt nur fuer Apps und laesst sich in WebUntis widerrufen. Wird nie zurueckgegeben.
    untis_mobil: Mapped[Optional[str]] = mapped_column(EncStr("users.untis_mobil"), nullable=True)
    # Was ein Kalender-Client am Kalender einstellt: Farbe, Reihenfolge, Name.
    #
    # Apple schreibt das nach dem Einrichten mit PROPPATCH — und bricht den
    # ganzen Abgleich ab, wenn der Server die Methode nicht kennt („Dies ist
    # keine gueltige URL, die diese Anfrage unterstuetzt"). Es waere leicht,
    # PROPPATCH bloss mit „ja, gespeichert" zu beantworten; dann waere die
    # Farbe nach jedem Neustart wieder weg und die Antwort eine Luege. Also
    # wirklich ablegen: {prop: wert}, ein Sack ohne festes Schema, weil es
    # Anzeigekram des Clients ist und keine Nuvora-Daten.
    caldav_props: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    # Ausgeblendete externe Einzel-Ereignisse: Liste von Schlüsseln "uid|YYYY-MM-DD".
    external_hidden: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)
    # Gehen die Termine der abonnierten fremden Kalender im eigenen Export (ICS
    # und CalDAV) MIT hinaus? Aus, und das ist die richtige Vorgabe: wer seinen
    # iCloud-Kalender in Nuvora einblendet und Nuvora zurueck aufs selbe Handy
    # spiegelt, sieht jeden Termin doppelt. An ist es fuer den anderen Fall —
    # ein Geraet oder ein Kalender, der die fremden Feeds nicht selbst hat.
    feed_external: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    # Einstiege-Startsammlung einmalig angelegt? Danach nicht erneut seeden,
    # auch wenn die Lehrkraft alle Einstiege loescht (sonst tauchen sie wieder auf).
    methoden_seeded: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    # Karteikarten: wurden die Bestandsstapel dieses Kontos einmalig aus ihrer
    # Klasse/ihrem Kurs in die neue Kurs-Zuweisung (card_deck_kurse) uebernommen?
    # Einmalig heisst einmalig — ohne diese Marke zauberte jeder Neustart eine
    # von Hand entfernte Zuweisung wieder herbei.
    karten_kurse_initialized: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    # Modul Kalender: Stunden pro Tag im hinterlegten Stundenplan (Einstellung).
    timetable_periods: Mapped[int] = mapped_column(Integer, default=6, server_default="6")
    # Uhrzeiten je Stunde: Liste [{start,end}] (Index = Stunde-1). Optional.
    timetable_times: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)
    # Die 0. Stunde ({start,end}) — der Vorspann vor der ersten. Eigener Platz
    # statt Index 0 in timetable_times: das haette jede gespeicherte
    # Stundennummer um eins verschoben.
    timetable_zero: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    # Welche Fassung der Aenderungsliste diese Lehrkraft schon gesehen hat.
    # Am Konto und nicht im Browser — dieselbe Regel wie bei tours_done: sonst
    # bekaeme man dieselbe Liste am Rechner und am Tablet erneut.
    changelog_seen: Mapped[str] = mapped_column(String(20), default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    folders: Mapped[list["Folder"]] = relationship(back_populates="owner", cascade="all, delete-orphan")
    classes: Mapped[list["SchoolClass"]] = relationship(back_populates="owner", cascade="all, delete-orphan")
    sessions: Mapped[list["Session"]] = relationship(back_populates="owner", cascade="all, delete-orphan")


class Folder(Base):
    __tablename__ = "folders"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    parent_id: Mapped[Optional[int]] = mapped_column(ForeignKey("folders.id", ondelete="CASCADE"), nullable=True)
    owner_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    children: Mapped[list["Folder"]] = relationship(back_populates="parent", cascade="all, delete-orphan")
    parent: Mapped[Optional["Folder"]] = relationship(back_populates="children", remote_side="Folder.id")
    # Nach der gezogenen Reihenfolge, bei Gleichstand nach id: der Bestand
    # steht auf 0 und behaelt damit seine bisherige Folge.
    question_sets: Mapped[list["QuestionSet"]] = relationship(
        back_populates="folder", order_by="QuestionSet.position, QuestionSet.id")
    owner: Mapped[Optional["User"]] = relationship(back_populates="folders")


class Question(Base):
    __tablename__ = "questions"

    id: Mapped[int] = mapped_column(primary_key=True)
    text: Mapped[str] = mapped_column(Text)
    question_type: Mapped[str] = mapped_column(String(20), default="mc")
    choices: Mapped[dict] = mapped_column(JSON, default=lambda: {"A": "", "B": "", "C": "", "D": ""})
    correct_answer: Mapped[Optional[str]] = mapped_column(String(10), nullable=True)
    image_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    image_layout: Mapped[str] = mapped_column(String(20), default="above")
    num_choices: Mapped[int] = mapped_column(Integer, default=4)
    choice_images: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    owner_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=True)
    # Thema aus dem Kern (nicht CardVotes eigenes): verbindet die Frage mit
    # Lernpfad-Aufgaben desselben Themas. Optional — Bestandsfragen haben keins,
    # und ohne Thema bleibt die Frage voll nutzbar.
    topic_id: Mapped[Optional[int]] = mapped_column(ForeignKey("topics.id", ondelete="SET NULL"), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Weich geloescht: die Frage liegt im Papierkorb (routers/trash.py) und ist
    # 30 Tage lang zurueckholbar. Hart geloescht wurde sie frueher — wer sich
    # vertippt hatte, hatte die Frage verloren.
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class QuestionSet(Base):
    __tablename__ = "question_sets"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    folder_id: Mapped[Optional[int]] = mapped_column(ForeignKey("folders.id", ondelete="CASCADE"), nullable=True)
    # Besitzer — nötig für Fragensets OHNE Ordner (Top-Level). In Ordnern kommt der
    # Besitz sonst über folder.owner_id; ein ordnerloses Set braucht ihn direkt.
    owner_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    shuffle_questions: Mapped[bool] = mapped_column(Boolean, default=False)
    shuffle_answers: Mapped[bool] = mapped_column(Boolean, default=False)
    # E/G-Differenzierung: alle SuS sehen dieselben Fragen, unterschieden wird
    # erst in der Auswertung (G zaehlt nur G-Fragen als 100 %, E-Fragen geben
    # Bonus). Aus = ein Quiz wie bisher.
    niveau_aktiv: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    # Minuspunkte: falsche Antwort = -1 (Gesamtpunktzahl nie unter 0). Wer die
    # Karte unten laesst, antwortet nicht: 0 Punkte, kein Abzug.
    minuspunkte: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    # Nicht benotet: das Quiz gibt Rueckmeldung (Prozent, Themen), aber keine
    # Note. Die Zahlen bleiben, nur das Wort „Note" entfaellt — fuer Tests,
    # die zum Ueben da sind und nicht ins Notenbuch gehoeren.
    unbenotet: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    # Reihenfolge innerhalb des Ordners — von Hand gezogen. Vorher kamen die
    # Quizze in der Reihenfolge, in der die Datenbank sie gerade herausgab, und
    # das ist keine: wer zwanzig Quizze in einem Ordner hat, sucht das von
    # heute. Gleiche Position wird nach id aufgeloest (Bestand = alles 0, also
    # die alte Reihenfolge).
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    folder: Mapped[Optional[Folder]] = relationship(back_populates="question_sets")
    items: Mapped[list["QuestionSetItem"]] = relationship(back_populates="question_set", order_by="QuestionSetItem.position", cascade="all, delete-orphan")


class QuestionSetItem(Base):
    __tablename__ = "question_set_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    question_set_id: Mapped[int] = mapped_column(ForeignKey("question_sets.id", ondelete="CASCADE"))
    question_id: Mapped[int] = mapped_column(ForeignKey("questions.id", ondelete="CASCADE"))
    position: Mapped[int] = mapped_column(Integer)
    # Niveau der Frage IN DIESEM Quiz ("E" oder "" = G). Bewusst am Set-Eintrag
    # und nicht an der Frage: dieselbe Frage kann in einem Quiz Anforderung und
    # in einem anderen Zusatz sein. Ohne niveau_aktiv am Set ohne Wirkung.
    niveau: Mapped[str] = mapped_column(String(1), default="", server_default="")
    question_set: Mapped[QuestionSet] = relationship(back_populates="items")
    question: Mapped[Question] = relationship()


class Session(Base):
    __tablename__ = "sessions"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(4), default="0000", server_default="0000")
    name: Mapped[str] = mapped_column(String(200), default="")
    class_id: Mapped[Optional[int]] = mapped_column(ForeignKey("school_classes.id"), nullable=True)
    # Die Abstimmung laeuft in einem KURS (Fach), nicht in einer Klasse:
    # die Ergebnisse gehoeren zu dem Unterricht, in dem sie entstanden.
    kurs_id: Mapped[Optional[int]] = mapped_column(ForeignKey("kurse.id", ondelete="SET NULL"), nullable=True, index=True)
    question_set_id: Mapped[Optional[int]] = mapped_column(ForeignKey("question_sets.id"), nullable=True)
    current_question_id: Mapped[Optional[int]] = mapped_column(ForeignKey("questions.id"), nullable=True)
    owner_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="active")
    mode: Mapped[str] = mapped_column(String(20), default="test", server_default="test")
    archived: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    question_map: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    # Die Reihenfolge und die gemischten Antworten, WIE SIE GEZEIGT WURDEN. Das
    # Mischen passiert beim Start im Browser; wer die Seite neu laedt (Netzausfall,
    # Absturz) und die Sitzung fortsetzt, bekam sonst die Fragen in der Reihenfolge
    # des Sets zurueck — eine andere als die, nach der gerade abgestimmt wurde.
    question_layout: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)
    eval_config: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    scans: Mapped[list["Scan"]] = relationship(back_populates="session", cascade="all, delete-orphan")
    owner: Mapped[Optional["User"]] = relationship(back_populates="sessions")


class Scan(Base):
    __tablename__ = "scans"

    id: Mapped[int] = mapped_column(primary_key=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("sessions.id", ondelete="CASCADE"))
    question_id: Mapped[int] = mapped_column(ForeignKey("questions.id"))
    student_id: Mapped[int] = mapped_column(Integer)
    answer: Mapped[str] = mapped_column(String(1))
    scanned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Von der Lehrkraft geaendert (Auswertung). `original` haelt die gescannte
    # Antwort, damit sie sich jederzeit wiederherstellen laesst; korrigiert ohne
    # `original` heisst: es gab gar keinen Scan, die Zeile ist nachgetragen und
    # verschwindet beim Wiederherstellen.
    korrigiert: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    original: Mapped[Optional[str]] = mapped_column(String(1), nullable=True)
    session: Mapped[Session] = relationship(back_populates="scans")

    # Ein Kind beantwortet eine Frage genau einmal. Ohne diese Bedingung legten
    # zwei gleichzeitige Scans (Doppelklick, zwei Geraete, wiederholte Aufnahme)
    # zwei Zeilen an — im Test waren es acht fuer ein Kind und eine Frage. Die
    # Auswertung zaehlte die Antwort dann mehrfach.
    __table_args__ = (
        UniqueConstraint("session_id", "question_id", "student_id",
                         name="uq_scan_session_question_student"),
    )


# ─── Nuvora-Kern: Klassen und Schueler ───
# Kerndaten, kein Modulbesitz: beide Module arbeiten darauf. Ein Modul, das
# eigene Klassen oder Schueler anlegt, hat den Sinn der Plattform gebrochen.
class Kurs(Versioniert, Base):
    """Eine Lerngruppe (die echten SuS). Mehrere Fach-Klassen (Mathe 7.5,
    Lernzeit 7.5) hängen am selben Kurs und teilen sich dessen Schüler und
    Anwesenheit — Karten/Noten/Orga bleiben pro Fach-Klasse. Phase 1: jede
    Klasse hat vorerst ihren eigenen Kurs (1:1)."""
    __tablename__ = "kurse"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(100), default="", server_default="")
    # Papierkorb: gesetzt = gelöscht, 30 Tage wiederherstellbar. deleted_members
    # merkt sich die (Sharing-)Klassen beim Löschen, damit Restore sie neu gruppiert.
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    deleted_members: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)
    # Archiv wie bei der Klasse: raus aus den Listen, Inhalte bleiben.
    archived_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    # Nutzt dieser Kurs E-/G-Niveaus? Nur dann zeigt die UI die E/G-Auswahl —
    # bei Kursen ohne Niveau-Differenzierung nervt sie sonst. E/G wird im Kurs
    # gepflegt (nicht je Fach-Klasse), weil es die Person betrifft.
    niveau_aktiv: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    # Karteikarten fuer diesen Kurs an/aus: aus heisst, die Kinder bekommen ueber
    # diesen Kurs keine Stapel (Anzeige-Schalter der Lehrkraft, Daten bleiben).
    karten_aktiv: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    # Fach des Kurses — das Gegenstueck zu `topics.fach`. Erst dadurch ist
    # „die Themen dieses Kurses" eine Abfrage und kein Namensraten (der Name
    # ist frei, „Mathe 7.5" genauso wie „M7b" oder „Mathe Gruppe rot").
    fach: Mapped[str] = mapped_column(String(60), default="", server_default="")
    # Die STUFE des Kurses („7", „9", „7/8"), Gegenstueck zu `topics.jahrgang`.
    # Am 10.09.2026 entfernt („das Schuljahr sagt es"), am 03.10.2026 auf
    # Wunsch zurueck: das Schuljahr sagt WANN, nicht welche Stufe — und erst mit
    # Fach UND Stufe zeigt eine Themenauswahl die Themen dieses Kurses statt
    # aller Mathe-Themen von 5 bis 10. Text wie am Thema (Kombistufen).
    jahrgang: Mapped[Optional[str]] = mapped_column(String(20), nullable=True, default="")
    # Farbe des Kurses (Stundenplan/Kalender). Die Fach-Klassen teilen sie sich —
    # darum am Kurs, nicht je Klasse.
    color: Mapped[str] = mapped_column(String(9), default="", server_default="")
    # Schuljahr als Text, z.B. "2025/26". Bewusst kein Datumsbereich: das
    # Schuljahr ist eine Beschriftung, kein Zeitraum, mit dem gerechnet wird.
    schuljahr: Mapped[str] = mapped_column(String(9), default="", server_default="")
    # Der Raum, in dem dieser Kurs normalerweise stattfindet ("B204", "Sporthalle").
    # Am Kurs und nicht am Stundenplan-Slot: derselbe Kurs hat vier Stunden in
    # der Woche und meist denselben Raum — vier Mal dasselbe einzutragen waere
    # dieselbe Angabe vierfach, und beim ersten Abweichen wuesste niemand,
    # welche stimmt. Der Kalender setzt ihn als Ort (LOCATION) ein; eine
    # einzelne Stunde kann ihn am Eintrag ueberschreiben (Raumtausch).
    raum: Mapped[str] = mapped_column(String(60), default="", server_default="")
    # Dieselbe Lerngruppe im Vorjahr. Die Daten bleiben getrennt (Zeugnisnoten
    # gelten je Schuljahr) — verbunden wird nur die Kette, damit „6.5 Mathe" und
    # „7.5 Mathe" nicht als zwei fremde Gruppen dastehen. SET NULL: wird das
    # Vorjahr endgueltig geloescht, bleibt der Nachfolger vollstaendig.
    vorgaenger_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("kurse.id", ondelete="SET NULL"), nullable=True, index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class KursTag(Base):
    """Lose Mehrfach-Zugehörigkeit: eine Klasse kann zusätzlich zu ihrem einen
    Sharing-Kurs (SchoolClass.kurs_id) in weiteren Kursen als Etikett stehen —
    nur Gruppierung, KEIN Teilen von SuS/Anwesenheit."""
    __tablename__ = "kurs_tags"
    __table_args__ = (UniqueConstraint("kurs_id", "class_id", name="uq_kurs_tag"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    kurs_id: Mapped[int] = mapped_column(ForeignKey("kurse.id", ondelete="CASCADE"), index=True)
    class_id: Mapped[int] = mapped_column(ForeignKey("school_classes.id", ondelete="CASCADE"), index=True)


class KursStudent(Base):
    """Einzelne SuS in einem Kurs — für Kurse aus TEILEN von Klassen (eine Auswahl
    von Schülern mehrerer Klassen). Zusätzlich zu den ganzen Klassen (KursTag /
    SchoolClass.kurs_id). Der Roster eines Kurses ist die Vereinigung beider."""
    __tablename__ = "kurs_students"
    __table_args__ = (UniqueConstraint("kurs_id", "student_id", name="uq_kurs_student"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    kurs_id: Mapped[int] = mapped_column(ForeignKey("kurse.id", ondelete="CASCADE"), index=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"), index=True)


class SchoolClass(Base):
    __tablename__ = "school_classes"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    owner_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=True)
    # Zugehöriger Kurs (Lerngruppe). Fach-Klassen mit gleichem kurs_id teilen SuS.
    kurs_id: Mapped[Optional[int]] = mapped_column(ForeignKey("kurse.id", ondelete="SET NULL"), nullable=True, index=True)
    # Standard-Anzahl Themenbloecke je Woche (Wochenplanung). Nur ein Vorschlag
    # beim Anlegen — die einzelne Woche darf abweichen.
    plan_blocks: Mapped[int] = mapped_column(Integer, default=2, server_default="2")
    # Anzeigefarbe (Hex), z.B. im Kalender/Stundenplan. Wird beim Anlegen
    # automatisch vergeben, ist aber aenderbar.
    color: Mapped[str] = mapped_column(String(9), default="", server_default="")
    # Einzigartiger Token fuer den Karten-Zugang (unratbar). Wird bei Bedarf gesetzt.
    karten_token: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, unique=True, index=True)
    # Papierkorb: gesetzt = gelöscht, aber 30 Tage wiederherstellbar. Die Kaskade
    # (Schüler → Noten/Karten/…) bleibt in dieser Zeit unangetastet.
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    # Archiv (Schuljahresende): gesetzt = aus den Auswahllisten raus, INHALTE
    # bleiben vollstaendig — Noten, Klassenarbeiten, Karten-Fortschritt, alles.
    # Bewusst etwas anderes als der Papierkorb: der loescht nach 30 Tagen, das
    # Archiv haelt auf Dauer. Wer eine alte Note nachschlagen muss, kann das
    # Jahre spaeter noch; er soll die Klasse nur nicht mehr in jeder Auswahl
    # sehen.
    archived_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    students: Mapped[list["Student"]] = relationship(back_populates="school_class", order_by="Student.position, Student.card_id", cascade="all, delete-orphan")
    owner: Mapped[Optional["User"]] = relationship(back_populates="classes")


class Person(Base):
    """Ein Kind — EINMAL, unabhaengig davon, in wie vielen Kursen es sitzt.

    Bis hierher war die Zeile in `students` gleichzeitig die Person UND ihre
    Zugehoerigkeit: dieselbe Anna hatte in „7.5 LZ" und „7.5 Mathematik" zwei
    Zeilen, zusammengehalten von `schueler.zeilen_der_person` (schreibt Niveau
    und Foerderdaten auf alle) und `_sync_siblings` (zieht die Reihenfolge
    nach). Das funktionierte, war aber eine Kruecke: „wie steht Anna insgesamt
    da?" liess sich nicht beantworten, ohne vorher zu raten, welche Zeilen
    dieselbe Person meinen.

    Deshalb diese Ebene. Was der PERSON gehoert, steht hier: Name, Foto,
    Niveau, Foerderschwerpunkte, Massnahmen, Notizen, Klassenleitung und der
    ausgeteilte Zugang. Was der Zugehoerigkeit gehoert (Kartennummer,
    Reihenfolge in genau dieser Liste), bleibt an `students`.

    ACHTUNG, besonders schuetzenswert: `foerder`, `massnahmen` und `notizen`
    sind Daten nach DSGVO Art. 9. Sie duerfen NIE in Exporte oder
    Veroeffentlichungen gelangen — dieselbe Regel wie bisher an `students`,
    nur an einer Stelle statt an fuenf Kopien.
    """
    __tablename__ = "persons"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(EncStr("persons.name"))
    niveau: Mapped[str] = mapped_column(String(1), default="", server_default="")  # "E" | "G" | "F" (Foerder) | ""
    foerder: Mapped[Optional[list]] = mapped_column(EncJSON("persons.foerder"), nullable=True)
    massnahmen: Mapped[Optional[list]] = mapped_column(EncJSON("persons.massnahmen"), nullable=True)
    notizen: Mapped[str] = mapped_column(EncStr("persons.notizen"), default="", server_default="")
    klassenlehrer: Mapped[str] = mapped_column(EncStr("persons.klassenlehrer"), default="", server_default="")
    # Der ausgeteilte Zugang gehoert dem KIND, nicht einer seiner Listen: ein
    # Kind hat einen QR-Zettel, nicht drei.
    karten_token: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, unique=True, index=True)
    photo: Mapped[Optional[bytes]] = mapped_column(EncBytes("persons.photo"), nullable=True, deferred=True)
    photo_mime: Mapped[str] = mapped_column(String(120), default="", server_default="")
    photo_thumb: Mapped[Optional[bytes]] = mapped_column(EncBytes("persons.photo_thumb"), nullable=True, deferred=True)
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    @property
    def has_photo(self) -> bool:
        return bool(self.photo_mime)


class Student(Base):
    __tablename__ = "students"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Nummer der bedruckten ArUco-Karte — CardVote-Zubehoer in einer
    # Kerntabelle. Sie bleibt hier, weil sie die Person innerhalb der Klasse
    # identifiziert (Scans referenzieren sie), aber der Kern darf sie nicht als
    # eigenes Konzept behandeln: die Oberflaeche zeigt sie nur, wenn CardVote
    # aktiviert ist. Weitere Modulbegriffe gehoeren NICHT hierher, sondern in
    # eine Tabelle des jeweiligen Moduls.
    card_id: Mapped[int] = mapped_column(Integer)
    # Reihenfolge in JEDER Liste (Klasse, Notenbuch, Anwesenheit, Klassenarbeit,
    # Kartenfortschritt). Bewusst getrennt von card_id: die Kartennummer steht
    # auf einer gedruckten ArUco-Karte und wird von jedem Scan referenziert —
    # sie umzunummerieren, nur weil jemand die Liste sortieren will, ordnete
    # alte Scans dem falschen Kind zu. Sortiert wird nach position, dann
    # card_id: Bestandsdaten (alle position 0) bleiben damit unveraendert.
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    name: Mapped[str] = mapped_column(EncStr("students.name"))
    class_id: Mapped[int] = mapped_column(ForeignKey("school_classes.id", ondelete="CASCADE"))
    # Welche PERSON sitzt hier? Neu (siehe Person): die Zeile ist damit die
    # Zugehoerigkeit, nicht mehr das Kind selbst. Nullable, solange der Bestand
    # wandert — danach traegt jede Zeile eine Person.
    person_id: Mapped[Optional[int]] = mapped_column(ForeignKey("persons.id", ondelete="CASCADE"), nullable=True, index=True)
    # Zugehöriger Kurs (Lerngruppe der Klasse). Anwesenheit wird über den Kurs
    # geteilt: gleichnamige SuS der Fach-Klassen desselben Kurses gelten als
    # dieselbe Person. Karten/Noten bleiben pro Klasse (Student-Zeile).
    kurs_id: Mapped[Optional[int]] = mapped_column(ForeignKey("kurse.id", ondelete="SET NULL"), nullable=True, index=True)

    # ─── Angaben zur Person, nicht zu einem Modul ───
    # Der Kern haelt, was ueber die Lernenden bekannt ist; jedes Modul
    # entscheidet selbst, was es davon nutzt. Lernpfad differenziert damit
    # seine Lernleitern, CardVote ignoriert es heute — beides ist in Ordnung.
    #
    # ACHTUNG, besonders schuetzenswert: foerder und notizen sind Daten nach
    # DSGVO Art. 9 (Dyskalkulie, LRS, Sozial-Emotional, Nachteilsausgleiche).
    # Sie duerfen NIE in Marktplatz-Veroeffentlichungen oder in Exporte
    # gelangen, die zum Teilen gedacht sind. Wer hier ein Feld ergaenzt,
    # prueft zuerst jeden Export- und Veroeffentlichungspfad.
    niveau: Mapped[str] = mapped_column(String(1), default="", server_default="")  # "E" | "G" | "F" (Foerder) | ""
    foerder: Mapped[Optional[list]] = mapped_column(EncJSON("students.foerder"), nullable=True)
    # Foerdermassnahmen zu den Schwerpunkten: was fuer dieses Kind konkret gilt
    # (abweichende Lernziele, laengere Bearbeitungszeit, Vorlesen, …).
    # [{"art": "Zeitzuschlag", "detail": "+25 %", "arbeit": true}, …]
    # arbeit=true heisst: gilt in Klassenarbeiten — genau diese zeigt der
    # Kalender am Klassenarbeitstermin. Ebenfalls DSGVO Art. 9, siehe oben.
    massnahmen: Mapped[Optional[list]] = mapped_column(EncJSON("students.massnahmen"), nullable=True)
    notizen: Mapped[str] = mapped_column(EncStr("students.notizen"), default="", server_default="")
    # Einzigartiger Token fuer den kontenlosen Karten-Zugang (Bearer-Secret).
    karten_token: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, unique=True, index=True)
    # Klassenleitung des Kindes — am Schueler, nicht an der Klasse: ein Kurs
    # wie "Mathe 7.5" mischt Kinder aus mehreren Klassen mit je eigener
    # Klassenleitung. Freitext, weil Lehrkraefte keine Nuvora-Konten sind.
    klassenlehrer: Mapped[str] = mapped_column(EncStr("students.klassenlehrer"), default="", server_default="")
    # Optionales Foto der Person — personenbezogen, NIE in Export/Marktplatz. Blob
    # deferred (Listen laden es nicht); die mime-Spalte signalisiert, OB eins da ist.
    photo: Mapped[Optional[bytes]] = mapped_column(EncBytes("students.photo"), nullable=True, deferred=True)
    photo_mime: Mapped[str] = mapped_column(String(120), default="", server_default="")
    # Kleines Vorschaubild (256 px, JPEG) fuer Listen und den Sitzplan. Ein
    # Klassensatz waeren sonst 30 Handyfotos zu je mehreren MB — im Schulnetz
    # laedt das sichtbar lange. Wird beim Hochladen einmalig gebaut; das
    # Original bleibt unangetastet.
    photo_thumb: Mapped[Optional[bytes]] = mapped_column(EncBytes("students.photo_thumb"), nullable=True, deferred=True)

    school_class: Mapped[SchoolClass] = relationship(back_populates="students")

    @property
    def has_photo(self) -> bool:
        return bool(self.photo_mime)


class MarketplaceQuiz(Base):
    __tablename__ = "marketplace_quizzes"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Art des Inhalts: "cardvote_questionset" | "karten_deck" | "method".
    # Default = Quiz, damit Bestandszeilen ohne Migration gueltig bleiben.
    kind: Mapped[str] = mapped_column(String(30), default="cardvote_questionset", server_default="cardvote_questionset")
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(Text, default="")
    author_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    author_name: Mapped[str] = mapped_column(String(200), default="")
    payload: Mapped[dict] = mapped_column(JSON)  # Snapshot je nach kind
    question_count: Mapped[int] = mapped_column(Integer, default=0)  # Zahl der Elemente (Fragen/Karten)
    # Wie oft übernommen — Orientierung („beliebt?"). Steigt bei jeder Kopie.
    copies: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    ratings: Mapped[list["MarketplaceRating"]] = relationship(back_populates="quiz", cascade="all, delete-orphan")


class MarketplaceRating(Base):
    __tablename__ = "marketplace_ratings"

    id: Mapped[int] = mapped_column(primary_key=True)
    quiz_id: Mapped[int] = mapped_column(ForeignKey("marketplace_quizzes.id", ondelete="CASCADE"))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    stars: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    quiz: Mapped[MarketplaceQuiz] = relationship(back_populates="ratings")


# ─── Nuvora-Kern: Modulregister ───
# Module sind zuschaltbar. Der Kern besitzt Konten, Klassen und Schueler;
# Module arbeiten darauf, besitzen sie aber nicht. Welche Module eine Lehrkraft
# aktiviert hat, steht hier — eine Zeile pro aktiviertem Modul.
def _email_idx_pflegen(_mapper, _conn, ziel: "User") -> None:
    if ziel.email:
        ziel.email_idx = suchwert(ziel.email)


event.listen(User, "before_insert", _email_idx_pflegen)
event.listen(User, "before_update", _email_idx_pflegen)


class UserModule(Base):
    __tablename__ = "user_modules"
    __table_args__ = (UniqueConstraint("user_id", "module_key", name="uq_user_module"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    module_key: Mapped[str] = mapped_column(String(50))
    activated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Optionen dieses Moduls fuer diese Lehrkraft: {"segel": false}.
    #
    # WELCHE Optionen es gibt, steht wie das Modul selbst im Code (REGISTRY in
    # routers/modules.py) — hier steht nur, was jemand davon abweichend
    # eingestellt hat. Fehlt ein Schluessel, gilt die Voreinstellung aus der
    # REGISTRY; NULL heisst also „alles wie vorgesehen".
    #
    # Es sind ANZEIGE-Optionen, keine Schranke: sie blenden einen Teil des
    # Moduls aus, den diese Lehrkraft nicht braucht (nicht jede Schule arbeitet
    # mit SEGEL). Die Daten dahinter bleiben und die Endpunkte antworten
    # weiter — eine Schranke waere `modul_pflicht`, und die gehoert zum Modul,
    # nicht zu seinen Teilen.
    optionen: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


# ─── Nuvora-Kern: Themen ───
# Der gemeinsame Wortschatz beider Module. CardVote-Fragen und Lernpfad-Aufgaben
# zeigen auf dieselben Themen — nur dadurch laesst sich ein in CardVote schwach
# ausgefallenes Thema spaeter auf passende Lernpfad-Aufgaben abbilden.
#
# Hierarchie ueber parent_id (Lernpfad nutzt heute genau zwei Ebenen:
# Thema > Unterthema). Die Tiefe ist bewusst nicht erzwungen — der Kern gibt
# den Wortschatz vor, nicht die Fachdidaktik eines Moduls.
class Topic(Versioniert, Base):
    __tablename__ = "topics"
    __table_args__ = (
        UniqueConstraint("owner_id", "parent_id", "name", name="uq_topic_name_per_parent"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    parent_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("topics.id", ondelete="CASCADE"), nullable=True, index=True
    )
    owner_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True
    )
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # Weich geloescht (Papierkorb, 30 Tage). Beim Wiederherstellen kommen die
    # Unterthemen mit — und die Inhalte behalten waehrenddessen ihre topic_id,
    # sonst waere ein wiederhergestelltes Thema leer.
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    # Freie Notiz je Thema/Unterthema: Lernziele/Inhalt ("Was sollen die SuS hier
    # lernen?") zur Unterrichtsplanung. Rein für die Lehrkraft, kein Modul hängt daran.
    notes: Mapped[str] = mapped_column(Text, default="", server_default="")
    # Was vorher sitzen muss. Freitext und ausdruecklich KEIN Verweis auf andere
    # Themen: das meiste, was vorausgesetzt wird, hat gar kein eigenes Thema
    # („Kopfrechnen bis 100", Inhalte frueherer Jahre). Eine Auswahlliste haette
    # genau das nicht abbilden koennen.
    voraussetzungen: Mapped[str] = mapped_column(Text, default="", server_default="")
    # Dasselbe, nach Anspruch getrennt: was alle können müssen (G) und was im
    # E-Kurs dazukommt (z.B. Stufenwinkel erkennen vs. damit begründen). Am
    # THEMA und nicht in der Jahresplanung — der Inhalt gehört zum Thema, die
    # Planung ordnet ihn nur zeitlich ein.
    ziel_g: Mapped[str] = mapped_column(Text, default="", server_default="")
    ziel_e: Mapped[str] = mapped_column(Text, default="", server_default="")
    # Wozu gehoert das Thema — Fach und Jahrgangsstufe.
    #
    # Ohne diese beiden laesst sich nicht fragen „zeig mir die Themen dieses
    # Kurses": ein Kurs hiess bisher nur „Mathe 7.5", und aus einem Namen einen
    # Zusammenhang zu raten waere genau der Fehler, den die Themen-Taxonomie
    # vermeiden soll. Der Stoffverteilungsplan haengt daran.
    #
    # Fach ist FREITEXT mit Vorschlagsliste, kein Katalog: Schulformen und
    # Bundeslaender nennen Faecher verschieden, und eine feste Liste waere nach
    # einem Jahr falsch. Gepflegt wird beides am OBERTHEMA; Unterthemen erben es
    # (siehe `_erbt` in routers/topics.py) — sonst stuende dasselbe Fach an
    # fuenfzig Unterthemen und wich beim ersten Tippfehler ab.
    fach: Mapped[str] = mapped_column(String(60), default="", server_default="")
    # TEXT, nicht Zahl: „7/8" ist ein üblicher Jahrgang (Kombiklasse,
    # WP-Kurs über zwei Stufen), und eine Zahl kann das nicht abbilden.
    # Sortiert wird ohnehin nach Namen, gefiltert per Vergleich — beides
    # funktioniert mit Text.
    jahrgang: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    # Nummer im Lehrplan („1", „9.1") — Text aus demselben Grund wie der
    # Jahrgang. Stand vorher im Namen („2 IP-Adressen") und sortierte dort nur
    # zufaellig richtig; als eigenes Feld ordnet sie die Liste (Fach, Stufe,
    # Nummer) und erscheint in jeder Themen-Auswahl.
    nummer: Mapped[str] = mapped_column(String(20), default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    children: Mapped[list["Topic"]] = relationship(
        back_populates="parent", cascade="all, delete-orphan"
    )
    parent: Mapped[Optional["Topic"]] = relationship(back_populates="children", remote_side="Topic.id")


# ─── Modul Lernpfad ───
# Fachdaten des Moduls. Sie zeigen auf den Kern (owner_id, topic_id, class_id),
# besitzen aber nichts davon. Was hier NICHT steht, ist Absicht: Klassen,
# Schueler und Themen gehoeren dem Kern — Lernpfad brachte frueher eigene mit.
class Exercise(Versioniert, Base):
    """Eine Aufgabe. Frueher `aufgaben` in Lernpfads eigener SQLite-Datei."""
    __tablename__ = "exercises"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True
    )
    # Ersetzt Lernpfads freie Textfelder `thema`/`unterthema`: dieselbe
    # Taxonomie, auf die auch CardVote-Fragen zeigen. Erst dadurch findet ein
    # schwaches Testthema seine Uebungsaufgaben.
    topic_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("topics.id", ondelete="SET NULL"), nullable=True, index=True
    )

    # Anzeige-Code (#000001), lueckenfuellend je Lehrkraft vergeben — getrennt
    # von der DB-id, damit die Nummerierung bei 1 beginnt statt bei der
    # fortlaufenden Datenbank-id.
    code: Mapped[str] = mapped_column(String(20), default="", server_default="")
    kategorie: Mapped[str] = mapped_column(String(50), default="", server_default="")
    aufgabentext: Mapped[str] = mapped_column(Text, default="", server_default="")
    loesung: Mapped[str] = mapped_column(Text, default="", server_default="")
    operator: Mapped[str] = mapped_column(String(100), default="", server_default="")
    kompetenz: Mapped[str] = mapped_column(String(100), default="", server_default="")
    methode: Mapped[str] = mapped_column(String(100), default="", server_default="")
    # Sozialform der Aufgabe (Einzel-/Partner-/Gruppenarbeit …). Freitext/kurz.
    sozialform: Mapped[str] = mapped_column(String(50), default="", server_default="")
    unteraufgaben: Mapped[int] = mapped_column(Integer, default=1, server_default="1")

    quelle_typ: Mapped[str] = mapped_column(String(50), default="", server_default="")
    quelle_detail: Mapped[str] = mapped_column(String(255), default="", server_default="")
    # Verweis auf das, woraus die Aufgabe entstand (heute: die Klassenarbeit,
    # aus der eine Korrektur-/Wiederholungsaufgabe erzeugt wurde). BEWUSST OHNE
    # Fremdschluessel: der Lernpfad darf nicht am Modul Auswertung haengen
    # (Regel 3) — er zeigt nur hin, und wer das Ziel nicht hat, sieht keinen
    # Verweis statt einer kaputten Tabelle.
    quelle_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)

    lrs: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    lrs_text: Mapped[str] = mapped_column(Text, default="", server_default="")
    foerderschwerpunkte: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)
    latex: Mapped[str] = mapped_column(Text, default="", server_default="")

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Weich geloescht wie alles im Haus: eine Aufgabe steckt in Lernleitern und
    # auf ausgeteilten Blaettern. Hart geloescht war sie weg — und beim
    # Aufraeumen doppelter Importe gehen schnell hunderte auf einmal.
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True, index=True)


class LearningPath(Base):
    """Ein Lernpfad. Besteht aus mehreren Lernleitern (siehe LearningLadder) —
    das sind zwei Begriffe, nicht einer."""
    __tablename__ = "learning_paths"
    __table_args__ = (UniqueConstraint("owner_id", "name", name="uq_path_name_per_owner"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True
    )
    name: Mapped[str] = mapped_column(String(200))
    # Papierkorb: gesetzt = gelöscht, 30 Tage wiederherstellbar (Lernleitern bleiben).
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    ladders: Mapped[list["LearningLadder"]] = relationship(
        back_populates="path", cascade="all, delete-orphan", order_by="LearningLadder.position"
    )


class LearningLadder(Base):
    """Eine Lernleiter: eine Stufe eines Lernpfads — ein Thema, eine Klasse,
    und je Schueler eine eigene Aufgabenauswahl. Genau diese Auswahl ist die
    Differenzierung, um die es in dem Modul geht."""
    __tablename__ = "learning_ladders"

    id: Mapped[int] = mapped_column(primary_key=True)
    path_id: Mapped[int] = mapped_column(ForeignKey("learning_paths.id", ondelete="CASCADE"), index=True)
    # Zeigt auf die Klasse des Kerns. Frueher stand hier der Klassenname als
    # freier Text — ein Umbenennen der Klasse zerriss die Zuordnung.
    class_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("school_classes.id", ondelete="SET NULL"), nullable=True, index=True
    )
    # Eine Lernleiter wird einem KURS zugewiesen — dieselben Kinder bekommen in
    # Mathe andere Stufen als in Deutsch.
    kurs_id: Mapped[Optional[int]] = mapped_column(ForeignKey("kurse.id", ondelete="SET NULL"), nullable=True, index=True)
    # Das Thema der Stufe. Frueher thema/unterthema als Freitext.
    topic_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("topics.id", ondelete="SET NULL"), nullable=True, index=True
    )
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    notizen: Mapped[str] = mapped_column(EncStr("learning_ladders.notizen"), default="", server_default="")
    # Aufgaben je Schueler: [{"student_id": 12, "exercise_ids": [3, 7, 9]}, ...]
    # Bewusst JSON statt eigener Tabelle: die Liste wird immer als Ganzes
    # gelesen und geschrieben, nie einzeln abgefragt.
    assignments: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)
    config: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Soft-Delete: eine entfernte Lernleiter wandert in den Papierkorb (statt hart
    # geloescht zu werden) und ist wiederherstellbar.
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True, index=True)

    path: Mapped[LearningPath] = relationship(back_populates="ladders")


# ─── Modul Noten ───
# Eigenstaendig: es kommt ohne CardVote und ohne Lernpfad aus (Regel 3).
# Der Kern liefert Klassen und Schueler.
#
# Zwei Ebenen, wie ein Leistungskonzept: ABSCHNITTE (Klassenarbeit, Sonstige
# Mitarbeit) tragen die Gewichtung; darunter liegen SPALTEN (einzelne Arbeiten,
# Tests). Der Schnitt wird ueber die Abschnitte gewichtet; innerhalb eines
# Abschnitts zaehlen die Spalten gleich.
class GradeSection(Base):
    """Ein gewichteter Abschnitt, z.B. 'Klassenarbeiten' mit 50 %.
    Gewichte sind Fachkonferenz-Recht — das Werkzeug gibt keine vor."""
    __tablename__ = "grade_sections"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True
    )
    # Abschnitte gelten pro Kurs (Fach): dieselbe Klasse (SuS) wird in Mathe
    # anders bewertet als in Info. kurs_id NULL = Klasse ohne Kurs (Fallback).
    class_id: Mapped[int] = mapped_column(ForeignKey("school_classes.id", ondelete="CASCADE"), index=True)
    kurs_id: Mapped[Optional[int]] = mapped_column(ForeignKey("kurse.id", ondelete="CASCADE"), nullable=True, index=True)
    # Halbjahr: jedes Halbjahr ein eigenes Notenbuch (eigene Abschnitte, Gewichte,
    # Endnote). "1"/"2" heute; String laesst spaeter "2024/1" zu.
    term: Mapped[str] = mapped_column(String(8), default="1", server_default="1", index=True)
    name: Mapped[str] = mapped_column(String(120))
    weight: Mapped[int] = mapped_column(Integer, default=0, server_default="0")  # Prozent
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    categories: Mapped[list["GradeCategory"]] = relationship(
        back_populates="section", cascade="all, delete-orphan", order_by="GradeCategory.position"
    )


class GradeCategory(Base):
    """Eine Spalte innerhalb eines Abschnitts, z.B. eine einzelne
    Klassenarbeit. Traegt selbst KEIN Gewicht — das liegt am Abschnitt."""
    __tablename__ = "grade_categories"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True
    )
    class_id: Mapped[int] = mapped_column(ForeignKey("school_classes.id", ondelete="CASCADE"), index=True)
    # Zu welchem Abschnitt gehoert die Spalte? Nullable nur fuer Altdaten —
    # der Backfill beim Start haengt sie an einen Standard-Abschnitt.
    section_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("grade_sections.id", ondelete="CASCADE"), nullable=True, index=True
    )
    name: Mapped[str] = mapped_column(String(120))
    # Bleibt fuer Altdaten, wird aber nicht mehr zur Gewichtung genutzt.
    weight: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # Wurde die Spalte aus einer CardVote-Session uebernommen? Dann zeigt das
    # Notenbuch einen Link zur Auswertung. SET NULL: Session-Loeschung laesst die
    # Note bestehen (Regel 3 — kein Modul reisst das andere mit).
    source_session_id: Mapped[Optional[int]] = mapped_column(ForeignKey("sessions.id", ondelete="SET NULL"), nullable=True, index=True)
    # Herkunft der Spalte, damit das Notenbuch die Quelle kennzeichnet:
    # "cardvote" | "karten" | "codedetektiv" (leer = von Hand angelegt).
    source_kind: Mapped[str] = mapped_column(String(20), default="", server_default="")
    # Mit einer Klassenarbeit VERKNUEPFT statt einmal uebernommen: jedes
    # Speichern der Arbeit schreibt die Noten dieser Spalte neu (Notenbuch und
    # Klassenarbeit sind beide Teil des Moduls Auswertung). SET NULL: wird die
    # Arbeit geloescht, bleibt die Spalte als gewoehnliche stehen.
    source_work_id: Mapped[Optional[int]] = mapped_column(ForeignKey("work_analyses.id", ondelete="SET NULL"), nullable=True, index=True)
    # Thema der Spalte (z.B. eine Klassenarbeit deckt ein Thema ab). Optional,
    # SET NULL. Grundlage fuer den Nachholbedarf: schwache SuS -> Karten des
    # Themas wieder faellig setzen / Aufgaben vorschlagen.
    topic_id: Mapped[Optional[int]] = mapped_column(ForeignKey("topics.id", ondelete="SET NULL"), nullable=True, index=True)
    # Tag der Leistung (Klassenarbeit, Test). Eine EIGENSCHAFT der Spalte, kein
    # Namensbestandteil: frueher wurde das Datum in den Titel geschrieben, damit
    # war „Klassenarbeit 02.03.2026" eine Zeichenkette, die niemand sortieren
    # oder auswerten kann. Optional — nicht jede Spalte hat einen Termin.
    date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    # Freiwillige Abgabe (z. B. Raketenaufgaben): fehlt die Note, wird das Kind
    # in dieser Spalte nicht als „fehlt noch" hervorgehoben. Zaehlt sonst wie jede Note.
    optional: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    section: Mapped[Optional["GradeSection"]] = relationship(back_populates="categories")
    entries: Mapped[list["GradeEntry"]] = relationship(back_populates="category", cascade="all, delete-orphan")


class GradeEntry(Base):
    """Ein Eintrag zu einer Person: entweder eine Note oder eine Beobachtung.

    Beides bewusst in einer Tabelle, aber mit `kind` getrennt: eine Beobachtung
    ("hat geholfen") ist keine Note und darf nie in einen Schnitt gerechnet
    werden. Wer das vermischt, erzeugt Scheinobjektivitaet.
    """
    __tablename__ = "grade_entries"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Noten haengen IMMER an einer Spalte — sie sind der Inhalt einer Zelle.
    # Beobachtungen haengen an NICHTS davon: sie zaehlen nie in einen Schnitt,
    # also gibt es fuer sie auch keine Spalte, die man erst anlegen muesste
    # (das war eine Sackgasse: "hat heute geholfen" fiel an, lange bevor
    # irgendeine Bewertungsstruktur stand). Bei ihnen ist category_id NULL und
    # class_id/kurs_id/term sagen, wohin der Eintrag gehoert.
    category_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("grade_categories.id", ondelete="CASCADE"), nullable=True, index=True
    )
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"), index=True)
    # Nur bei spaltenlosen Beobachtungen gesetzt (sonst kommt beides ueber die
    # Spalte und ihren Abschnitt).
    class_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("school_classes.id", ondelete="CASCADE"), nullable=True, index=True
    )
    kurs_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("kurse.id", ondelete="CASCADE"), nullable=True, index=True
    )
    term: Mapped[str] = mapped_column(String(10), default="", server_default="")
    # "grade" = zaehlt in den Schnitt, "observation" = zaehlt nie.
    kind: Mapped[str] = mapped_column(String(20), default="grade", server_default="grade")
    # Note als Zahl (1.0–6.0, Tendenzen als .3/.7). Bei Beobachtungen leer.
    value: Mapped[Optional[float]] = mapped_column(EncFloat("grade_entries.value"), nullable=True)
    # Beobachtung: +1 positiv, -1 negativ, 0 neutral. Bei Noten leer.
    tendency: Mapped[Optional[int]] = mapped_column(EncInt("grade_entries.tendency"), nullable=True)
    note: Mapped[str] = mapped_column(EncStr("grade_entries.note"), default="", server_default="")
    # Datum der Stunde, nicht der Eingabe: nachtragen muss moeglich sein.
    date: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    category: Mapped[GradeCategory] = relationship(back_populates="entries")


class GradeOverride(Base):
    """Manuell gesetzte Note, die den errechneten Schnitt ersetzt.

    section_id gesetzt = Bereichsnote dieses Abschnitts; section_id NULL =
    Endnote. Die Note bleibt eine paedagogische Entscheidung — der Schnitt ist
    nur ein Vorschlag, den die Lehrkraft ueberschreiben und wieder loeschen darf.
    """
    __tablename__ = "grade_overrides"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True
    )
    class_id: Mapped[int] = mapped_column(ForeignKey("school_classes.id", ondelete="CASCADE"), index=True)
    # Endnote-Override (section_id NULL) haengt am Kurs (Fach) wie die Abschnitte.
    kurs_id: Mapped[Optional[int]] = mapped_column(ForeignKey("kurse.id", ondelete="CASCADE"), nullable=True, index=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"), index=True)
    # NULL = Endnote, sonst die Bereichsnote dieses Abschnitts.
    section_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("grade_sections.id", ondelete="CASCADE"), nullable=True, index=True
    )
    # Halbjahr der Endnote (nur relevant, wenn section_id NULL ist).
    term: Mapped[str] = mapped_column(String(8), default="1", server_default="1")
    value: Mapped[float] = mapped_column(EncFloat("grade_overrides.value"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class CalendarEntry(Versioniert, Base):
    """Unterrichtsplanung: ein Eintrag an einem Datum. Optional an eine Klasse
    und ein Thema geknuepft (Thema ON DELETE SET NULL — Regel 3)."""
    __tablename__ = "calendar_entries"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    class_id: Mapped[Optional[int]] = mapped_column(ForeignKey("school_classes.id", ondelete="CASCADE"), nullable=True, index=True)
    # Gewaehlter Kurs (Fach) — dieselbe Fach-Klasse kann in mehreren Kursen liegen;
    # ohne diesen Hinweis riete die Auswahl beim Bearbeiten den falschen Kurs.
    kurs_id: Mapped[Optional[int]] = mapped_column(ForeignKey("kurse.id", ondelete="SET NULL"), nullable=True, index=True)
    date: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    # Letzter Tag eines mehrtaegigen Termins (Schulfahrt, Projektwoche) —
    # INKLUSIV und leer bei allem Eintaegigen. Ein mehrtaegiger Termin ist
    # immer ganztaegig: eine Uhrzeit gilt fuer einen Tag, nicht fuer fuenf.
    end_date: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    title: Mapped[str] = mapped_column(EncStr("calendar_entries.title"), default="", server_default="")
    notes: Mapped[str] = mapped_column(EncStr("calendar_entries.notes"), default="", server_default="")
    topic_id: Mapped[Optional[int]] = mapped_column(ForeignKey("topics.id", ondelete="SET NULL"), nullable=True, index=True)
    # Optionaler Unterrichtseinstieg/Methode aus dem Modul Methoden (Regel 3:
    # ON DELETE SET NULL, der Eintrag bleibt ohne die Methode nutzbar).
    method_id: Mapped[Optional[int]] = mapped_column(ForeignKey("methods.id", ondelete="SET NULL"), nullable=True, index=True)
    # Aus welcher Stundenplan-Stunde der Eintrag stammt (1..n). Macht die Zuordnung
    # Tag+Stunde eindeutig, damit ein erneuter Klick auf dieselbe Stunde den
    # vorhandenen Eintrag bearbeitet statt einen zweiten anzulegen.
    period: Mapped[Optional[int]] = mapped_column(nullable=True)
    # Optionale freie Uhrzeit ("HH:MM"), unabhaengig vom Stundenplan. Gesetzt =
    # getakteter Termin (hat Vorrang vor der period-Uhrzeit im ICS/Tagesplan).
    start_time: Mapped[str] = mapped_column(String(5), default="", server_default="")
    end_time: Mapped[str] = mapped_column(String(5), default="", server_default="")
    # Die UID, unter der ein CalDAV-Client (Apple, Outlook) diesen Termin
    # kennt. Leer bei allem, was in Nuvora entstanden ist — dort wird sie aus
    # der ID abgeleitet. Sie muss gespeichert werden, weil der Client die
    # Ressource unter SEINER UID anlegt und spaeter unter derselben aendert;
    # eine abgeleitete UID zurueckzugeben hiesse, dass Apple den Termin beim
    # naechsten Abgleich als zweiten, fremden Termin ansieht.
    caldav_uid: Mapped[Optional[str]] = mapped_column(String(200), nullable=True, index=True)
    # Ort des Termins (Raum, Adresse). Kommt aus dem Handykalender und geht
    # dorthin zurueck — Apple und Outlook fuehren das Feld, Nuvora fuehrte es
    # bisher nicht, und beim ersten Abgleich war es weg.
    location: Mapped[str] = mapped_column(String(200), default="", server_default="")
    # Wiederholung als RRULE (FREQ/INTERVAL/COUNT/UNTIL/BYDAY), leer = einmalig.
    # Eine Serie ist EIN Datensatz plus Regel, nicht hundert Zeilen: der
    # Wochenrhythmus ist eine Entscheidung, und wer ihn aendert, will ihn an
    # einer Stelle aendern. Die Termine daraus rechnet `_expand_rrule` — dieselbe
    # Funktion, die schon die fremden Kalender aufzaehlt.
    rrule: Mapped[str] = mapped_column(String(200), default="", server_default="")
    # Ausgenommene Tage der Serie als ["YYYYMMDD", …] (EXDATE). Ein einzelner
    # Termin, den jemand geloescht oder aus der Serie geloest hat.
    exdate: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)
    # Verlaufsplan: einfache Phasenliste [{phase, dauer, text}] für die Stunde.
    verlaufsplan: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)
    # Weitere Themen der Stunde (neben `topic_id`, dem ersten): ohne FK wie bei
    # exam_dates.topic_ids — der Kalender besitzt keine Taxonomie, er zeigt hin.
    topic_ids: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)
    # Verknuepfte Modul-Objekte (Regel 3: alle optional, ON DELETE SET NULL —
    # der Eintrag bleibt ohne das jeweilige Modul voll nutzbar). CardVote-Quiz,
    # Karten-Deck (wird am Kalendertag freigeschaltet), Lernpfad-Lernleiter.
    cardvote_set_id: Mapped[Optional[int]] = mapped_column(ForeignKey("question_sets.id", ondelete="SET NULL"), nullable=True, index=True)
    karten_deck_id: Mapped[Optional[int]] = mapped_column(ForeignKey("card_decks.id", ondelete="SET NULL"), nullable=True, index=True)
    # Weitere Stapel der Stunde neben `karten_deck_id` — ohne FK (Verweise, wie bei topic_ids).
    karten_deck_ids: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)
    lernpfad_ladder_id: Mapped[Optional[int]] = mapped_column(ForeignKey("learning_ladders.id", ondelete="SET NULL"), nullable=True, index=True)
    # Code-Detektiv-Rätsel per stabiler client_id (kein FK, App-eigener ID-Raum).
    codedetektiv_puzzle: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Attendance(Base):
    """Modul Anwesenheit: ein Status je (Schueler, Datum, Stunde). Schueler
    bleiben im Kern (Regel 3). status: da | fehlt | spaet | entsch. period NULL =
    ganzer Tag; je Stunde eine Zeile, damit sich Stunden unterscheiden."""
    __tablename__ = "attendance"
    __table_args__ = (UniqueConstraint("student_id", "date", "period", name="uq_attendance_student_date_period"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    class_id: Mapped[int] = mapped_column(ForeignKey("school_classes.id", ondelete="CASCADE"), index=True)
    # Anwesenheit gilt dem KURS: „wer fehlt in Mathe?" — dieselbe Person
    # sitzt in mehreren Kursen, und ihr Fehlen ist je Kurs verschieden.
    kurs_id: Mapped[Optional[int]] = mapped_column(ForeignKey("kurse.id", ondelete="SET NULL"), nullable=True, index=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"), index=True)
    date: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    status: Mapped[str] = mapped_column(String(10), default="da", server_default="da")
    note: Mapped[str] = mapped_column(EncStr("attendance.note"), default="", server_default="")
    # Optional: auf welche Stunde (Stundenplan-Period) sich der Fehltag bezieht.
    # 0/NULL = ganzer Tag. Ein Datensatz je (Schueler, Datum).
    period: Mapped[Optional[int]] = mapped_column(nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class CodePuzzle(Base):
    """Modul Code-Detektiv: ein Rätsel serverseitig, damit es themen-getaggt und
    im Kalender planbar ist. `client_id` ist die stabile ID der App; `payload`
    hält das ganze Rätselobjekt. topic_id ON DELETE SET NULL (Regel 3)."""
    __tablename__ = "code_puzzles"
    __table_args__ = (UniqueConstraint("owner_id", "client_id", name="uq_codepuzzle_owner_client"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    client_id: Mapped[str] = mapped_column(String(64), index=True)
    title: Mapped[str] = mapped_column(String(200), default="", server_default="")
    topic_id: Mapped[Optional[int]] = mapped_column(ForeignKey("topics.id", ondelete="SET NULL"), nullable=True, index=True)
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class CodeSession(Base):
    """Modul Code-Detektiv: eine Klassen-Session serverseitig, damit Schueler von
    eigenen Geraeten per Code beitreten koennen (oeffentlich, ohne Login). Die
    gewaehlten Raetsel werden als Schnappschuss eingebettet (auch Beispiel-Raetsel,
    die sonst nur im Browser liegen). players/results als JSON-Listen."""
    __tablename__ = "code_sessions"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    code: Mapped[str] = mapped_column(String(8), unique=True, index=True)
    puzzles: Mapped[list] = mapped_column(JSON, default=list)   # Schnappschuss der Raetselobjekte
    players: Mapped[list] = mapped_column(EncJSON("code_sessions.players"), default=list)   # [{name, joinedAt}]
    results: Mapped[list] = mapped_column(EncJSON("code_sessions.results"), default=list)   # [{playerName,puzzleId,solved,attempts,time}]
    started: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    ended: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    # WANN beendet: die Aufraeumung loescht eine beendete Sitzung nach einem Tag.
    # Ohne diesen Zeitpunkt lief die Frist ab dem Anlegen — eine am Montag
    # vorbereitete und am Mittwoch gespielte Runde war binnen einer Stunde weg,
    # bevor die Lehrkraft ihr Ergebnis als Notenspalte uebernehmen konnte.
    ended_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    current_index: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    started_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    round_started_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class ZufallDraw(Base):
    """Modul Zufallsschüler: wann eine Person zuletzt gezogen wurde. Nur das
    letzte Datum je Schüler (Regel 3: Schüler im Kern). Grundlage für faire
    Gewichtung (lange nicht dran = höheres Gewicht) und „nicht zweimal am
    Stück"."""
    __tablename__ = "zufall_draws"
    __table_args__ = (UniqueConstraint("owner_id", "student_id", name="uq_zufall_owner_student"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    class_id: Mapped[int] = mapped_column(ForeignKey("school_classes.id", ondelete="CASCADE"), index=True)
    # Wer zuletzt dran war, ist eine Frage des Unterrichts — je Kurs.
    kurs_id: Mapped[Optional[int]] = mapped_column(ForeignKey("kurse.id", ondelete="SET NULL"), nullable=True, index=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"), index=True)
    count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    drawn_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), server_default=func.now())


class SeatingPlan(Base):
    """Modul Sitzplan: ein Rasterlayout je Klasse. `data` haelt Spaltenzahl und
    die Zellenbelegung (Schueler-IDs) als JSON — Schueler bleiben im Kern, hier
    liegen nur ihre Positionen (Regel 3)."""
    __tablename__ = "seating_plans"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    class_id: Mapped[int] = mapped_column(ForeignKey("school_classes.id", ondelete="CASCADE"), index=True)
    # Sitzplan haengt am Kurs (Fach): dieselbe Klasse sitzt in Mathe anders als
    # in Info. kurs_id NULL = Klasse ohne Kurs (Fallback auf class_id).
    kurs_id: Mapped[Optional[int]] = mapped_column(ForeignKey("kurse.id", ondelete="CASCADE"), nullable=True, index=True)
    # Mehrere Plaene je Kurs (Klassenraum, Computerraum …): der Name unterscheidet sie. Leer = der erste/alte Plan.
    name: Mapped[str] = mapped_column(EncStr("seating_plans.name"), default="", server_default="")
    data: Mapped[dict] = mapped_column(EncJSON("seating_plans.data"), default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class OrgaItem(Base):
    """Modul Orga: ein Sammel-/Orga-Punkt je Klasse (z.B. „Unterschrift KA1").
    `done` hält die Schueler-IDs, die erledigt sind (JSON-Liste). Schueler
    bleiben im Kern (Regel 3)."""
    __tablename__ = "orga_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    class_id: Mapped[int] = mapped_column(ForeignKey("school_classes.id", ondelete="CASCADE"), index=True)
    # Checkliste hängt am Kurs (Fach). NULL = Klasse ohne Kurs (Fallback).
    kurs_id: Mapped[Optional[int]] = mapped_column(ForeignKey("kurse.id", ondelete="CASCADE"), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(160), default="", server_default="")
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    done: Mapped[list] = mapped_column(JSON, default=list)
    # Wann abgehakt: {student_id: "JJJJ-MM-TT"} (Schultag). Neben `done`, nicht statt: der Bestand kennt nur
    # die Liste, und ein Haken ohne Datum ist weiter ein Haken.
    done_at: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True, default=dict)
    # Notiz je Kind: {student_id: Text}. Freitext ueber ein Kind, deshalb verschluesselt.
    notizen: Mapped[Optional[dict]] = mapped_column(EncJSON("orga_items.notizen"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class MaterialItem(Base):
    """Modul Material-Ausleihe: ein Gegenstand, den die Lehrkraft verleiht."""
    __tablename__ = "material_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(160), default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    loans: Mapped[list["MaterialLoan"]] = relationship(back_populates="item", cascade="all, delete-orphan")


class MaterialLoan(Base):
    """Eine Ausleihe: Gegenstand an eine Person (Kern-Schueler oder Freitext).
    returned_at NULL = noch offen. student_id ON DELETE SET NULL (Regel 3)."""
    __tablename__ = "material_loans"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    item_id: Mapped[int] = mapped_column(ForeignKey("material_items.id", ondelete="CASCADE"), index=True)
    student_id: Mapped[Optional[int]] = mapped_column(ForeignKey("students.id", ondelete="SET NULL"), nullable=True)
    borrower: Mapped[str] = mapped_column(EncStr("material_loans.borrower"), default="", server_default="")  # Anzeigename
    out_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    returned_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    item: Mapped[MaterialItem] = relationship(back_populates="loans")


class ExamDate(Base):
    """Geplante Klassenarbeit (Kalender-Modul): ein Datum + Titel je Kurs/Klasse.
    Die Übersicht zählt daraus die bis dahin verbleibenden Stundenplan-Stunden
    (abzüglich freier Tage). Reine Planung, hängt an keinem anderen Modul."""
    __tablename__ = "exam_dates"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    class_id: Mapped[Optional[int]] = mapped_column(ForeignKey("school_classes.id", ondelete="CASCADE"), nullable=True, index=True)
    kurs_id: Mapped[Optional[int]] = mapped_column(ForeignKey("kurse.id", ondelete="SET NULL"), nullable=True, index=True)
    date: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    title: Mapped[str] = mapped_column(EncStr("exam_dates.title"), default="", server_default="")
    # Optional an eine Stunde des Tages gebunden (Stundennummer). NULL = ganztägig.
    period: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    # Freie Notiz zum Termin ("Zweitkorrektur bis Freitag", "Ersatztermin für
    # Lena"). Der Titel ist die Bezeichnung der Arbeit und bleibt kurz; alles,
    # was man sich zum Termin merkt, hat sonst keinen Ort.
    notiz: Mapped[str] = mapped_column(EncStr("exam_dates.notiz"), default="", server_default="")
    # Findet die Arbeit STATT des Unterrichts statt? Der Ausfall selbst ist und
    # bleibt ein `SlotCancellation` (eine Bauform fuer „entfaellt"); hier steht
    # nur die ENTSCHEIDUNG, damit die Maske sie beim naechsten Oeffnen zeigt.
    ersetzt_stunde: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    # Worueber geschrieben wird: Themen aus dem KERN. Eine Arbeit prueft meist
    # mehrere Unterthemen, deshalb eine Liste von topic_id.
    #
    # Bewusst JSON und kein Fremdschluessel: eine Verknuepfungstabelle waere die
    # dritte Stelle, an der Themen haengen, und der Kalender BESITZT hier nichts
    # — er zeigt nur hin. Wird ein Thema geloescht, bleibt die Nummer stehen und
    # faellt beim Lesen heraus (wie bei den Fehlerarten der Klassenarbeit):
    # sonst muesste jedes Loeschen im Kern in die Termine des Kalenders greifen.
    topic_ids: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)
    # Automatisch erzeugter Kalendereintrag zu diesem Termin (ganztägig oder an period).
    entry_id: Mapped[Optional[int]] = mapped_column(ForeignKey("calendar_entries.id", ondelete="SET NULL"), nullable=True, index=True)
    # Optionale Brücke zum Modul „Klassenarbeit auswerten": bei aktivem Modul wird
    # zum Termin automatisch eine (leere) Auswertung angelegt. SET NULL, damit das
    # Löschen der Auswertung den Termin nicht mitreißt (Regel 3: nur Zusatz).
    work_id: Mapped[Optional[int]] = mapped_column(ForeignKey("work_analyses.id", ondelete="SET NULL"), nullable=True, index=True)


class CaldavToken(Base):
    """Ein Geraete-Passwort fuer den CalDAV-Zugang.

    Warum nicht das Kontopasswort: Apple und Outlook speichern die Zugangsdaten
    dauerhaft im Geraet und schicken sie bei JEDEM Abgleich mit — alle paar
    Minuten, jahrelang, auf einem Handy, das verloren gehen kann. Wer dort sein
    Nuvora-Passwort hinterlegt, hat es an einer Stelle liegen, die er nicht
    mehr ueberblickt. Ein eigenes Passwort je Geraet laesst sich einzeln
    zuruecknehmen, ohne dass jemand sein Konto umstellen muss.

    Gespeichert wird nur der Hash (dasselbe PBKDF2 wie beim Kontopasswort). Den
    Klartext sieht die Lehrkraft genau einmal, beim Anlegen — ein Passwort, das
    sich nachtraeglich auslesen laesst, ist keins.

    `last_used_at` ist kein Schmuck: erst daran sieht man, welches der vier
    Eintraege das alte iPad war, bevor man es loescht.
    """
    __tablename__ = "caldav_tokens"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(80), default="", server_default="")
    token_hash: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_used_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class CalendarBreak(Base):
    """Unterrichtsfreier Zeitraum (Ferien, beweglicher Feiertag). An Tagen
    innerhalb des Zeitraums zeigt der Kalender weder Stundenplan-Vorlagen noch
    Eintraege — sie bleiben in der DB, sind aber ausgeblendet."""
    __tablename__ = "calendar_breaks"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    start_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    end_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    label: Mapped[str] = mapped_column(String(120), default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Method(Base):
    """Modul Einstiege: eine Idee fuer den Unterrichtseinstieg — Kurzbeschreibung
    (Idee), Ablauf mit Material, Materialliste und ungefaehre Dauer.
    (Tabellenname bleibt "methods"; kind/phase bleiben als Altspalten erhalten.)"""
    __tablename__ = "methods"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(20), default="einstieg", server_default="einstieg")  # Altspalte
    title: Mapped[str] = mapped_column(String(200), default="", server_default="")
    description: Mapped[str] = mapped_column(Text, default="", server_default="")  # die Idee als Text
    ablauf: Mapped[str] = mapped_column(Text, default="", server_default="")       # Ablauf mit Material
    material: Mapped[str] = mapped_column(Text, default="", server_default="")     # Materialliste
    dauer: Mapped[Optional[int]] = mapped_column(nullable=True)                    # ca. Dauer in Minuten
    phase: Mapped[str] = mapped_column(String(40), default="", server_default="")  # Altspalte
    # Optionale Themen-Bindung (Kern-Taxonomie), damit ein schwaches Thema einen
    # passenden Einstieg vorschlagen kann. ON DELETE SET NULL (Regel 3).
    topic_id: Mapped[Optional[int]] = mapped_column(ForeignKey("topics.id", ondelete="SET NULL"), nullable=True, index=True)
    # Ordner (wie CardVote/Karten). NULL = Wurzel. ON DELETE SET NULL: löscht man
    # einen Ordner, wandern seine Einstiege in die Wurzel statt mitzusterben.
    folder_id: Mapped[Optional[int]] = mapped_column(ForeignKey("method_folders.id", ondelete="SET NULL"), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class MethodFolder(Base):
    """Ordner für Einstiege — nur der Lehrkraft zugeordnet (Einstiege sind global,
    nicht pro Klasse). Verschachtelbar über parent_id."""
    __tablename__ = "method_folders"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    parent_id: Mapped[Optional[int]] = mapped_column(ForeignKey("method_folders.id", ondelete="CASCADE"), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(120), default="", server_default="")


class TimetableSlot(Base):
    """Modul Kalender: eine Stunde im wiederkehrenden Wochen-Stundenplan.
    Keyed ueber Wochentag (0=Mo .. 6=So) + Stundennummer. Klasse und Thema
    kommen aus dem Kern (Thema ON DELETE SET NULL — Regel 3); title ist freies
    Eintragen, wenn keine Klasse/kein Thema passt."""
    __tablename__ = "timetable_slots"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    weekday: Mapped[int] = mapped_column(Integer)  # 0 = Montag
    period: Mapped[int] = mapped_column(Integer)    # 1-basiert
    class_id: Mapped[Optional[int]] = mapped_column(ForeignKey("school_classes.id", ondelete="CASCADE"), nullable=True, index=True)
    # Der gewaehlte Kurs (Fach) — die Anzeige denkt in Kursen. class_id bleibt fuer
    # den Inhalt (eine Fach-Klasse), kurs_id haelt fest, WELCHER Kurs gemeint war
    # (eine Klasse kann in mehreren Kursen liegen — sonst raet die Anzeige).
    kurs_id: Mapped[Optional[int]] = mapped_column(ForeignKey("kurse.id", ondelete="SET NULL"), nullable=True, index=True)
    title: Mapped[str] = mapped_column(EncStr("timetable_slots.title"), default="", server_default="")
    topic_id: Mapped[Optional[int]] = mapped_column(ForeignKey("topics.id", ondelete="SET NULL"), nullable=True, index=True)
    # Raum NUR fuer diese eine Stunde. Leer heisst „der Raum des Kurses"
    # (kurse.raum) — der Normalfall ist ein Stammraum, die Ausnahme die eine
    # Doppelstunde im Computerraum. Beides nebeneinander, weil sonst entweder
    # jede Stunde einzeln gepflegt werden muesste oder die Ausnahme gar nicht
    # eintragbar waere.
    raum: Mapped[str] = mapped_column(String(60), default="", server_default="")
    # Gültigkeitszeitraum: Änderungen am Stundenplan wirken ab HEUTE, die
    # Vergangenheit bleibt unverändert. Beim Ändern wird die alte Version bis
    # gestern begrenzt (valid_to) und eine neue ab heute angelegt (valid_from).
    # NULL = offen (valid_from: seit jeher, valid_to: noch aktiv).
    valid_from: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    valid_to: Mapped[Optional[date]] = mapped_column(Date, nullable=True)


class SlotCancellation(Base):
    """Eine einzelne Stundenplan-Stunde entfällt an EINEM Tag (Datum + Stunde).
    Die wiederkehrende Vorlage bleibt; nur diese Ausnahme blendet sie aus."""
    __tablename__ = "slot_cancellations"
    __table_args__ = (UniqueConstraint("owner_id", "date", "period", name="uq_slotcancel"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    date: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    period: Mapped[int] = mapped_column(Integer)


class ExternalEventArchive(Base):
    """Vergangene Termine aus abonnierten Kalendern — eine read-only-Kopie.

    Ein fremder Feed liefert oft nur ein paar Wochen Vergangenheit, und
    `externe_ereignisse` zeigt ohnehin nur 60 Tage zurueck. Damit „was war am
    14. Maerz vor drei Jahren?" beantwortbar bleibt, wird jeder Termin, dessen
    Tag vorbei ist, hier festgehalten (mindestens 5 Jahre, geraeumt ab 6).

    Die Abo-Adresse steht NICHT im Klartext hier: sie ist ein Geheimnis (wer sie
    kennt, liest den Kalender). `cal_hash` genuegt, um die Zeile ihrem Kalender
    zuzuordnen; Name und Farbe werden fuer die Anzeige mitgemerkt, damit ein
    abgemeldeter Kalender noch erkennbar ist."""
    __tablename__ = "external_event_archive"
    __table_args__ = (UniqueConstraint("owner_id", "schluessel", name="uq_ext_archiv"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    # "uid|YYYY-MM-DD" — derselbe Schluessel wie beim Ausblenden.
    schluessel: Mapped[str] = mapped_column(String(260))
    uid: Mapped[str] = mapped_column(String(210), default="", server_default="")
    cal_hash: Mapped[str] = mapped_column(String(32), default="", server_default="", index=True)
    cal_name: Mapped[str] = mapped_column(String(60), default="", server_default="")
    color: Mapped[str] = mapped_column(String(9), default="", server_default="")
    date: Mapped[PyDate] = mapped_column(Date, index=True)
    start_date: Mapped[Optional[PyDate]] = mapped_column(Date, nullable=True)
    end_date: Mapped[Optional[PyDate]] = mapped_column(Date, nullable=True)
    time: Mapped[str] = mapped_column(String(5), default="", server_default="")
    endtime: Mapped[str] = mapped_column(String(5), default="", server_default="")
    title: Mapped[str] = mapped_column(EncStr("external_event_archive.title"), default="", server_default="")
    location: Mapped[str] = mapped_column(EncStr("external_event_archive.location"), default="", server_default="")
    description: Mapped[str] = mapped_column(EncStr("external_event_archive.description"), default="", server_default="")
    # Fingerabdruck des Inhalts: nur Geaendertes wird neu geschrieben.
    sig: Mapped[str] = mapped_column(String(32), default="", server_default="")
    archived_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class QuartalDivider(Base):
    """ALTBESTAND: Quartalsstrich NACH einer Spalte der Notentabelle. Wird beim Start einmalig in ein
    `QuartalDatum` umgewandelt und gelöscht (`app/quartal.py`); neue Zeilen entstehen hier nicht mehr."""
    __tablename__ = "quartal_dividers"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    class_id: Mapped[int] = mapped_column(ForeignKey("school_classes.id", ondelete="CASCADE"), index=True)
    # Der Quartalsschnitt gehoert zum Notenbuch, und das ist je Kurs.
    kurs_id: Mapped[Optional[int]] = mapped_column(ForeignKey("kurse.id", ondelete="SET NULL"), nullable=True, index=True)
    term: Mapped[str] = mapped_column(String(8), default="1", server_default="1")
    after_category_id: Mapped[int] = mapped_column(ForeignKey("grade_categories.id", ondelete="CASCADE"), index=True)


class QuartalDatum(Base):
    """Quartalsstrich im Verlauf der Gesamtnoten — an einem DATUM. Mehrere je Klasse/Kurs+Halbjahr moeglich,
    rein visuell. (Der Verlauf ordnet nach Zeit; ein Strich „nach Spalte X" sagte dort nichts.)"""
    __tablename__ = "quartal_daten"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    class_id: Mapped[int] = mapped_column(ForeignKey("school_classes.id", ondelete="CASCADE"), index=True)
    kurs_id: Mapped[Optional[int]] = mapped_column(ForeignKey("kurse.id", ondelete="SET NULL"), nullable=True, index=True)
    term: Mapped[str] = mapped_column(String(8), default="1", server_default="1")
    datum: Mapped[date] = mapped_column(Date)


# ─── Nuvora-Kern: Wochenplanung ───
# Verbindet, was die Module tun: eine Woche hat 1–3 Themenbloecke (aus der
# Taxonomie) und am Ende einen Test ueber diese Themen. Kern, kein Modul —
# sie setzt keins voraus (Regel 3): Themen liegen im Kern, der Test ist ein
# Marker, den CardVote spaeter fuellen kann.
class PlanWeek(Base):
    __tablename__ = "plan_weeks"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True
    )
    class_id: Mapped[int] = mapped_column(ForeignKey("school_classes.id", ondelete="CASCADE"), index=True)
    # Wochenplanung gehoert zum Kurs (Fach), nicht zur Personenliste.
    kurs_id: Mapped[Optional[int]] = mapped_column(ForeignKey("kurse.id", ondelete="SET NULL"), nullable=True, index=True)
    # Freie Beschriftung, z.B. "Woche 12" oder "17.–21. März".
    label: Mapped[str] = mapped_column(String(120), default="", server_default="")
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    notiz: Mapped[str] = mapped_column(EncStr("plan_weeks.notiz"), default="", server_default="")
    # Test am Ende der Woche geschrieben? Spaeter kann CardVote das fuellen.
    test_done: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    blocks: Mapped[list["PlanBlock"]] = relationship(
        back_populates="week", cascade="all, delete-orphan", order_by="PlanBlock.position"
    )


class PlanBlock(Base):
    """Ein Themenblock einer Woche — Verweis auf ein Kern-Thema."""
    __tablename__ = "plan_blocks"

    id: Mapped[int] = mapped_column(primary_key=True)
    week_id: Mapped[int] = mapped_column(ForeignKey("plan_weeks.id", ondelete="CASCADE"), index=True)
    topic_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("topics.id", ondelete="SET NULL"), nullable=True, index=True
    )
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")

    week: Mapped[PlanWeek] = relationship(back_populates="blocks")


# ─── Modul Karten (Karteikarten, Spaced Repetition) ───
# Eigenstaendig (Regel 3). Kein Schueler-Login: Zugriff ueber einen
# einzigartigen Token pro Schueler (wie die gedruckte CardVote-Karte). Der
# Token IST die Identitaet — Bearer-Secret, muss unratbar sein.
class CardDeck(Versioniert, Base):
    """Ein Kartenstapel in der Sammlung der Lehrkraft.

    Umgedrehte Zuordnung: der Stapel gehoert nicht mehr EINER Klasse, sondern
    liegt in der Sammlung (Ordner) und wird EINEM ODER MEHREREN KURSEN
    zugewiesen (card_deck_kurse). class_id/kurs_id bleiben als HERKUNFT stehen —
    sie werden nicht mehr gesetzt, wenn ein Stapel in der Sammlung entsteht, und
    sind fuer Bestandsstapel der Weg, aus dem die einmalige Uebernahme ihre
    Zuweisung errechnet hat.
    """
    __tablename__ = "card_decks"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    # Nullable, seit ein Stapel ohne Klasse in der Sammlung entstehen kann.
    # Bestand behaelt seine Herkunftsklasse; geloescht wird sie nie.
    class_id: Mapped[Optional[int]] = mapped_column(ForeignKey("school_classes.id", ondelete="CASCADE"), nullable=True, index=True)
    # Herkunft: bis zur Sammlung hing der Stapel an genau einem Kurs. Die
    # Zuweisung steht jetzt in card_deck_kurse (mehrere moeglich).
    kurs_id: Mapped[Optional[int]] = mapped_column(ForeignKey("kurse.id", ondelete="SET NULL"), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(120), default="", server_default="")
    # Reihenfolge beim Lernen: aus = die Reihenfolge des Stapels (so gedacht,
    # so gebaut), an = je Sitzung gemischt. Gemischt gehoert dem STAPEL, nicht
    # dem Kind: „Vokabeln in beliebiger Folge" ist eine Entscheidung ueber den
    # Stoff, und ein Kind soll sie nicht umgehen koennen.
    mischen: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    # Niveau-Stapel: "E"/"G" nur fuer Schueler des jeweiligen Niveaus, "" fuer
    # alle. So teilt eine Stunde automatisch getrennte Kartensaetze aus.
    niveau: Mapped[str] = mapped_column(String(1), default="", server_default="")
    # Schaltet die E/G-Unterscheidung JE KARTE ein — dasselbe Gegenstueck wie
    # `question_sets.niveau_aktiv` bei CardVote. Aus (Voreinstellung) heisst:
    # `cards.niveau` spielt keine Rolle, alle sehen alle Karten des Stapels. An
    # heisst: neue Karten sind Grundstoff (G) und der Filter greift.
    niveau_aktiv: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    # Optionale Bindung an ein Kern-Thema (oder NULL = freie Karten). Kalender-
    # Eintraege mit demselben Thema rollen den Stapel automatisch aus.
    topic_id: Mapped[Optional[int]] = mapped_column(ForeignKey("topics.id", ondelete="SET NULL"), nullable=True, index=True)
    # Optionaler Ordner (wie bei CardVote) zum Gruppieren der Stapel. NULL = Wurzel.
    folder_id: Mapped[Optional[int]] = mapped_column(ForeignKey("card_folders.id", ondelete="SET NULL"), nullable=True, index=True)
    # Reihenfolge innerhalb der Klasse/des Ordners (Drag & Drop sortierbar).
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Papierkorb: gesetzt = gelöscht, 30 Tage wiederherstellbar (Karten-Fortschritt bleibt).
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    # Ausrollen: NULL = Entwurf, fuer SuS unsichtbar. Gesetzt = ab diesem
    # Zeitpunkt faellig (jetzt = sofort, Zukunft = geplant).
    released_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    cards: Mapped[list["Card"]] = relationship(back_populates="deck", cascade="all, delete-orphan", order_by="Card.position")


class CardDeckKurs(Base):
    """Zuweisung eines Kartenstapels an einen Kurs (many-to-many).

    Die Sammlung gehoert der Lehrkraft, ausgerollt wird je Kurs: derselbe Stapel
    kann in mehreren Kursen gelten, und ein Stapel ohne Zeile hier ist fuer
    niemanden ausgerollt. Beide Seiten CASCADE — eine Zuweisung ohne Stapel oder
    ohne Kurs waere Datenmuell, an dem die Sichtbarkeit haengt.
    """
    __tablename__ = "card_deck_kurse"
    __table_args__ = (UniqueConstraint("deck_id", "kurs_id", name="uq_card_deck_kurs"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    deck_id: Mapped[int] = mapped_column(ForeignKey("card_decks.id", ondelete="CASCADE"), index=True)
    kurs_id: Mapped[int] = mapped_column(ForeignKey("kurse.id", ondelete="CASCADE"), index=True)


class CardFolder(Base):
    """Ordner zum Gruppieren von Kartenstapeln (wie CardVote-Ordner) — seit der
    Sammlung je LEHRKRAFT, nicht mehr je Klasse. Verschachtelt über parent_id.
    Löschen eines Ordners kaskadiert zu Unterordnern; die Stapel darin wandern in
    die Wurzel (deck.folder_id SET NULL)."""
    __tablename__ = "card_folders"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    # Herkunft wie beim Stapel: nullable, seit Ordner in der Sammlung entstehen.
    class_id: Mapped[Optional[int]] = mapped_column(ForeignKey("school_classes.id", ondelete="CASCADE"), nullable=True, index=True)
    kurs_id: Mapped[Optional[int]] = mapped_column(ForeignKey("kurse.id", ondelete="SET NULL"), nullable=True, index=True)
    parent_id: Mapped[Optional[int]] = mapped_column(ForeignKey("card_folders.id", ondelete="CASCADE"), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(120), default="", server_default="")


class Card(Versioniert, Base):
    __tablename__ = "cards"

    id: Mapped[int] = mapped_column(primary_key=True)
    deck_id: Mapped[int] = mapped_column(ForeignKey("card_decks.id", ondelete="CASCADE"), index=True)
    front: Mapped[str] = mapped_column(Text, default="", server_default="")
    back: Mapped[str] = mapped_column(Text, default="", server_default="")
    # Optionales Bild je Seite (oben-zentral über dem Text). Der Blob ist deferred,
    # damit Listen-Queries ihn nicht mitladen; die kleine mime-Spalte ist immer da
    # und signalisiert, OB ein Bild existiert (has_*_image). Ausgeliefert wird der
    # Blob nur über einen eigenen Endpoint (Lehrkraft mit Login, SuS per Token).
    front_image: Mapped[Optional[bytes]] = mapped_column(LargeBinary, nullable=True, deferred=True)
    front_image_mime: Mapped[str] = mapped_column(String(120), default="", server_default="")
    back_image: Mapped[Optional[bytes]] = mapped_column(LargeBinary, nullable=True, deferred=True)
    back_image_mime: Mapped[str] = mapped_column(String(120), default="", server_default="")
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # E/G je KARTE — feiner als das Niveau am Stapel (card_decks.niveau), das
    # weiterhin gilt. Zwei Ebenen, weil beide gebraucht werden: ein reiner
    # E-Stapel ist die eine Arbeitsweise, ein gemeinsamer Stapel mit einzelnen
    # E-Karten die andere. "" = fuer alle, "E"/"G" = nur dieses Niveau. Dieselbe
    # Bedeutung wie question_set_items.niveau bei CardVote.
    niveau: Mapped[str] = mapped_column(String(1), default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Papierkorb je Karte: gesetzt = gelöscht (wiederherstellbar), sonst aktiv.
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True, index=True)

    deck: Mapped[CardDeck] = relationship(back_populates="cards")

    @property
    def has_front_image(self) -> bool:
        return bool(self.front_image_mime)

    @property
    def has_back_image(self) -> bool:
        return bool(self.back_image_mime)


class CardReview(Base):
    """SM-2-Zustand je (Schueler, Karte). Fortschritt liegt am Server, damit
    die Lehrkraft ihn sieht — der Fortschritt liegt am Server, nicht am Geraet."""
    __tablename__ = "card_reviews"
    __table_args__ = (UniqueConstraint("student_id", "card_id", name="uq_review_student_card"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"), index=True)
    card_id: Mapped[int] = mapped_column(ForeignKey("cards.id", ondelete="CASCADE"), index=True)
    ease: Mapped[int] = mapped_column(Integer, default=250, server_default="250")   # SM-2 EF * 100
    interval_days: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    reps: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    lapses: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    due: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_reviewed: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class WorkAnalysis(Base):
    """Modul „Klassenarbeit auswerten": eine Arbeit als Aufgaben-Raster.

    Je Aufgabe ein Thema (topic_id); je SuS richtig/falsch. Daraus entsteht pro
    SuS ein Fehlerprofil nach Thema → gezielte Wiederholung (Karten wieder fällig
    / Lernpfad-Aufgabe). Eigenständig (Regel 3): eigene Tabelle, keine Abhängigkeit;
    die Themen kommen aus dem Kern, Karten/Lernpfad sind optionale Brücken.

    tasks (JSON):   [{"id": "t1", "label": "Bruch addieren", "topic_id": 5}, …]
    results (JSON): {"<student_id>": ["t2", "t5"]}  — je SuS die FALSCHEN Aufgaben-ids
    """
    __tablename__ = "work_analyses"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    class_id: Mapped[int] = mapped_column(ForeignKey("school_classes.id", ondelete="CASCADE"), index=True)
    kurs_id: Mapped[Optional[int]] = mapped_column(ForeignKey("kurse.id", ondelete="CASCADE"), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(200), default="", server_default="")
    # Herkunft einer Kopie: zeigt auf die Arbeit, aus der kopiert wurde (bzw. auf
    # deren Ursprung — die Kette bleibt flach). Damit ist „dieselbe Arbeit in
    # mehreren Klassen" eine belastbare Gruppe und nicht Namensraterei; der
    # Vergleich ueber Klassen haengt daran. SET NULL: wird das Original
    # geloescht, bleiben die Kopien vollstaendig bestehen.
    source_id: Mapped[Optional[int]] = mapped_column(ForeignKey("work_analyses.id", ondelete="SET NULL"), nullable=True, index=True)
    # Das andere Blatt derselben Arbeit: eine E-Arbeit zeigt auf ihre G-Arbeit
    # und umgekehrt. Zwei Blaetter (eigene Aufgaben, eigene Punkte, je nur die
    # Kinder ihres Niveaus), aber EINE Arbeit in der Auswahl — umgeschaltet
    # wird mit E | G. SET NULL: loescht jemand nur ein Blatt, bleibt das andere.
    partner_id: Mapped[Optional[int]] = mapped_column(ForeignKey("work_analyses.id", ondelete="SET NULL"), nullable=True)
    # Das dritte Blatt einer Arbeit: „Foerder“ (niveau F). Zeigt von E-/G-Blatt auf das F-Blatt und
    # umgekehrt auf das Blatt, an dem es haengt. Kein Partner im Sinne der Wahlaufgaben
    # (`partner_id`, genau E <-> G) — das F-Blatt hat eigene Aufgaben und nur seine Kinder.
    foerder_id: Mapped[Optional[int]] = mapped_column(ForeignKey("work_analyses.id", ondelete="SET NULL"), nullable=True)
    tasks: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)
    results: Mapped[Optional[dict]] = mapped_column(EncJSON("work_analyses.results"), nullable=True)
    # Fehlerart je Wertungseinheit und Kind: {"<student_id>": {"t2": "ansatz"}}.
    #
    # Warum getrennt von results: die Punkte sagen WIE VIEL fehlt, die Fehlerart
    # WORAN es lag — und daraus folgt Verschiedenes. „Ansatz" heisst neu
    # erklaeren, „Fluechtigkeit" heisst ueben; die Themenquote unterscheidet
    # beides nicht. Freiwillig: eine Arbeit ohne eine einzige Fehlerart ist
    # vollstaendig auswertbar wie bisher.
    #
    # Nur bei Einheiten mit ABZUG sinnvoll. Steht spaeter die volle Punktzahl
    # da, bleibt die alte Angabe zwar stehen, wird aber nicht mitgezaehlt
    # (siehe _fehler_gezaehlt) — sonst muesste jede Punkteaenderung in eine
    # zweite Tabelle greifen, und genau da entstehen die Geisterwerte.
    fehler: Mapped[Optional[dict]] = mapped_column(EncJSON("work_analyses.fehler"), nullable=True)
    # Wahlaufgaben einer E/G-Arbeit: bei welchen Aufgaben ein Kind die Fassung
    # des ANDEREN Blatts geschrieben hat ({"<student_id>": ["t3", …]}, gleiche
    # Position im Partnerblatt). Gewertet wird in app/arbeitswertung.py.
    wechsel: Mapped[Optional[dict]] = mapped_column(EncJSON("work_analyses.wechsel"), nullable=True)
    # Abwesende SuS (Liste von student_id als String). Orthogonal zu results:
    # abwesend heisst „aus der Klassenstatistik rausrechnen", loescht aber die
    # erreichten Punkte NICHT — kommt der SuS zurueck, sind sie noch da.
    absent: Mapped[Optional[list]] = mapped_column(EncJSON("work_analyses.absent"), nullable=True)
    # Einzelne Kinder, die in DIESER Arbeit keine Note bekommen („UB", unbewertet): Punkte,
    # Themenstand und Rueckmeldebogen bleiben, nur die Note faellt weg — nicht in Verteilung und
    # Schnitt, nicht ins Notenbuch. (Foerderschwerpunkt Lernen gilt ohnehin ueberall; das hier ist
    # die Ausnahme fuer ein einzelnes Kind und eine einzelne Arbeit.)
    unbewertet: Mapped[Optional[list]] = mapped_column(EncJSON("work_analyses.unbewertet"), nullable=True)
    # Niveau dieser Arbeit: "" (alle), "E" oder "G". Kurse mit E/G schreiben
    # ZWEI Arbeiten — verschiedene Blaetter, verschiedene Punkte. Mit dem Niveau
    # zeigt die Auswertung nur die Kinder, die dieses Blatt geschrieben haben;
    # die Statistik rechnet ohnehin nur ueber die eingetragenen Ergebnisse.
    niveau: Mapped[str] = mapped_column(String(1), default="", server_default="")
    # Notenschlüssel dieser Arbeit ({"1":87,…}). NULL = Voreinstellung aus dem
    # Profil (users.grade_scale). Der Schlüssel ist eine paedagogische Wahl je
    # Arbeit, darum ueberschreibbar — Default bleibt das Profil.
    scale: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    # Rueckmeldung fuer den QR-Zugang freigegeben (Zeitpunkt; NULL = nicht).
    # Erst nach der Rueckgabe soll das Kind seine Arbeit hinter dem QR-Code sehen,
    # nicht schon waehrend der Korrektur — deshalb ein Schalter je Arbeit.
    freigegeben_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class SegelStatus(Base):
    """SEGEL-Stufe je Schueler und Kurs (Helios-Konzept: Hafen → Küste → Meer →
    Welt, zunehmende Selbststeuerung). Wird am Sitzplatz angezeigt. Haengt wie der
    Sitzplan am Kurs (kurs_id) mit Klassen-Fallback (class_id). Schueler CASCADE."""
    __tablename__ = "segel_status"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"), index=True)
    class_id: Mapped[Optional[int]] = mapped_column(ForeignKey("school_classes.id", ondelete="CASCADE"), nullable=True, index=True)
    kurs_id: Mapped[Optional[int]] = mapped_column(ForeignKey("kurse.id", ondelete="CASCADE"), nullable=True, index=True)
    stage: Mapped[str] = mapped_column(String(10), default="", server_default="")  # hafen|kueste|meer|welt


class Foerderplan(Base):
    """Modul Foerderplan: ein individueller Foerderplan zu einem Kind.

    Haengt an der PERSON (nicht an einer Klassenzeile): derselbe Plan gilt, egal
    in welchem Kurs das Kind sitzt. `art` ist „allgemein" (soziale Kompetenzen,
    Arbeitsverhalten) oder „fach" (Fach + Kompetenzbereiche). Der gesamte Inhalt
    steht verschluesselt in EINEM Feld: Ausgangslage, Ziele und Massnahmen zu
    einem Kind sind DSGVO Art. 9 und kommen in keinen Export. Es gibt keine
    Abfrage, die in einem einzelnen Textfeld sucht.
    """
    __tablename__ = "foerderplaene"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    person_id: Mapped[int] = mapped_column(ForeignKey("persons.id", ondelete="CASCADE"), index=True)
    kurs_id: Mapped[Optional[int]] = mapped_column(ForeignKey("kurse.id", ondelete="SET NULL"), nullable=True, index=True)
    art: Mapped[str] = mapped_column(String(20), default="fach", server_default="fach")
    fach: Mapped[str] = mapped_column(String(60), default="", server_default="")
    von: Mapped[str] = mapped_column(String(10), default="", server_default="")
    bis: Mapped[str] = mapped_column(String(10), default="", server_default="")
    # Wann der Plan wieder angeschaut werden muss (Wiedervorlage) — Datum, steht in der Liste und
    # loest dort den Hinweis „faellig“ aus.
    pruefung: Mapped[str] = mapped_column(String(10), default="", server_default="")
    inhalt: Mapped[Optional[dict]] = mapped_column(EncJSON("foerderplaene.inhalt"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class FoerderVorlage(Base):
    """Eigene Textbausteine und Plan-Vorlagen einer Lehrkraft (Modul Foerderplan).

    Keine Kinddaten gedacht — aber es ist Freitext aus einem Foerderplan-Feld,
    deshalb verschluesselt wie der Plan selbst.
    """
    __tablename__ = "foerder_vorlagen"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    art: Mapped[str] = mapped_column(String(10), default="baustein", server_default="baustein")
    inhalt: Mapped[Optional[dict]] = mapped_column(EncJSON("foerder_vorlagen.inhalt"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class NtaVerfahren(Base):
    """Modul Nachteilsausgleich: das Verfahren, in dem ein NTA fuer ein Kind
    beantragt, beobachtet, beschlossen und fortgeschrieben wird.

    Haengt an der PERSON. Anlass, Stand und die Daten, nach denen man sortiert
    (gueltig bis, naechste Pruefung), stehen als Spalten; alles Inhaltliche —
    Antrag, Beobachtungen, Formen, Beschluesse — verschluesselt in EINEM Feld
    (Art. 9: Gesundheits- und Foerderdaten). Es gibt keine Abfrage, die in einem
    Textfeld sucht.
    """
    __tablename__ = "nta_verfahren"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    person_id: Mapped[int] = mapped_column(ForeignKey("persons.id", ondelete="CASCADE"), index=True)
    anlass: Mapped[str] = mapped_column(String(20), default="lrs", server_default="lrs")
    status: Mapped[str] = mapped_column(String(20), default="antrag", server_default="antrag")
    von: Mapped[str] = mapped_column(String(10), default="", server_default="")
    bis: Mapped[str] = mapped_column(String(10), default="", server_default="")
    pruefung: Mapped[str] = mapped_column(String(10), default="", server_default="")
    inhalt: Mapped[Optional[dict]] = mapped_column(EncJSON("nta_verfahren.inhalt"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class Gutachten(Base):
    """Modul Gutachten: ein Gutachten ueber eine Lehrkraft in Ausbildung. Beurteilung Dritter:
    alles verschluesselt in EINEM Feld.
    """
    __tablename__ = "gutachten"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    daten: Mapped[Optional[dict]] = mapped_column(EncJSON("gutachten.daten"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AbbLaa(Base):
    """Modul Ausbildungsbeauftragte: eine Lehramtsanwaerterin oder ein -anwaerter mit den
    Gutachten-Zeitraeumen. LAA sind keine Personen des Kerns (die sind Schueler). Namen Dritter:
    alles verschluesselt in EINEM Feld.
    """
    __tablename__ = "abb_laa"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    daten: Mapped[Optional[dict]] = mapped_column(EncJSON("abb_laa.daten"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Reihe(Base):
    """Modul Reihen: eine Unterrichtsreihe als Vorlage — Folge von Stunden mit
    Thema, Ablauf, Material und Notizen fuers naechste Mal. Gehoert der Lehrkraft,
    nicht einem Kurs oder einem Jahr: gespielt wird sie in einen Kurs ueber den
    Kalender (optional, Regel 3). Weich geloescht (Papierkorb)."""
    __tablename__ = "reihen"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(200), default="", server_default="")
    fach: Mapped[str] = mapped_column(String(60), default="", server_default="")
    jahrgang: Mapped[str] = mapped_column(String(20), default="", server_default="")
    beschreibung: Mapped[str] = mapped_column(Text, default="", server_default="")
    # Was beim naechsten Mal anders werden soll — die Rueckmeldung an sich selbst.
    naechstes_mal: Mapped[str] = mapped_column(Text, default="", server_default="")
    topic_id: Mapped[Optional[int]] = mapped_column(ForeignKey("topics.id", ondelete="SET NULL"), nullable=True, index=True)
    # Herkunft: aus welchem Kurs wurde sie gespeichert (reine Anzeige, kein FK).
    quelle: Mapped[str] = mapped_column(String(200), default="", server_default="")
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class ReiheStunde(Base):
    """Eine Stunde (oder Doppelstunde) einer Reihe. Verweise auf Quiz, Stapel,
    Lernleiter und Einstieg ohne Fremdschluessel — Module haengen nicht
    voneinander ab (Regel 3), die Vorlage zeigt nur hin."""
    __tablename__ = "reihen_stunden"

    id: Mapped[int] = mapped_column(primary_key=True)
    reihe_id: Mapped[int] = mapped_column(ForeignKey("reihen.id", ondelete="CASCADE"), index=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    titel: Mapped[str] = mapped_column(String(200), default="", server_default="")
    # Wie viele Unterrichtsstunden die Stunde belegt (Doppelstunde = 2).
    dauer: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    topic_id: Mapped[Optional[int]] = mapped_column(ForeignKey("topics.id", ondelete="SET NULL"), nullable=True, index=True)
    topic_ids: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)
    notizen: Mapped[str] = mapped_column(EncStr("reihen_stunden.notizen"), default="", server_default="")
    naechstes_mal: Mapped[str] = mapped_column(EncStr("reihen_stunden.naechstes_mal"), default="", server_default="")
    verlaufsplan: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)
    cardvote_set_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    karten_deck_ids: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)
    lernpfad_ladder_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    method_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)


class Material(Base):
    """Datei-/Materialablage der Lehrkraft, an ein Thema und/oder eine Stunde
    (Kalender-Eintrag) gehaengt. Beides optional und ON DELETE SET NULL (Regel 3:
    das Material bleibt, wenn Thema/Eintrag verschwinden). Inhalt liegt in der DB
    (durabel, owner-scoped, faellt mit dem Konto weg). Nicht geteilt, nicht im
    Marktplatz — reine private Ablage."""
    __tablename__ = "materials"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    topic_id: Mapped[Optional[int]] = mapped_column(ForeignKey("topics.id", ondelete="SET NULL"), nullable=True, index=True)
    entry_id: Mapped[Optional[int]] = mapped_column(ForeignKey("calendar_entries.id", ondelete="SET NULL"), nullable=True, index=True)
    # Auch an einen Einstieg (Methode) haengbar — optional, ON DELETE SET NULL.
    method_id: Mapped[Optional[int]] = mapped_column(ForeignKey("methods.id", ondelete="SET NULL"), nullable=True, index=True)
    # ... und an eine Klassenarbeit: dort haengen die Arbeit selbst und ihr
    # Erwartungshorizont. Wie die anderen Bindungen optional und SET NULL — die
    # Datei ueberlebt das Loeschen der Auswertung und bleibt in der Ablage.
    work_id: Mapped[Optional[int]] = mapped_column(ForeignKey("work_analyses.id", ondelete="SET NULL"), nullable=True, index=True)
    # ... und an eine Stunde einer Reihe (Modul Reihen) — dieselbe Regel.
    reihe_stunde_id: Mapped[Optional[int]] = mapped_column(ForeignKey("reihen_stunden.id", ondelete="SET NULL"), nullable=True, index=True)
    # ... und an eine Tafel (PDF zum Zeigen und Hineinzeichnen). CASCADE: ein PDF auf einer geloeschten Tafel
    # hat keinen Ort mehr — anders als die Unterrichtsdateien oben gehoert es nur dieser Tafel.
    tafel_id: Mapped[Optional[int]] = mapped_column(ForeignKey("tafel_boards.id", ondelete="CASCADE"), nullable=True, index=True)
    # Wozu die Datei gehoert: "arbeit" | "erwartung" | "" (sonstiger Anhang).
    # Zwei benannte Plaetze statt einer namenlosen Liste — beim Nachkorrigieren
    # sucht niemand, welche der vier PDFs der Erwartungshorizont war. Mehrere je
    # Rolle bleiben moeglich (A- und B-Gruppe).
    rolle: Mapped[str] = mapped_column(String(20), default="", server_default="")
    filename: Mapped[str] = mapped_column(EncStr("materials.filename"))
    mime: Mapped[str] = mapped_column(String(120), default="", server_default="")
    size: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # Inhaltsadresse: gleiche Bytes werden nicht zweimal abgelegt. Wird beim
    # Hochladen gesetzt (SHA-256 des Inhalts); leer bei Altbestand.
    sha256: Mapped[str] = mapped_column(String(64), default="", server_default="", index=True)
    # Zeigt diese Zeile auf eine andere, die die Bytes wirklich haelt? Dann ist
    # `data` hier leer und die Datei liegt einmal, mehrfach verlinkt. SET NULL:
    # loescht jemand die Quelle, befoerdert der Loeschweg eine abhaengige Zeile
    # zur neuen Quelle (delete_material), der Fremdschluessel ist nur der
    # Rueckfall. Die Bytes selbst faellt kein Datenbank-Trigger an.
    quelle_id: Mapped[Optional[int]] = mapped_column(ForeignKey("materials.id", ondelete="SET NULL"), nullable=True, index=True)
    # Nullable, weil Zeiger-Zeilen keine eigenen Bytes tragen.
    data: Mapped[Optional[bytes]] = mapped_column(EncBytes("materials.data"), nullable=True)
    # Abgeleitete PDF-Fassung von Office-Dateien (docx/xlsx/pptx/odt …). Der
    # Browser kann Office nicht anzeigen; ohne diese Umwandlung bliebe nur der
    # Download. Wird beim ersten Ansehen einmalig erzeugt und dann behalten —
    # die Umwandlung kostet Sekunden, das Nachschlagen soll sie nicht kosten.
    # deferred: Listen-Abfragen sollen den Blob nicht mitschleppen.
    pdf_data: Mapped[Optional[bytes]] = mapped_column(EncBytes("materials.pdf_data"), nullable=True, deferred=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Todo(Versioniert, Base):
    """Modul To-do: einfache Aufgabenliste der Lehrkraft. Eigenstaendig (Regel 3).
    Optional mit Datum (und Uhrzeit) — dann erscheint der Eintrag auch im Kalender,
    sofern das Kalender-Modul aktiv ist (reine Zusatz-Bruecke, keine Abhaengigkeit).
    """
    __tablename__ = "todos"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    text: Mapped[str] = mapped_column(EncStr("todos.text"), default="", server_default="")
    # Laengerer Text zur Aufgabe. Der `text` ist die Zeile in der Liste und
    # bleibt kurz — was man sich zur Sache merkt („Frau X anrufen, Nummer …",
    # drei Stichpunkte zur Konferenz), passt dort nicht hinein und landete
    # sonst gar nicht erst in Nuvora.
    notiz: Mapped[str] = mapped_column(EncStr("todos.notiz"), default="", server_default="")
    done: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    # Optional: Faelligkeitsdatum + Uhrzeit ("HH:MM", "" = ganztaegig/ohne Zeit).
    due_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True, index=True)
    due_time: Mapped[str] = mapped_column(String(5), default="", server_default="")
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Observation(Base):
    """Modul Beobachtungen: formative Notiz je Schueler (Datum + Kategorie + Text).
    Bewusst getrennt von der Note (Regel: Beobachtungen zaehlen nie als Messwert).
    DSGVO Art. 9-nah — steht in keinem Export/Marktplatz."""
    __tablename__ = "observations"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"), index=True)
    date: Mapped[Optional[PyDate]] = mapped_column(Date, nullable=True)
    category: Mapped[str] = mapped_column(EncStr("observations.category"), default="", server_default="")
    text: Mapped[str] = mapped_column(EncStr("observations.text"), default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ParentContact(Base):
    """Modul Elternkontakte: dokumentierter Kontakt je Schueler (Datum, Kanal, Notiz).
    Dokumentationspflicht; nicht im Export/Marktplatz."""
    __tablename__ = "parent_contacts"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"), index=True)
    date: Mapped[Optional[PyDate]] = mapped_column(Date, nullable=True)
    channel: Mapped[str] = mapped_column(String(30), default="", server_default="")  # telefon|mail|gespraech|brief
    text: Mapped[str] = mapped_column(EncStr("parent_contacts.text"), default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class NotepadNote(Versioniert, Base):
    """Modul Notizblock: freie Notizzettel der Lehrkraft (Titel + Text). Nicht an
    Schüler oder Klasse gebunden (das ist Beobachtungen), reine private Ablage —
    kein Export, kein Marktplatz."""
    __tablename__ = "notepad_notes"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(EncStr("notepad_notes.title"), default="", server_default="")
    content: Mapped[str] = mapped_column(EncStr("notepad_notes.content"), default="", server_default="")
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # Groesse des Zettels in Pixeln, vom Ziehen an der Ecke. 0 = wie bisher
    # (Breite aus dem Raster, Hoehe aus dem Inhalt) — ein Zettel, den niemand
    # angefasst hat, soll nicht ploetzlich eine feste Groesse haben.
    width: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    height: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class PapAufgabe(Base):
    """Modul PAP: eine Aufgabe („Zeichne den Ablauf fuer …") der Lehrkraft.

    Der Editor selbst laeuft ohne Konto und ohne Aufgabe — wer nur zeichnen
    will, braucht hier nichts. Eine Aufgabe ist der ueberwachte Weg: sie haengt
    an einem Kurs oder einer Klasse, das Kind oeffnet sie ueber seinen QR-Zugang
    und gibt ab, die Lehrkraft sieht die Abgaben.
    """
    __tablename__ = "pap_aufgaben"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(200), default="", server_default="")
    beschreibung: Mapped[str] = mapped_column(Text, default="", server_default="")
    # An wen sie geht. Ohne beides ist sie ein Entwurf, den niemand sieht.
    class_id: Mapped[Optional[int]] = mapped_column(ForeignKey("school_classes.id", ondelete="CASCADE"), nullable=True, index=True)
    kurs_id: Mapped[Optional[int]] = mapped_column(ForeignKey("kurse.id", ondelete="CASCADE"), nullable=True, index=True)
    # Optional an ein Kern-Thema gebunden (Regel 3: nie Voraussetzung).
    topic_id: Mapped[Optional[int]] = mapped_column(ForeignKey("topics.id", ondelete="SET NULL"), nullable=True)
    # Startdiagramm: was das Kind beim Oeffnen vorfindet (leer = leeres Blatt).
    vorlage: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PapAbgabe(Base):
    """Die Zeichnung eines Kindes zu einer Aufgabe — eine je Kind und Aufgabe.

    Kein Verlauf und keine zweite Fassung: das Kind arbeitet weiter, bis es
    fertig ist, und die Lehrkraft schaut auf den Stand. Eine Versionierung waere
    eine zweite Frage („welche Fassung meinte sie?"), die niemand gestellt hat.
    """
    __tablename__ = "pap_abgaben"
    __table_args__ = (UniqueConstraint("aufgabe_id", "student_id", name="uq_pap_abgabe"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    aufgabe_id: Mapped[int] = mapped_column(ForeignKey("pap_aufgaben.id", ondelete="CASCADE"), index=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"), index=True)
    daten: Mapped[Optional[dict]] = mapped_column(EncJSON("pap_abgaben.daten"), nullable=True)
    abgegeben: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class WaageAufgabe(Base):
    """Modul Waage: ein Aufgabenblatt mit Gleichungen (a·x + b = c·x + d).

    Derselbe Weg wie beim PAP-Editor: die Aufgabe haengt an Kurs oder Klasse,
    das Kind oeffnet sie ueber seinen QR-Zugang, loest an der Waage und gibt
    ab. Die Gleichungen stehen als JSON-Liste am Blatt — es gibt keine Frage,
    die eine einzelne Gleichung sucht.
    """
    __tablename__ = "waage_aufgaben"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(200), default="", server_default="")
    beschreibung: Mapped[str] = mapped_column(Text, default="", server_default="")
    class_id: Mapped[Optional[int]] = mapped_column(ForeignKey("school_classes.id", ondelete="CASCADE"), nullable=True, index=True)
    kurs_id: Mapped[Optional[int]] = mapped_column(ForeignKey("kurse.id", ondelete="CASCADE"), nullable=True, index=True)
    topic_id: Mapped[Optional[int]] = mapped_column(ForeignKey("topics.id", ondelete="SET NULL"), nullable=True)
    # [{"l": {"x": a, "e": b}, "r": {"x": c, "e": d}}, ...]
    gleichungen: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class WaageAbgabe(Base):
    """Die Loesungswege eines Kindes zu einem Blatt — eine Zeile je Kind und
    Blatt, gemergt statt neu angelegt. `geloest` rechnet der Server nach
    (app/waage.py), es steht nicht im Belieben des Browsers."""
    __tablename__ = "waage_abgaben"
    __table_args__ = (UniqueConstraint("aufgabe_id", "student_id", name="uq_waage_abgabe"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    aufgabe_id: Mapped[int] = mapped_column(ForeignKey("waage_aufgaben.id", ondelete="CASCADE"), index=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"), index=True)
    # {"<index>": {"schritte": [...]}}
    daten: Mapped[Optional[dict]] = mapped_column(EncJSON("waage_abgaben.daten"), nullable=True)
    geloest: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    abgegeben: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class TafelBoard(Base):
    """Modul Tafel: eine gespeicherte Tafel (Name + ihre Elemente).

    Die Tafel arbeitete nur im localStorage — gut fuer „ueberlebt das
    Neuladen", schlecht fuer alles andere: eine Tafel, die man fuer die
    naechste Stunde vorbereitet, war am Rechner im Klassenraum nicht da, und
    zwei Tafeln nebeneinander gab es gar nicht (die zweite ueberschrieb die
    erste). Der Inhalt haengt deshalb am KONTO, wie die Einrichtung der
    Startseite; die Arbeitsfassung bleibt daneben lokal, damit nichts
    verlorengeht, bevor jemand speichert.

    `items` ist die Liste der Elemente, so wie die Oberflaeche sie fuehrt
    (Position, Groesse, Schrift, Farbe im REF-Raum 1600x900). Bewusst JSON und
    keine Tabelle je Element: es gibt keine einzige Abfrage, die nach einem
    Textfeld sucht — gelesen und geschrieben wird immer die ganze Tafel.
    """
    __tablename__ = "tafel_boards"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(120), default="", server_default="")
    items: Mapped[Optional[dict]] = mapped_column(EncJSON("tafel_boards.items"), default=None)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class BugReport(Base):
    """Eine Fehlermeldung aus der Oberflaeche — in der Datenbank, nicht als Mail.

    Vorher ging jede Meldung per E-Mail an den Betreiber. Das hatte drei
    Nachteile, und alle drei trafen im Alltag zu: sie war weg, sobald das
    Postfach aufgeraeumt wurde; sie liess sich nicht durchsehen („was kam
    diese Woche?"); und sie brauchte ein funktionierendes SMTP, sonst war die
    Meldung schlicht verloren.

    Hier liegt sie. Die Administration sieht alle, kann sie loeschen und den
    Melde-Knopf im Ganzen ab- und wieder anschalten. Damit faellt auch der
    Grund fuer die alte Mengenbremse weg: was zu viel ist, entscheidet der
    Betreiber, indem er loescht oder abschaltet — nicht ein Zaehler, der eine
    echte Meldung im ungeeignetsten Moment abweist.
    """
    __tablename__ = "bug_reports"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Der Melder. SET NULL statt CASCADE: eine Meldung ueberlebt das Konto,
    # das sie geschrieben hat — sonst verschwindet mit einem geloeschten
    # Konto auch der Fehlerbericht, an dem noch gearbeitet wird.
    user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    email: Mapped[str] = mapped_column(EncStr("bug_reports.email"), default="", server_default="")
    message: Mapped[str] = mapped_column(EncStr("bug_reports.message"), default="", server_default="")
    seite: Mapped[str] = mapped_column(String(200), default="", server_default="")
    fassung: Mapped[str] = mapped_column(String(20), default="", server_default="")
    browser: Mapped[str] = mapped_column(String(200), default="", server_default="")
    # Beides nur, wenn der Melder es freigegeben hat (Haekchen im Dialog).
    umgebung: Mapped[str] = mapped_column(Text, default="", server_default="")
    log: Mapped[str] = mapped_column(Text, default="", server_default="")
    anhang_name: Mapped[str] = mapped_column(EncStr("bug_reports.anhang_name"), default="", server_default="")
    anhang_typ: Mapped[str] = mapped_column(String(100), default="", server_default="")
    anhang: Mapped[Optional[bytes]] = mapped_column(EncBytes("bug_reports.anhang"), nullable=True, deferred=True)
    erledigt: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class BugReportAnhang(Base):
    """Ein Anhang einer Fehlermeldung — es koennen mehrere sein.

    Vorher trug die Meldung genau EINEN Anhang in drei eigenen Spalten
    (anhang, anhang_name, anhang_typ): wer zwei Bildschirmfotos brauchte
    („vorher" und „nachher"), musste zweimal melden. Die alten Spalten bleiben
    fuer den Bestand stehen; neue Meldungen legen ihre Anhaenge hier ab.
    CASCADE: der Anhang hat ohne seine Meldung keinen Zweck.
    """
    __tablename__ = "bug_report_anhaenge"

    id: Mapped[int] = mapped_column(primary_key=True)
    report_id: Mapped[int] = mapped_column(ForeignKey("bug_reports.id", ondelete="CASCADE"), index=True)
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    name: Mapped[str] = mapped_column(EncStr("bug_report_anhaenge.name"), default="", server_default="")
    typ: Mapped[str] = mapped_column(String(100), default="", server_default="")
    daten: Mapped[Optional[bytes]] = mapped_column(EncBytes("bug_report_anhaenge.daten"), nullable=True, deferred=True)
