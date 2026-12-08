"""Modul „Klassenarbeit auswerten".

Eine Arbeit als Aufgaben-Raster (je Aufgabe ein Thema, je SuS richtig/falsch).
Daraus je SuS ein Fehlerprofil nach Thema → gezielte Wiederholung.

Eigenständig (Regel 3): eigene Tabelle, keine Abhängigkeit. Themen aus dem Kern;
Karten (wieder fällig setzen) sind eine optionale Brücke — ohne das Modul Karten
passiert dort nichts.
"""
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..besitz import eigenes, klasse_oder_403, kurs_oder_klasse
from ..kursmitglieder import eigener_kurs
from ..database import get_db
from .. import arbeitswertung as aw
# `roster_kurs` heisst hier unten schon ein Endpunkt — deshalb umbenannt
# importiert, sonst ueberdeckt der Endpunkt den Helfer.
from ..schueler import le_ids, roster_klasse, roster_kurs as _kanon_kurs
from ..models import ExamDate, SchoolClass, WorkAnalysis, Student, Topic, User
from .auth import rate_limit
from .modules import is_active, modul_pflicht
from .anwesenheit import get_day as _tag

router = APIRouter(prefix="/api/klassenarbeit", tags=["klassenarbeit"])
MODULE_KEY = "auswertung"

# ─── Fehlerarten ───
#
# Fest und kurz, aus demselben Grund wie das Foerder-Vokabular (FOERDER_VALUES
# in classes.py): eine freie Eingabe je Zelle waere nach zwei Arbeiten ein
# Zettelkasten aus „Rechenfehler", „rechenfehler" und „verrechnet" — und damit
# nicht auswertbar. Fuenf Arten, weil bei zehn das Raten anfaengt, welche
# gemeint war.
#
# Fachneutral gehalten: „Ansatz" ist in Mathematik der falsche Rechenweg, in
# Deutsch die verfehlte Aufgabenstellung. Was daraus folgt, ist dasselbe.
FEHLER_VALUES = {
    "ansatz",       # Ansatz/Verstaendnis — neu erklaeren
    "rechnen",      # Rechen-/Verfahrensfehler — ueben
    "fluechtig",    # Fluechtigkeit — kontrollieren lernen
    "darstellung",  # Weg/Begruendung fehlt — Form einfordern
    "leer",         # nicht bearbeitet — Zeit? Verweigerung? nachfragen
}


require_module = modul_pflicht(MODULE_KEY)


# Frueher stand die Klassenpruefung in fuenf Routern wortgleich; jetzt eine
# Quelle (app/besitz.py). Der alte Name bleibt, damit die Aufrufer unberuehrt
# sind.
_owned_class = klasse_oder_403


async def _owned_work(db, user, work_id) -> WorkAnalysis:
    return await eigenes(db, WorkAnalysis, work_id, user, "Arbeit nicht gefunden")


# Der kanonische Roster stand hier und in results.py Zeile fuer Zeile gleich;
# er lebt jetzt in app/schueler.py. Der alte Name bleibt als Durchgriff.
_roster = roster_klasse


class WorkIn(BaseModel):
    class_id: int
    kurs_id: Optional[int] = None
    name: str = ""
    # "" (alle), "E", "G" oder "F" (Foerder) — siehe WorkAnalysis.niveau.
    niveau: str = ""
    # Das andere Blatt (E zu G oder umgekehrt) — beide werden verbunden.
    partner_id: Optional[int] = None
    # Das Foerder-Blatt (niveau F) haengt an einem E-/G-Blatt dieser Arbeit.
    foerder_id: Optional[int] = None
    # Tag der Arbeit — nur, um die Abwesenden vorzubelegen (Bruecke zu Orga).
    datum: Optional[str] = None


class WorkPut(BaseModel):
    name: Optional[str] = None
    tasks: Optional[list] = None       # [{id,label,topic_id}]
    results: Optional[dict] = None      # {student_id: [wrong_task_id]}
    scale: Optional[dict] = None        # Notenschlüssel {"1":87,…} oder null = Profil
    absent: Optional[list] = None       # abwesende student_ids (Punkte bleiben)
    unbewertet: Optional[list] = None   # Kinder ohne Note in dieser Arbeit (UB)
    fehler: Optional[dict] = None       # {student_id: {unit_id: Fehlerart}}
    wechsel: Optional[dict] = None      # {student_id: [task_id]} — Fassung des anderen Blatts geschrieben


class WorkOut(BaseModel):
    id: int
    source_id: Optional[int] = None
    class_id: int
    kurs_id: Optional[int] = None
    name: str
    tasks: list = []
    results: dict = {}
    scale: Optional[dict] = None
    absent: list = []
    unbewertet: list = []
    fehler: dict = {}
    wechsel: dict = {}
    niveau: str = ""
    partner_id: Optional[int] = None
    foerder_id: Optional[int] = None
    # Tag der Arbeit: der Termin aus dem Kalender (wenn verknuepft), sonst der
    # Tag, an dem sie angelegt wurde. Nur zur Anzeige in der Auswahl.
    datum: Optional[str] = None
    # Rueckmeldung fuer den QR-Zugang freigegeben (siehe PUT …/freigabe).
    freigegeben: bool = False
    model_config = {"from_attributes": True}


def _keyw(user, class_id, kurs_id):
    """Arbeit haengt am Kurs (Fach); Fallback Klasse ohne Kurs.

    Die Schluesselregel steht seit dem Zusammenfuehren in
    `app/besitz.kurs_oder_klasse` — sie lag fuenfmal als eigenes `_key_where`
    herum und unterschied sich nur im Modell. Liste von WHERE-Bedingungen
    (unterschiedlich lang) — immer per * entpackt."""
    return kurs_oder_klasse(WorkAnalysis, user, class_id, kurs_id)


_le_ids = le_ids   # eine Quelle: app/schueler.py


@router.get("/classes/{class_id}/students")
async def roster(class_id: int, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    await _owned_class(db, user, class_id)
    # `niveau` gehoert dazu: eine E- oder G-Arbeit zeigt nur die Kinder, die
    # dieses Blatt geschrieben haben.
    rows = await _roster(db, class_id)
    le = await _le_ids(db, rows)
    return [{"id": s.id, "name": s.name, "niveau": s.niveau or "", "le": s.id in le} for s in rows]


@router.get("/kurse/{kurs_id}/students")
async def roster_kurs(kurs_id: int, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """SuS eines Kurses — inkl. der EINZELN hinzugefügten (Kurse aus Teilen von
    Klassen). Deduplikat per Name wie beim Klassen-Roster."""
    await eigener_kurs(db, user, kurs_id)
    rows = await _kanon_kurs(db, kurs_id)
    le = await _le_ids(db, rows)
    return [{"id": s.id, "name": s.name, "class_id": s.class_id, "niveau": s.niveau or "", "le": s.id in le} for s in rows]


@router.get("/classes/{class_id}/works", response_model=List[WorkOut])
async def list_works(class_id: int, kurs_id: Optional[int] = None, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    await _owned_class(db, user, class_id)
    rows = (await db.execute(select(WorkAnalysis).where(*_keyw(user, class_id, kurs_id)).order_by(WorkAnalysis.created_at.desc()))).scalars().all()
    termine = {}
    if rows:
        for wid, tag in (await db.execute(select(ExamDate.work_id, ExamDate.date).where(
                ExamDate.owner_id == user.id, ExamDate.work_id.in_([w.id for w in rows])))).all():
            termine[wid] = tag
    def _tag(w):
        d = termine.get(w.id) or w.created_at
        return d.date().isoformat() if d else None
    # Nach Datum der Arbeit, neueste zuerst; gleicher Tag nach Anlage (E/G-Paare bleiben beieinander).
    rows = sorted(rows, key=lambda w: (_tag(w) or "", w.id), reverse=True)
    return [WorkOut(id=w.id, partner_id=w.partner_id, foerder_id=w.foerder_id, source_id=w.source_id, class_id=w.class_id, kurs_id=w.kurs_id, name=w.name, tasks=w.tasks or [], results=w.results or {}, scale=w.scale, absent=w.absent or [], unbewertet=w.unbewertet or [], fehler=w.fehler or {}, wechsel=w.wechsel or {}, niveau=w.niveau or "", datum=_tag(w), freigegeben=w.freigegeben_at is not None) for w in rows]


@router.post("/works", response_model=WorkOut, status_code=201)
async def create_work(body: WorkIn, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    rate_limit("ka_work", f"u{user.id}", 100, 60, "Zu viele Arbeiten. Bitte kurz warten.")
    await _owned_class(db, user, body.class_id)
    if body.kurs_id is not None:
        await eigener_kurs(db, user, body.kurs_id)
    w = WorkAnalysis(owner_id=user.id, class_id=body.class_id, kurs_id=body.kurs_id,
                     name=(body.name or "Klassenarbeit").strip()[:200], tasks=[], results={},
                     niveau=body.niveau if body.niveau in ("E", "G", "F") else "")

    # Wer am Tag der Arbeit gefehlt hat, ist hier gleich als abwesend markiert
    # (Bruecke zu Orga, nur mit aktivem Modul). Vergisst man das, rutschen
    # Nullen in die Wertung und verfaelschen Schnitt, Trennschaerfe und
    # Notenverteilung — genau die Zahlen, wegen derer man die Arbeit auswertet.
    # Es bleibt ein Vorschlag: die Markierung laesst sich je Kind umschalten.
    w.absent = await _abwesende_am_tag(db, user, body.class_id, body.datum) or None

    foerder_basis = None
    if w.niveau == "F":
        # Das Foerder-Blatt: haengt an einem E-/G-Blatt dieser Arbeit, die noch keins hat.
        # Name und Kurs kommen von dort; es ist KEIN Partner (kein Wahlaufgaben-Tausch).
        if body.foerder_id is None or body.partner_id is not None:
            raise HTTPException(400, "Das Förder-Blatt gehört zu einer Arbeit mit E- oder G-Blatt")
        foerder_basis = await _owned_work(db, user, body.foerder_id)
        if foerder_basis.niveau not in ("E", "G") or foerder_basis.foerder_id is not None:
            raise HTTPException(400, "Zu dieser Arbeit passt kein Förder-Blatt")
        w.name, w.class_id, w.kurs_id = foerder_basis.name, foerder_basis.class_id, foerder_basis.kurs_id
    elif body.foerder_id is not None:
        raise HTTPException(400, "foerder_id gilt nur für das Förder-Blatt")

    partner = None
    if body.partner_id is not None:
        # Das zweite Blatt: nur zu einer eigenen Arbeit mit dem ANDEREN Niveau,
        # die noch kein Gegenstueck hat. Name und Kurs kommen von dort.
        partner = await _owned_work(db, user, body.partner_id)
        if (partner.partner_id is not None or partner.niveau not in ("E", "G")
                or w.niveau not in ("E", "G") or w.niveau == partner.niveau):
            raise HTTPException(400, "Zu dieser Arbeit passt kein weiteres Blatt")
        w.name, w.class_id, w.kurs_id = partner.name, partner.class_id, partner.kurs_id

    db.add(w)
    await db.flush()
    if partner is not None:
        w.partner_id = partner.id
        partner.partner_id = w.id
    if foerder_basis is not None:
        # Alle Blaetter der Arbeit (E, G) zeigen auf das F-Blatt, und es auf das Blatt, an dem es haengt.
        w.foerder_id = foerder_basis.id
        for b in [foerder_basis, *await _blaetter_der_arbeit(db, user, foerder_basis)]:
            b.foerder_id = w.id
    await db.commit()
    await db.refresh(w)
    return WorkOut(id=w.id, partner_id=w.partner_id, foerder_id=w.foerder_id, source_id=w.source_id, class_id=w.class_id, kurs_id=w.kurs_id,
                   name=w.name, tasks=[], results={}, absent=w.absent or [], niveau=w.niveau or "")


async def _blaetter_der_arbeit(db, user, w: WorkAnalysis) -> list:
    """E-, G- und F-Blatt EINER Arbeit (ohne `w` selbst): Partner und Foerder-Blatt, soweit vorhanden
    und eigen. Die drei Verbindungen sind je ein Fremdschluessel; hier steht, wie man von einem Blatt
    zu den anderen kommt."""
    out, gesehen = [], {w.id}
    ids = [i for i in (w.partner_id, w.foerder_id) if i]
    for i in ids:
        b = await db.get(WorkAnalysis, i)
        if b is not None and b.owner_id == user.id and b.id not in gesehen:
            gesehen.add(b.id)
            out.append(b)
    # Ist `w` das F-Blatt, haengt der Partner (G) des Blatts, an dem es haengt, mit dran.
    if w.niveau == "F" and w.foerder_id:
        basis = await db.get(WorkAnalysis, w.foerder_id)
        if basis is not None and basis.partner_id:
            p = await db.get(WorkAnalysis, basis.partner_id)
            if p is not None and p.owner_id == user.id and p.id not in gesehen:
                out.append(p)
    return out


async def _abwesende_am_tag(db, user, class_id: int, datum: Optional[str]) -> list:
    """student_ids, die an diesem Tag als fehlend erfasst sind (leer ohne Orga)."""
    from datetime import datetime as _dt

    if not datum or not await is_active(db, user.id, "orga"):
        return []
    try:
        tag = _dt.fromisoformat(datum.replace("Z", "+00:00"))
    except ValueError:
        return []
    try:
        stand = await _tag(class_id, date=tag, period=None, user=user, db=db) or {}
    except Exception:
        return []
    # „entsch" (entschuldigt) zaehlt mit: das Kind war nicht da und hat die
    # Arbeit nicht geschrieben. „spaet" nicht — es war da.
    return [sid for sid, eintrag in stand.items()
            if (eintrag or {}).get("status") in ("fehlt", "entsch")]


class WorkCopyIn(BaseModel):
    class_id: int
    kurs_id: Optional[int] = None
    name: Optional[str] = None


@router.post("/works/{work_id}/copy", response_model=WorkOut, status_code=201)
async def copy_work(work_id: int, body: WorkCopyIn, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Dieselbe Arbeit in einer anderen Klasse — als Vorlage, ohne Punkte.

    Parallelklassen schreiben dieselbe Arbeit; sie zweimal einzutippen ist
    dieselbe Arbeit zweimal. Kopiert wird alles, was die Arbeit AUSMACHT:
    Aufgaben samt Teilaufgaben, Themen, Maximalpunkte, der Notenschluessel und
    die Anhaenge (Arbeit + Erwartungshorizont).

    NICHT kopiert werden Punkte und Abwesende — die gehoeren zu Kindern, die es
    in der anderen Klasse nicht gibt. Eine Kopie mit fremden Punkten waere im
    besten Fall Muell und im schlimmsten eine Note am falschen Kind.

    Nach dem Kopieren sind es zwei unabhaengige Arbeiten: eine Korrektur an den
    Aufgaben gilt nur dort, wo sie gemacht wird.
    """
    rate_limit("ka_copy", f"u{user.id}", 60, 60, "Zu viele Kopien. Bitte kurz warten.")
    from ..models import Material

    quelle = await _owned_work(db, user, work_id)
    await _owned_class(db, user, body.class_id)
    if body.kurs_id is not None:
        await eigener_kurs(db, user, body.kurs_id)

    import copy as _copy
    ziel = WorkAnalysis(
        owner_id=user.id, class_id=body.class_id, kurs_id=body.kurs_id,
        # Kette flach halten: die Kopie einer Kopie zeigt auf denselben Ursprung.
        # So ist die Gruppe „dieselbe Arbeit" eine ID-Abfrage und keine Suche.
        source_id=quelle.source_id or quelle.id,
        name=((body.name or quelle.name or "Klassenarbeit").strip()[:200]),
        # Das Niveau gehoert zum BLATT, nicht zur Klasse: eine E-Arbeit bleibt
        # eine E-Arbeit, auch in der Parallelklasse.
        niveau=quelle.niveau or "",
        # Tief kopieren: sonst zeigen beide Arbeiten auf dieselben Listen, und
        # eine geaenderte Aufgabe waere still in beiden geaendert.
        tasks=_copy.deepcopy(quelle.tasks or []),
        results={}, absent=None,
        scale=_copy.deepcopy(quelle.scale) if quelle.scale else None,
    )
    db.add(ziel)
    await db.flush()

    # Anhaenge mitnehmen: der Erwartungshorizont gilt fuer beide Klassen, und
    # ihn zweimal hochzuladen waere derselbe Handgriff zweimal.
    anhaenge = (await db.execute(select(Material).where(
        Material.owner_id == user.id, Material.work_id == quelle.id))).scalars().all()
    for a in anhaenge:
        db.add(Material(owner_id=user.id, work_id=ziel.id, rolle=a.rolle,
                        filename=a.filename, mime=a.mime, size=a.size, data=a.data))

    await db.commit()
    await db.refresh(ziel)
    return WorkOut(id=ziel.id, partner_id=None, source_id=ziel.source_id, class_id=ziel.class_id, kurs_id=ziel.kurs_id, name=ziel.name,
                   tasks=ziel.tasks or [], results={}, scale=ziel.scale, absent=[], fehler={},
                   niveau=ziel.niveau or "")


@router.put("/works/{work_id}", response_model=WorkOut)
async def update_work(work_id: int, body: WorkPut, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    w = await _owned_work(db, user, work_id)
    # Das andere Blatt kennt die Einheiten der Wahlaufgaben (app/arbeitswertung.py).
    await aw.partner_laden(db, w)
    if body.name is not None:
        w.name = body.name.strip()[:200]
        # Der Name gehoert der ARBEIT, nicht dem Blatt: beide Blaetter heissen
        # gleich, sonst stuende die Arbeit in der Auswahl zweimal.
        for b in await _blaetter_der_arbeit(db, user, w):
            b.name = w.name
    if body.tasks is not None:
        # Themenbindung nur aufs eigene Thema; fremdes/unbekanntes → None.
        own = {t for (t,) in (await db.execute(select(Topic.id).where(Topic.owner_id == user.id))).all()}
        def _num(x, default):
            return float(x) if isinstance(x, (int, float)) and 0 < x <= 1000 else default

        def _teile(parts):
            if not isinstance(parts, list):
                return []
            return [{"id": str(p["id"])[:40], "label": str(p.get("label") or "")[:40], "max": _num(p.get("max"), 1),
                     "topic_id": p.get("topic_id") if (isinstance(p.get("topic_id"), int) and p.get("topic_id") in own) else None}
                    for p in parts[:50] if isinstance(p, dict) and p.get("id")]
        clean = []
        for t in body.tasks[:100]:
            if not isinstance(t, dict) or not t.get("id"):
                continue
            tid = t.get("topic_id")
            ct = {"id": str(t["id"])[:40], "label": str(t.get("label") or "")[:200],
                  "topic_id": tid if (isinstance(tid, int) and tid in own) else None,
                  "max": _num(t.get("max"), 1),   # Maximalpunkte (Halbpunkte erlaubt)
                  # „Darstellung" (Form, Sauberkeit, saubere Rechenwege): zaehlt
                  # zur NOTE, aber nicht zur inhaltlichen Auswertung. Sie misst
                  # keine Kompetenz in einem Thema — im Aufgabenvergleich stuende
                  # sie neben Sachaufgaben und wuerde mit ihnen verglichen,
                  # obwohl beide nichts miteinander zu tun haben.
                  "form": bool(t.get("form"))}
            # Teilaufgaben (a, b, c …) mit eigenem Maximum — optional.
            # Thema JE TEILAUFGABE: eine „Aufgabe 1: Wiederholung" enthaelt
            # in a) Kopfrechnen, in b) Bruch/Dezimal/Prozent, in c) Runden.
            # Haengt das Thema nur an der Aufgabe, wird all das zu einem
            # Topf, und die Auswertung sagt „Wiederholung schwach" statt
            # „Runden schwach". Ohne eigenes Thema erbt die Teilaufgabe das
            # der Aufgabe (der haeufige Fall bleibt einfach).
            cp = _teile(t.get("parts"))
            if cp:
                ct["parts"] = cp
            clean.append(ct)
        w.tasks = clean
    if body.results is not None:
        # {student_id: {task_id: erreichte Punkte}}. Altformat (Liste falscher
        # Aufgaben) wird beim Lesen (_profile) mitübersetzt, hier nur Punkte-Maps.
        # Punkte bleiben in 0..Maximum der Wertungseinheit: ein Vertipper (77
        # statt 7) ergäbe sonst über 100 % und damit einen Notenwert unter 1,0 —
        # den die Übernahme ins Notenbuch stillschweigend wegwirft.
        umax = {uid: mx for t in (w.tasks or []) for uid, mx, _ in aw.alle_einheiten(w, t)}
        def _punkte(uid, p):
            if isinstance(p, bool) or not isinstance(p, (int, float)):
                return 0
            return max(0.0, min(float(p), umax[uid])) if uid in umax else max(0.0, float(p))
        # Nur eigene Kinder als Schluessel — eine fremde ID waere der Weg zu
        # ihrem Namen (die Auswertung loest die IDs auf).
        roh_ids = {int(k) for k in list(body.results.keys())[:400] if str(k).isdigit()}
        eigene = set((await db.execute(
            select(Student.id).join(SchoolClass, Student.class_id == SchoolClass.id)
            .where(Student.id.in_(roh_ids), SchoolClass.owner_id == user.id))).scalars().all()) if roh_ids else set()
        out = {}
        for k, v in list(body.results.items())[:400]:
            if str(k).isdigit() and int(k) not in eigene:
                continue
            if v == "abwesend":
                out[str(k)] = "abwesend"                 # abwesend: zählt nicht in die Auswertung
            elif isinstance(v, dict):
                out[str(k)] = {str(tid)[:40]: _punkte(str(tid)[:40], p) for tid, p in list(v.items())[:200]}
            elif isinstance(v, list):
                out[str(k)] = [str(x)[:40] for x in v]  # Altformat unverändert durchreichen
        w.results = out
    if body.scale is not None:
        # Notenschlüssel {grade: min-prozent}. Leeres/ungueltiges dict -> null
        # (zurueck zur Profil-Voreinstellung). Werte auf 0..100 begrenzen.
        clean = {}
        for g in ("1", "2", "3", "4", "5", "6"):
            v = body.scale.get(g, body.scale.get(int(g))) if isinstance(body.scale, dict) else None
            if isinstance(v, (int, float)):
                clean[g] = max(0, min(100, float(v)))
        w.scale = clean or None
    if body.fehler is not None:
        # {student_id: {unit_id: Fehlerart}}. Unbekannte Arten fliegen still
        # raus, statt die ganze Arbeit mit einem 422 abzulehnen: die Zelle ist
        # eine Nebenangabe, und eine verlorene Korrektur waere der teurere
        # Fehler. Unbekannte Einheiten ebenso — sie entstehen, wenn eine
        # Teilaufgabe geloescht wird, waehrend jemand anders noch korrigiert.
        gueltige = {uid for t in (w.tasks or []) for uid, _, _ in aw.alle_einheiten(w, t)}
        fout = {}
        for k, v in list(body.fehler.items())[:400]:
            if not isinstance(v, dict):
                continue
            zeile = {str(uid)[:40]: str(art) for uid, art in list(v.items())[:200]
                     if str(art) in FEHLER_VALUES and str(uid)[:40] in gueltige}
            if zeile:
                fout[str(k)] = zeile
        w.fehler = fout or None
    if body.wechsel is not None:
        # {student_id: [task_id]} — nur eigene Kinder und nur Aufgaben, zu denen
        # das andere Blatt eine Fassung an derselben Stelle hat. Alles andere
        # waere ein Geist.
        mit_alt = {str(t.get("id")) for t in (w.tasks or []) if aw.andere_fassung(w, t)}
        roh_ids = {int(k) for k in list(body.wechsel.keys())[:400] if str(k).isdigit()}
        eigene = set((await db.execute(
            select(Student.id).join(SchoolClass, Student.class_id == SchoolClass.id)
            .where(Student.id.in_(roh_ids), SchoolClass.owner_id == user.id))).scalars().all()) if roh_ids else set()
        wechsel = {}
        for k, v in list(body.wechsel.items())[:400]:
            if not str(k).isdigit() or int(k) not in eigene or not isinstance(v, list):
                continue
            ids = sorted({str(x)[:40] for x in v[:100]} & mit_alt)
            if ids:
                wechsel[str(k)] = ids
        w.wechsel = wechsel or None
    if body.absent is not None:
        # Abwesende als eindeutige String-IDs; Punkte in results bleiben unberuehrt.
        w.absent = list({str(x)[:40] for x in body.absent[:400]}) or None
    if body.unbewertet is not None:
        w.unbewertet = list({str(x)[:40] for x in body.unbewertet[:400]}) or None
    await db.commit()
    await db.refresh(w)
    return WorkOut(id=w.id, partner_id=w.partner_id, foerder_id=w.foerder_id, source_id=w.source_id, class_id=w.class_id, kurs_id=w.kurs_id, name=w.name, tasks=w.tasks or [], results=w.results or {}, scale=w.scale, absent=w.absent or [], unbewertet=w.unbewertet or [], fehler=w.fehler or {}, wechsel=w.wechsel or {}, niveau=w.niveau or "", freigegeben=w.freigegeben_at is not None)


@router.post("/works/{work_id}/teilen", response_model=List[WorkOut])
async def split_work(work_id: int, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Eine Arbeit fuer alle nachtraeglich in E- und G-Blatt teilen.

    Die Arbeit selbst wird das E-Blatt, das G-Blatt entsteht mit denselben
    Aufgaben und demselben Notenschluessel (die Blaetter unterscheiden sich
    meist nur in einzelnen Aufgaben — sie abzutippen waere doppelte Arbeit).
    Was G-Kinder schon eingetragen haben (Punkte, Abwesenheit, Fehlerarten),
    wandert mit ins G-Blatt; sonst stuende es unsichtbar im E-Blatt.
    Antwort: [E-Blatt, G-Blatt].
    """
    import copy as _copy
    w = await _owned_work(db, user, work_id)
    if w.niveau or w.partner_id:
        raise HTTPException(400, "Die Arbeit ist schon nach E und G getrennt")
    kinder = await (_kanon_kurs(db, w.kurs_id) if w.kurs_id else _roster(db, w.class_id))
    g_ids = {str(k.id) for k in kinder if (k.niveau or "") == "G"}

    def teile(d):
        d = dict(d or {})
        return {k: v for k, v in d.items() if k not in g_ids}, {k: v for k, v in d.items() if k in g_ids}

    res_e, res_g = teile(w.results)
    feh_e, feh_g = teile(w.fehler)
    abw = [str(x) for x in (w.absent or [])]
    g = WorkAnalysis(owner_id=user.id, class_id=w.class_id, kurs_id=w.kurs_id, name=w.name,
                     niveau="G", tasks=_copy.deepcopy(w.tasks or []),
                     scale=_copy.deepcopy(w.scale) if w.scale else None,
                     results=res_g, fehler=feh_g or None,
                     absent=[x for x in abw if x in g_ids] or None,
                     freigegeben_at=w.freigegeben_at)
    db.add(g)
    await db.flush()
    w.niveau = "E"
    w.results = res_e
    w.fehler = feh_e or None
    w.absent = [x for x in abw if x not in g_ids] or None
    w.partner_id, g.partner_id = g.id, w.id
    await db.commit()
    await db.refresh(w)
    await db.refresh(g)
    return [WorkOut(id=x.id, partner_id=x.partner_id, foerder_id=x.foerder_id, source_id=x.source_id, class_id=x.class_id, kurs_id=x.kurs_id,
                    name=x.name, tasks=x.tasks or [], results=x.results or {}, scale=x.scale,
                    absent=x.absent or [], fehler=x.fehler or {}, wechsel=x.wechsel or {}, niveau=x.niveau or "",
                    freigegeben=x.freigegeben_at is not None) for x in (w, g)]


class FreigabeIn(BaseModel):
    an: bool


@router.put("/works/{work_id}/freigabe")
async def freigabe(work_id: int, body: FreigabeIn, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Rueckmeldung dieser Arbeit hinter dem QR-Code des Kindes zeigen (oder nicht mehr).

    Eine Handlung, kein Formularfeld (wie Archivieren): wirkt sofort. Gilt der
    ARBEIT, also beiden Blaettern einer E/G-Arbeit — sonst saehe die halbe Klasse
    ihre Rueckmeldung und die andere Haelfte nicht."""
    from ..zeit import jetzt
    w = await _owned_work(db, user, work_id)
    blaetter = [w, *await _blaetter_der_arbeit(db, user, w)]
    stempel = jetzt() if body.an else None
    for b in blaetter:
        b.freigegeben_at = stempel
    await db.commit()
    return {"freigegeben": body.an}


@router.delete("/works/{work_id}", status_code=204)
async def delete_work(work_id: int, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    from sqlalchemy import delete as sa_delete
    from ..models import Material

    w = await _owned_work(db, user, work_id)
    # Die Anhaenge (Arbeit, Erwartungshorizont) gehen mit. Der Fremdschluessel
    # steht bewusst auf SET NULL — ohne dieses Aufraeumen bliebe die Datei als
    # Karteileiche in der Ablage liegen: sie taucht in keiner Ansicht mehr auf
    # (die zeigen immer einen Bezug) und belegt trotzdem das Speicherkonto.
    await db.execute(sa_delete(Material).where(Material.work_id == work_id, Material.owner_id == user.id))
    await db.delete(w)
    await db.commit()


# ─── Auswertung + Wiederholung ───

class RemediateIn(BaseModel):
    # Anteil falscher Aufgaben eines Themas, ab dem das Thema für den SuS "schwach" ist.
    threshold: float = 0.5
    cards: bool = True       # Karten des Themas wieder fällig (nur mit Modul Karten)
    exercises: bool = True   # Lernpfad-Wiederholungsaufgabe je Thema (nur mit Modul Lernpfad)


def _units(t):
    """Wertungseinheiten der G-Fassung einer Aufgabe: [(unit_id, max), …].
    Die Regel steht in app/arbeitswertung.py."""
    return [(uid, mx) for uid, mx, _ in aw.eigene_einheiten(t)]


def _units_mit_thema(t):
    """Dasselbe mit Thema je Einheit: [(unit_id, max, topic_id), …]."""
    return aw.eigene_einheiten(t)


def _profile(work: WorkAnalysis):
    """Je SuS je Thema: (erreichte Punkte, Maximalpunkte) über die Aufgaben des
    Themas — inkl. Teilaufgaben. Altformat (Liste falscher Aufgaben) wird
    übersetzt (gelistet = 0, sonst volle Punkte).

    Je Kind zaehlt die FASSUNG, die es geschrieben hat (G oder E, siehe
    app/arbeitswertung.py): die andere Fassung kann andere Themen pruefen, und ein
    Kind, das sie nicht geschrieben hat, darf darin weder stark noch schwach
    sein."""
    tasks = work.tasks or []
    # Gruppiert wird nach Thema JE WERTUNGSEINHEIT (Teilaufgabe schlaegt Aufgabe).
    # Frueher lief die Gruppierung ueber die Aufgabe — eine Aufgabe mit vier
    # Teilaufgaben zu vier Themen landete komplett unter einem davon.
    topic_tasks = {}   # topic_id -> [Aufgaben-ids]  (fuer die Rueckgabe)
    for t in tasks:
        for _, _, tid in aw.alle_einheiten(work, t):
            if tid and t["id"] not in topic_tasks.setdefault(tid, []):
                topic_tasks[tid].append(t["id"])
    results = work.results or {}

    absent = {str(x) for x in (work.absent or [])}
    out = {}  # student_id -> {topic_id: [erreicht, max]}
    for sid, entry in results.items():
        if entry == "abwesend" or str(sid) in absent:   # abwesend: raus aus der Statistik
            continue
        prof = {}
        for t in tasks:
            for uid, umax, tid in aw.einheiten_fuer(work, sid, t):
                if not tid:
                    continue
                e_m = prof.setdefault(tid, [0.0, 0.0])
                e_m[0] += aw.punkte(entry, uid, umax)
                e_m[1] += umax
        out[sid] = prof
    return out, topic_tasks


def _fehler_gezaehlt(work: WorkAnalysis):
    """Fehlerarten, die WIRKLICH zaehlen: je Kind je Einheit, aber nur wo Punkte
    fehlen und das Kind gewertet wird.

    Warum die Pruefung hier und nicht beim Speichern: die Punkte einer Zelle
    aendern sich noch, nachdem die Art gesetzt wurde (Nachkorrektur, Widerspruch
    in der Rueckgabestunde). Wuerde die Art dabei geloescht, waere sie nach einem
    Tippfehler weg; bleibt sie stehen, ohne dass jemand mitrechnet, zaehlt die
    Auswertung Fehler an Aufgaben, die volle Punkte haben. Also: stehen lassen,
    beim Lesen pruefen.

    Liefert [(student_id_str, unit_id, art, topic_id), …].
    """
    absent = {str(x) for x in (work.absent or [])}
    results = work.results or {}
    out = []
    for sid, zeile in (work.fehler or {}).items():
        if str(sid) in absent or results.get(str(sid)) == "abwesend":
            continue
        entry = results.get(str(sid))
        # Nur die Fassung, die das Kind geschrieben hat: eine Angabe an der
        # anderen ist ein Rest aus dem Umschalten.
        umax = {}
        utopic = {}
        for t in (work.tasks or []):
            for uid, mx, tid in aw.einheiten_fuer(work, sid, t):
                umax[uid] = mx
                utopic[uid] = tid
        for uid, art in (zeile or {}).items():
            if uid not in umax:
                continue
            if isinstance(entry, dict):
                v = entry.get(uid)
                erreicht = float(v) if isinstance(v, (int, float)) else 0.0
            else:
                erreicht = 0.0          # Altformat/nichts erfasst: gilt als offen
            if erreicht >= umax[uid]:
                continue                 # volle Punkte: die Angabe ist veraltet
            out.append((str(sid), uid, art, utopic.get(uid)))
    return out


@router.get("/works/{work_id}/analysis")
async def analysis(work_id: int, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Auswertung: je Thema Trefferquote der Klasse + je SuS die schwachen Themen."""
    w = await _owned_work(db, user, work_id)
    await aw.partner_laden(db, w)
    prof, topic_tasks = _profile(w)
    names = {t.id: t.name for t in (await db.execute(select(Topic).where(Topic.owner_id == user.id))).scalars().all()}
    parents = {t.id: t.parent_id for t in (await db.execute(select(Topic).where(Topic.owner_id == user.id))).scalars().all()}
    def label(tid):
        nm = names.get(tid, "?"); p = parents.get(tid)
        return f"{names.get(p)} / {nm}" if p and names.get(p) else nm
    # Klassenweit je Thema: erreichte / maximale Punkte.
    klass = {}
    for tid in topic_tasks:
        erreicht = mx = 0
        for sid, pr in prof.items():
            e, m = pr.get(tid, [0, 0]); erreicht += e; mx += m
        klass[tid] = {"topic_id": tid, "label": label(tid), "pct": round(erreicht / mx * 100) if mx else 0}
    # Je SuS schwache Themen (< 50 % der Punkte erreicht). Zeilen ohne saubere
    # Schueler-ID (Altbestand) werden uebergangen, nicht mit einem Fehler quittiert.
    ids = {sid: int(sid) for sid in prof if str(sid).lstrip("-").isdigit()}
    # Nur Kinder aus EIGENEN Klassen: die Schluessel in `results` kommen aus dem
    # Rumpf, und ohne Filter nannte die Auswertung die Namen beliebiger IDs.
    studs = {s.id: s.name for s in (await db.execute(
        select(Student).join(SchoolClass, Student.class_id == SchoolClass.id)
        .where(Student.id.in_(list(ids.values())), SchoolClass.owner_id == user.id))).scalars().all()} if ids else {}
    ids = {k: v for k, v in ids.items() if v in studs}
    per_student = []
    for sid, pr in prof.items():
        if sid not in ids:
            continue
        schwach = [label(tid) for tid, (e, m) in pr.items() if m and e / m < 0.5]
        if schwach:
            per_student.append({"student_id": ids[sid], "name": studs.get(ids[sid], "?"), "weak": sorted(schwach)})
    # ── Fehlerarten ──
    # Die Themenquote sagt, WO es klemmt; die Fehlerart sagt, WORAN — und daraus
    # folgt Verschiedenes: „Ansatz" heisst neu erklaeren, „Fluechtigkeit" heisst
    # kontrollieren ueben. Zusammengezaehlt wird ueber die ganze Klasse, je Thema
    # und je Kind; ohne eine einzige Angabe bleibt der Block leer statt bei null.
    gezaehlt = _fehler_gezaehlt(w)
    fehler_block = None
    if gezaehlt:
        def zaehl(paare):
            d = {}
            for art in paare:
                d[art] = d.get(art, 0) + 1
            return d
        gesamt = zaehl([art for _, _, art, _ in gezaehlt])
        je_thema = {}
        for _, _, art, tid in gezaehlt:
            if tid:
                je_thema.setdefault(tid, []).append(art)
        je_kind = {}
        for sid, _, art, _ in gezaehlt:
            je_kind.setdefault(sid, []).append(art)
        fehler_block = {
            "gesamt": gesamt,
            "topics": sorted(
                [{"topic_id": tid, "label": label(tid), "typen": zaehl(arten), "n": len(arten)}
                 for tid, arten in je_thema.items()],
                key=lambda x: -x["n"]),
            "students": sorted(
                [{"student_id": ids[sid], "name": studs.get(ids[sid], "?"), "typen": zaehl(arten),
                  # Die haeufigste Art des Kindes — das ist der Satz, der in die
                  # Rueckmeldung gehoert. Bei Gleichstand die erste alphabetisch,
                  # damit dieselbe Arbeit nicht bei jedem Aufruf anders antwortet.
                  "haupt": sorted(zaehl(arten).items(), key=lambda kv: (-kv[1], kv[0]))[0][0]}
                 for sid, arten in je_kind.items() if sid in ids],
                key=lambda x: x["name"]),
        }
    return {"topics": sorted(klass.values(), key=lambda x: x["pct"]),
            "students": sorted(per_student, key=lambda x: x["name"]),
            "fehler": fehler_block}


@router.post("/works/{work_id}/remediate")
async def remediate(work_id: int, body: RemediateIn, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Gezielte Wiederholung aus dem Fehlerprofil (Anteil falscher Aufgaben eines
    Themas ≥ Schwelle = schwach). Je aktivem Modul:
    - Karten: je SuS die Karten seiner schwachen Themen wieder fällig.
    - Lernpfad: je schwachem Thema eine Wiederholungs-Aufgabe im Pool anlegen.
    Beides Brücke (Regel 3) — ohne das jeweilige Modul passiert dort nichts.
    Bestehende Daten bleiben unberührt (nur Fälligkeiten vorziehen / neue Aufgabe)."""
    from datetime import datetime, timezone
    from sqlalchemy import update as _update
    from ..models import CardDeck, Card, CardReview, Exercise
    w = await _owned_work(db, user, work_id)
    await aw.partner_laden(db, w)
    prof, _ = _profile(w)
    weak_by_student = {}
    for sid, pr in prof.items():
        if not str(sid).lstrip("-").isdigit():
            continue
        weak = {tid for tid, (e, m) in pr.items() if m and e / m < body.threshold}
        if weak:
            weak_by_student[int(sid)] = weak
    all_topics = set().union(*weak_by_student.values()) if weak_by_student else set()

    requeued = 0
    if body.cards and weak_by_student and await is_active(db, user.id, "karten"):
        deck_by_topic = {}
        for tid in all_topics:
            ids = (await db.execute(select(CardDeck.id).where(
                CardDeck.owner_id == user.id, CardDeck.topic_id == tid, CardDeck.deleted_at.is_(None)))).scalars().all()
            if ids:
                deck_by_topic[tid] = ids
        now = datetime.now(timezone.utc)
        for sid, topics in weak_by_student.items():
            deck_ids = [d for tid in topics for d in deck_by_topic.get(tid, [])]
            if not deck_ids:
                continue
            card_ids = (await db.execute(select(Card.id).where(Card.deck_id.in_(deck_ids)))).scalars().all()
            if not card_ids:
                continue
            res = await db.execute(_update(CardReview).where(
                CardReview.student_id == sid, CardReview.card_id.in_(card_ids), CardReview.reps > 0).values(due=now))
            requeued += res.rowcount or 0

    exercises = 0
    if body.exercises and all_topics and await is_active(db, user.id, "lernpfad"):
        names = {t.id: t.name for t in (await db.execute(select(Topic).where(Topic.id.in_(list(all_topics))))).scalars().all()}
        for tid in all_topics:
            text = f"Wiederholung: {names.get(tid, '')} (aus {w.name})"
            # Dedup: dieselbe Wiederholungsaufgabe nicht doppelt anlegen.
            exists = (await db.execute(select(Exercise.id).where(
                Exercise.owner_id == user.id, Exercise.topic_id == tid, Exercise.aufgabentext == text))).scalar_one_or_none()
            if exists:
                continue
            # Die Aufgabe sagt, woraus sie entstand — und zwar so, dass man
            # hinkommt: der Name allein beantwortet „welche Arbeit war das?"
            # erst, wenn man sie sucht.
            db.add(Exercise(owner_id=user.id, topic_id=tid, kategorie="Wiederholung",
                            aufgabentext=text, quelle_typ="klassenarbeit",
                            quelle_detail=(w.name or "")[:255], quelle_id=w.id))
            exercises += 1

    await db.commit()
    return {"students": len(weak_by_student), "cards_requeued": requeued, "exercises_created": exercises}


# ─── Vergleich: dieselbe Arbeit über mehrere Klassen ───
#
# Zwei Fragen, die eine Einzelauswertung nicht beantwortet:
#   1. Wie hat sich meine andere Klasse in derselben Arbeit geschlagen?
#   2. Welche Aufgabe lief wo schlecht — und lag es an der Aufgabe oder an der
#      Klasse? (Genau die Sicht, die CardVote je Frage längst hat.)
#
# Zusammengehalten wird die Gruppe über `source_id` (Kopien einer Arbeit).
# Ältere Arbeiten, die vor dem Kopier-Knopf von Hand doppelt angelegt wurden,
# haben keine Herkunft — für sie zählt zusätzlich der gleiche NAME. Beides
# zusammen deckt Bestand und Zukunft ab, ohne dass jemand etwas nachpflegt.

def _pct_liste(w: WorkAnalysis, scale=None) -> list[float]:
    """Erreichte Prozent je gewertetem Kind — dieselbe Rechnung wie im Vergleich
    der Oberfläche, nur an einer Stelle (app/arbeitswertung.py, mit E-Bonus)."""
    if not aw.basis(w.tasks):
        return []
    absent = {str(x) for x in (w.absent or [])}
    aus = []
    for sid, r in (w.results or {}).items():
        if not r or r == "abwesend" or str(sid) in absent:
            continue
        aus.append(round(aw.wertung(w, sid, w.scale or scale)["pct"], 1))
    return aus


def _punkte_je_kind(w: WorkAnalysis) -> tuple[list[str], dict]:
    """(gewertete Kinder, {unit_id: {sid: Punkte}}) — Grundlage aller Kennzahlen.

    Eine Einheit fuehrt nur die Kinder, die ihre Fassung geschrieben haben: wer
    bei Aufgabe 3 die G-Fassung schrieb, hat in der E-Fassung keine 0, sondern
    gar nichts — sonst saehe die E-Aufgabe aus, als haette die halbe Klasse sie
    leer gelassen."""
    absent = {str(x) for x in (w.absent or [])}
    kinder = [str(sid) for sid, r in (w.results or {}).items()
              if r and r != "abwesend" and str(sid) not in absent]
    punkte: dict = {}
    for t in (w.tasks or []):
        for uid, _, _ in aw.alle_einheiten(w, t):
            punkte[uid] = {}
        for sid in kinder:
            r = (w.results or {}).get(sid) or (w.results or {}).get(int(sid) if sid.isdigit() else sid)
            for uid, umax, _ in aw.einheiten_fuer(w, sid, t):
                punkte[uid][sid] = aw.punkte(r, uid, umax)
    return kinder, punkte


def _korrelation(xs: list[float], ys: list[float]) -> Optional[float]:
    n = len(xs)
    if n < 3:
        return None
    mx = sum(xs) / n
    my = sum(ys) / n
    sx = (sum((x - mx) ** 2 for x in xs) / (n - 1)) ** 0.5
    sy = (sum((y - my) ** 2 for y in ys) / (n - 1)) ** 0.5
    if sx == 0 or sy == 0:
        return None          # alle gleich — Trennschaerfe nicht definiert
    cov = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / (n - 1)
    return round(cov / (sx * sy), 2)


def _je_einheit(w: WorkAnalysis) -> list[dict]:
    """Je Wertungseinheit die Zahlen, an denen man eine misslungene Aufgabe
    erkennt — nicht nur die Trefferquote.

    * `pct`      Schwierigkeit: wie viel Prozent der Punkte kamen an.
    * `null`     Anteil Kinder mit 0 Punkten. Ein hoher Wert bei mittlerer Quote
                 heisst: die Aufgabe wurde von vielen gar nicht angefasst —
                 typisch fuer eine unklare Aufgabenstellung.
    * `voll`     Anteil mit voller Punktzahl (Deckeneffekt).
    * `sd`       Streuung der Punkte.
    * `trenn`    Trennschaerfe: Korrelation der Aufgabenpunkte mit der
                 GESAMTleistung ohne diese Aufgabe (part-whole-korrigiert).
                 Unter etwa 0,2 misst die Aufgabe etwas anderes als der Rest der
                 Arbeit, negativ heisst: die Guten scheitern daran. Das ist der
                 Wert, an dem eine schlecht gestellte Aufgabe auffaellt — die
                 blosse Trefferquote kann eine schwere Aufgabe nicht von einer
                 missverstaendlichen unterscheiden.
    """
    kinder, punkte = _punkte_je_kind(w)
    # Die Gesamtleistung ohne Darstellung: sie bewertet die Form der Arbeit,
    # nicht den Stoff — mitgezaehlt verschoebe sie die Trennschaerfe jeder
    # Sachaufgabe (wer sauber schreibt, „trennt" dann scheinbar besser).
    form = {uid for t in (w.tasks or []) if t.get("form") for uid, _, _ in aw.alle_einheiten(w, t)}
    gesamt = {sid: sum(je.get(sid, 0.0) for uid, je in punkte.items() if uid not in form) for sid in kinder}

    aus = []
    for t in (w.tasks or []):
        a = aw.andere_fassung(w, t)
        # Die andere Fassung heisst nach ihrem Blatt („E" auf dem G-Blatt).
        andere = "G" if (getattr(w, "niveau", "") or "") == "E" else "E"
        fassungen = [("", t, aw.eigene_einheiten(t))] + ([(andere, a, aw.andere_einheiten(w, t))] if a else [])
        for stufe, teil, i, uid, umax, topic_id in [
                (stufe, teil, i, *einheit)
                for stufe, teil, teile in fassungen for i, einheit in enumerate(teile)]:
            je = punkte.get(uid, {})
            mit = [sid for sid in kinder if sid in je]
            xs = [je[sid] for sid in mit]
            n = len(xs)
            summe = sum(xs)
            moeglich = umax * n
            mitte = summe / n if n else 0.0
            sd = ((sum((x - mitte) ** 2 for x in xs) / (n - 1)) ** 0.5) if n > 1 else 0.0
            # part-whole-korrigiert: die eigene Aufgabe aus der Gesamtleistung
            # herausrechnen, sonst korreliert jede Aufgabe mit sich selbst.
            rest = [gesamt[sid] - je[sid] for sid in mit]
            teil_label = (teil.get("parts") or [{}])[i].get("label") if teil.get("parts") else ""
            aus.append({
                "unit_id": uid,
                "task_id": t.get("id"),
                "stufe": stufe,
                "label": f"{t.get('label') or ''}{f' ({stufe})' if stufe else ''}".strip(),
                "teil": (teil_label or "").strip(),
                "topic_id": topic_id,
                "form": bool(t.get("form")),
                "max": umax,
                "n": n,
                "punkte": [round(x, 2) for x in xs],
                "schnitt": round(mitte, 2) if n else None,
                "pct": round(summe / moeglich * 100) if moeglich else None,
                "sd": round(sd, 2) if n > 1 else None,
                "null": round(sum(1 for x in xs if x == 0) / n * 100) if n else None,
                "voll": round(sum(1 for x in xs if x >= umax) / n * 100) if n else None,
                "trenn": _korrelation(xs, rest),
            })
    return aus


def klassenstufe(name: str):
    """Die Stufe aus einem Klassennamen („7.5" -> 7, „10a" -> 10, „WP-INF 8" -> 8), sonst None."""
    import re
    m = re.search(r"(?<!\d)(\d{1,2})(?!\d)", name or "")
    return int(m.group(1)) if m else None


@router.get("/works/{work_id}/vergleich")
async def vergleich(work_id: int, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Dieselbe Arbeit über alle Klassen, in denen sie geschrieben wurde."""
    from datetime import datetime, timezone
    from ..models import SchoolClass

    w = await _owned_work(db, user, work_id)
    wurzel = w.source_id or w.id
    name = (w.name or "").strip().lower()

    alle = (await db.execute(select(WorkAnalysis).where(WorkAnalysis.owner_id == user.id))).scalars().all()
    aw.partner_anhaengen(alle)
    gruppe = [x for x in alle
              if (x.id == wurzel or x.source_id == wurzel
                  # Bestand ohne Herkunft: gleicher Name zaehlt mit. Sonst waere
                  # der Vergleich fuer alles blind, was vor dem Kopier-Knopf
                  # entstanden ist — also fuer alles Vorhandene.
                  or (name and (x.name or "").strip().lower() == name))]
    # Nur Blaetter DESSELBEN Niveaus: E- und G-Blatt einer Arbeit sind zwei verschiedene Aufgabenblaetter, kein
    # Vergleich zweier Klassen (stand als zweimal „7.5" untereinander, gemeldet 29.11.2026). Das E-Blatt wird mit
    # den E-Blaettern der Parallelklassen verglichen, eine Arbeit ohne Niveau mit Arbeiten ohne Niveau.
    gruppe = [x for x in gruppe if x.id == w.id or (x.niveau or "") == (w.niveau or "")]
    # Sortierschluessel muss zeitzonenbewusst sein — created_at ist es.
    frueh = datetime(1970, 1, 1, tzinfo=timezone.utc)
    gruppe.sort(key=lambda x: (x.created_at or frueh, x.id))

    klassen = {c.id: c.name for c in (await db.execute(
        select(SchoolClass).where(SchoolClass.id.in_([x.class_id for x in gruppe])))).scalars().all()}

    # Nur Klassen DERSELBEN Stufe: eine 6. Klasse schreibt zu „Rechnen mit Brüchen" nicht dieselbe Arbeit wie eine 7.
    # (gleicher Name oder Kopie reicht nicht — gemeldet mit einem Vergleich 6.1 gegen 7.5). Laesst sich die Stufe
    # aus dem Klassennamen nicht lesen („WP-INF", „Blanko"), bleibt die Klasse drin: geraten wird nicht.
    eigene_stufe = klassenstufe(klassen.get(w.class_id, ""))
    if eigene_stufe is not None:
        gruppe = [x for x in gruppe if x.id == w.id or klassenstufe(klassen.get(x.class_id, "")) in (None, eigene_stufe)]

    arbeiten = []
    for x in gruppe:
        pl = _pct_liste(x, user.grade_scale)
        arbeiten.append({
            "id": x.id, "name": x.name, "class_id": x.class_id, "kurs_id": x.kurs_id,
            "class_name": klassen.get(x.class_id, ""),
            "eigene": x.id == w.id,
            "n": len(pl), "pct_liste": pl,
            "schnitt": round(sum(pl) / len(pl), 1) if pl else None,
            "einheiten": _je_einheit(x),
        })
    # Gesamtdaten je Aufgabe ueber ALLE Klassen der Gruppe. Erst hier wird
    # sichtbar, ob eine Aufgabe misslungen ist: eine Klasse kann schwach sein,
    # aber wenn dieselbe Aufgabe in jeder Klasse einbricht, lag es an ihr.
    # Verglichen wird ueber die POSITION — Kopien haben eigene unit_ids, es ist
    # aber dieselbe Aufgabe an derselben Stelle.
    laenge = max((len(a["einheiten"]) for a in arbeiten), default=0)
    gesamt = []
    for i in range(laenge):
        teile = [a["einheiten"][i] for a in arbeiten if i < len(a["einheiten"]) and a["einheiten"][i]["n"]]
        if not teile:
            gesamt.append(None)
            continue
        erste = teile[0]
        alle_punkte = [x for teil in teile for x in teil["punkte"]]
        n = len(alle_punkte)
        umax = erste["max"] or 1
        summe = sum(alle_punkte)
        mitte = summe / n if n else 0
        sd = ((sum((x - mitte) ** 2 for x in alle_punkte) / (n - 1)) ** 0.5) if n > 1 else None
        werte = [teil["pct"] for teil in teile if teil["pct"] is not None]
        gesamt.append({
            "label": erste["label"], "teil": erste["teil"], "max": umax, "form": erste["form"],
            "topic_id": erste["topic_id"],
            "n": n,
            "pct": round(summe / (umax * n) * 100) if n else None,
            "sd": round(sd, 2) if sd is not None else None,
            "null": round(sum(1 for x in alle_punkte if x == 0) / n * 100) if n else None,
            "voll": round(sum(1 for x in alle_punkte if x >= umax) / n * 100) if n else None,
            # Trennschaerfe wird je Klasse gerechnet (die Gesamtleistung ist nur
            # innerhalb einer Arbeit vergleichbar) und dann gemittelt.
            "trenn": (round(sum(teil["trenn"] for teil in teile if teil["trenn"] is not None)
                            / len([1 for teil in teile if teil["trenn"] is not None]), 2)
                      if any(teil["trenn"] is not None for teil in teile) else None),
            "spanne": (max(werte) - min(werte)) if len(werte) > 1 else None,
        })

    # Die Rohpunkte muessen nicht ueber die Leitung: sie waren nur Zwischenschritt.
    for a in arbeiten:
        for e in a["einheiten"]:
            e.pop("punkte", None)

    return {"work_id": w.id, "gruppe": wurzel, "arbeiten": arbeiten, "gesamt": gesamt}
