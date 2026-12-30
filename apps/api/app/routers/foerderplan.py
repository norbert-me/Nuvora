"""Modul Foerderplan — individuelle Foerderplaene je Kind.

Vorbild sind die Mustervorlagen des Landes Hessen: ein **allgemeiner** Plan
(soziale Kompetenzen, Arbeitsverhalten) und ein **Fachplan** (Staerken,
Foerderbereiche, Absprachen). Beide teilen eine Tabelle aus Ausgangslage,
Ziel, Massnahme, Zeitraum und Ergebnis.

Zwei Entscheidungen:

* **Der Server kennt die Form, nicht den Inhalt** (wie beim PAP-Editor):
  bekannte Felder, Laengen- und Mengengrenzen, sonst nichts. Welche
  Kompetenzbereiche ein Fach hat, ist Sache der Vorlagen im Frontend
  (`core/foerdervorlagen.js`) — ein Fach, das jemand frei tippt, bleibt gueltig.
* **Alles Inhaltliche liegt verschluesselt in EINEM Feld** (`inhalt`, EncJSON):
  Foerderplaene sind Gesundheits- und Entwicklungsdaten (DSGVO Art. 9). Sie
  stehen in keinem Export; gedruckt wird nur auf Wunsch der Lehrkraft.

Geloescht wird hart und sofort (nach Rueckfrage): einen Plan, der Entwicklungsdaten
eines Kindes enthaelt, laesst man nicht 30 Tage im Papierkorb liegen.
"""
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import get_db
from ..models import FoerderVorlage, Foerderplan, Kurs, Person, User
from .modules import modul_pflicht

MODULE_KEY = "foerderplan"
require_module = modul_pflicht(MODULE_KEY)

router = APIRouter(prefix="/api/foerderplan", tags=["foerderplan"])

ARTEN = ("allgemein", "fach")
ERREICHT = ("", "ja", "teilweise", "nein")
ELTERN_WEGE = ("", "persoenlich", "telefon", "schriftlich")
MAX_ZIELE = 40
MAX_BEOBACHTUNGEN = 200
MAX_EINSCHAETZUNG = 400
MAX_TEXT = 4000
MAX_KURZ = 400
MAX_HINWEISE = 12
MAX_BAUSTEINE = 300
MAX_VORLAGEN = 50
# Felder, zu denen es Textbausteine gibt (Schluessel wie FORMULIERUNGEN im Frontend).
BAUSTEIN_FELDER = (
    "staerken", "ausgangslage", "ziel", "massnahme", "zeitraum", "ergebnis", "absprache_lehrkraft",
    "absprache_kind", "ausserschulisch", "beobachtung", "arbeit_hinweise", "interessen", "besonderheiten",
    "lernstand", "foerderbereiche", "familie", "zusammenarbeit_eltern", "bisherige_massnahmen")

# Textfelder des Plans (Kopf der Vorlage: Staerken … Aussenschulisches).
TEXTFELDER = ("staerken", "lernstand", "foerderbereiche", "interessen", "besonderheiten",
              "absprache_lehrkraft", "absprache_kind", "ausserschulisch",
              "bisherige_massnahmen", "familie", "zusammenarbeit_eltern")


def _t(x, n=MAX_TEXT) -> str:
    return x.strip()[:n] if isinstance(x, str) else ""


def _inhalt(roh) -> dict:
    """Die Form pruefen und kuerzen — Inhalte nie bewerten."""
    if roh is None:
        roh = {}
    if not isinstance(roh, dict):
        raise HTTPException(400, "Inhalt muss ein Objekt sein")
    out = {k: _t(roh.get(k)) for k in TEXTFELDER}
    ziele = roh.get("ziele") or []
    if not isinstance(ziele, list) or len(ziele) > MAX_ZIELE:
        raise HTTPException(400, f"Höchstens {MAX_ZIELE} Förderziele je Plan")
    zs = []
    for z in ziele:
        if not isinstance(z, dict):
            raise HTTPException(400, "Förderziel ungültig")
        erreicht = z.get("erreicht") if z.get("erreicht") in ERREICHT else ""
        zs.append({
            "bereich": _t(z.get("bereich"), MAX_KURZ),
            "ausgangslage": _t(z.get("ausgangslage"), 2000),
            "ziel": _t(z.get("ziel"), 2000),
            "massnahme": _t(z.get("massnahme"), 2000),
            "zeitraum": _t(z.get("zeitraum"), 100),
            "ergebnis": _t(z.get("ergebnis"), 2000),
            "erreicht": erreicht,
        })
    out["ziele"] = zs
    # Beobachtungen: ein Protokoll mit Datum — was im Unterricht auffiel, solange
    # der Plan laeuft. Der Plan sagt, was erreicht werden soll; hier steht, was
    # man gesehen hat.
    beo = roh.get("beobachtungen") or []
    if not isinstance(beo, list) or len(beo) > MAX_BEOBACHTUNGEN:
        raise HTTPException(400, f"Höchstens {MAX_BEOBACHTUNGEN} Beobachtungen je Plan")
    out["beobachtungen"] = [{"datum": _datum(b.get("datum")), "text": _t(b.get("text"), 2000)}
                            for b in beo if isinstance(b, dict) and _t(b.get("text"), 2000)]
    # Einschaetzung: Aussage -> 0 (nicht sicher / Foerderbedarf), 1 (teils), 2 (sicher / Staerke).
    # Die Schluessel sind „Bereich|Aussage“ aus den Vorlagen; der Server kennt sie
    # nicht, er prueft nur die Form.
    ein = roh.get("einschaetzung") or {}
    if not isinstance(ein, dict) or len(ein) > MAX_EINSCHAETZUNG:
        raise HTTPException(400, "Einschätzung ungültig")
    # Absprachen, die bei Klassenarbeiten gelten („bearbeitet die Hälfte der Aufgaben“): sie sollen
    # auftauchen, wenn die Lehrkraft eine Arbeit entwirft — es gibt zu viel im Kopf zu behalten.
    hw = roh.get("arbeit_hinweise") or []
    if not isinstance(hw, list):
        raise HTTPException(400, "Hinweise ungültig")
    out["arbeit_hinweise"] = [_t(h, 300) for h in hw if isinstance(h, str) and _t(h, 300)][:MAX_HINWEISE]
    out["einschaetzung"] = {str(k)[:300]: v for k, v in ein.items() if v in (0, 1, 2) and not isinstance(v, bool)}
    e = roh.get("eltern") if isinstance(roh.get("eltern"), dict) else {}
    out["eltern"] = {"datum": _t(e.get("datum"), 10),
                     "weg": e.get("weg") if e.get("weg") in ELTERN_WEGE else ""}
    return out


class PlanIn(BaseModel):
    person_id: Optional[int] = None
    kurs_id: Optional[int] = None
    art: str = "fach"
    fach: str = ""
    von: str = ""
    bis: str = ""
    pruefung: str = ""
    inhalt: Optional[dict] = None


class PlanOut(BaseModel):
    id: int
    person_id: int
    person_name: str = ""
    kurs_id: Optional[int] = None
    art: str
    fach: str = ""
    von: str = ""
    bis: str = ""
    pruefung: str = ""
    ziele: int = 0
    erreicht: int = 0
    inhalt: Optional[dict] = None


def _datum(s) -> str:
    """JJJJ-MM-TT oder leer — ein Tippfehler im Datum verwirft nicht den Plan."""
    s = (s or "").strip()[:10]
    if len(s) == 10 and s[4] == "-" and s[7] == "-" and (s[:4] + s[5:7] + s[8:]).isdigit():
        return s
    return ""


async def _person(db: AsyncSession, user: User, pid: Optional[int]) -> Person:
    p = await db.get(Person, pid) if pid else None
    if not p or p.owner_id != user.id or p.deleted_at is not None:
        raise HTTPException(404, "Kind nicht gefunden")
    return p


async def _kurs_ok(db: AsyncSession, user: User, kid: Optional[int]) -> Optional[int]:
    if not kid:
        return None
    k = await db.get(Kurs, kid)
    if not k or k.owner_id != user.id:
        raise HTTPException(404, "Kurs nicht gefunden")
    return k.id


def _out(pl: Foerderplan, name: str, voll: bool) -> PlanOut:
    inh = pl.inhalt or {}
    ziele = inh.get("ziele") or []
    return PlanOut(
        id=pl.id, person_id=pl.person_id, person_name=name, kurs_id=pl.kurs_id, art=pl.art,
        fach=pl.fach or "", von=pl.von or "", bis=pl.bis or "", pruefung=pl.pruefung or "", ziele=len(ziele),
        erreicht=sum(1 for z in ziele if z.get("erreicht") == "ja"),
        inhalt=_inhalt(inh) if voll else None)


async def _eigener(db: AsyncSession, user: User, plan_id: int) -> Foerderplan:
    pl = await db.get(Foerderplan, plan_id)
    if not pl or pl.owner_id != user.id:
        raise HTTPException(404, "Förderplan nicht gefunden")
    return pl


@router.get("", response_model=List[PlanOut])
async def liste(person_id: Optional[int] = None, user: User = Depends(require_module),
                db: AsyncSession = Depends(get_db)):
    """Die Plaene der Lehrkraft — ohne Inhalt (die Liste braucht nur Zahlen).
    Kinder im Papierkorb erscheinen nicht."""
    q = (select(Foerderplan, Person.name).join(Person, Person.id == Foerderplan.person_id)
         .where(Foerderplan.owner_id == user.id, Person.deleted_at.is_(None)))
    if person_id:
        q = q.where(Foerderplan.person_id == person_id)
    # Der Name liegt verschluesselt: sortiert wird erst nach dem Lesen.
    zeilen = sorted((await db.execute(q)).all(), key=lambda z: (z[1].casefold(), z[0].id))
    return [_out(pl, name, False) for pl, name in zeilen]


@router.post("", response_model=PlanOut, status_code=201)
async def anlegen(body: PlanIn, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    p = await _person(db, user, body.person_id)
    if body.art not in ARTEN:
        raise HTTPException(400, "Art muss „allgemein“ oder „fach“ sein")
    pl = Foerderplan(owner_id=user.id, person_id=p.id, kurs_id=await _kurs_ok(db, user, body.kurs_id),
                     art=body.art, fach=(body.fach or "").strip()[:60] if body.art == "fach" else "",
                     von=_datum(body.von), bis=_datum(body.bis), pruefung=_datum(body.pruefung),
                     inhalt=_inhalt(body.inhalt))
    db.add(pl)
    await db.commit()
    await db.refresh(pl)
    return _out(pl, p.name, True)


class HinweisOut(BaseModel):
    person_id: int
    name: str
    fach: str = ""
    hinweise: List[str] = []
    ziele: List[str] = []


@router.get("/hinweise", response_model=List[HinweisOut])
async def hinweise(kurs_id: int, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Erinnerung im Unterricht (Sitzplan) und beim Entwerfen einer Arbeit: offene Ziele und
    Absprachen der Kinder EINES Kurses. Nur die juengste Fassung je Kind, Art und Fach; Fachplaene
    eines anderen Kurses bleiben draussen. Der uebrige Plan bleibt zu."""
    from ..schueler import roster_kurs
    await _kurs_ok(db, user, kurs_id)
    pids = {s.person_id for s in await roster_kurs(db, kurs_id) if s.person_id}
    if not pids:
        return []
    q = (select(Foerderplan, Person.name).join(Person, Person.id == Foerderplan.person_id)
         .where(Foerderplan.owner_id == user.id, Foerderplan.person_id.in_(pids), Person.deleted_at.is_(None)))
    juengste = {}
    for pl, name in sorted((await db.execute(q)).all(), key=lambda z: (z[1].casefold(), z[0].id)):
        juengste[(pl.person_id, pl.art, pl.fach or "")] = (pl, name)
    out = []
    for pl, name in juengste.values():
        if pl.art == "fach" and pl.kurs_id not in (None, kurs_id):
            continue
        inh = pl.inhalt or {}
        hw = [h for h in inh.get("arbeit_hinweise") or [] if isinstance(h, str)]
        ziele = [z["ziel"] for z in inh.get("ziele") or [] if z.get("ziel") and z.get("erreicht") != "ja"]
        if hw or ziele:
            out.append(HinweisOut(person_id=pl.person_id, name=name, fach=pl.fach or "", hinweise=hw, ziele=ziele))
    return out


# ─── Eigene Textbausteine und Vorlagen ───────────────────────────────────

class VorlageIn(BaseModel):
    art: str = "baustein"
    inhalt: dict = {}


class VorlageOut(BaseModel):
    id: int
    art: str
    inhalt: dict


def _vorlage_inhalt(art: str, roh: dict) -> dict:
    """Nur was wiederverwendbar ist. Eine Plan-Vorlage nimmt bewusst KEINE
    Ausgangslage, Ergebnisse, Beobachtungen oder Staerken mit — das sind Angaben
    zu einem Kind und haben in einer Vorlage nichts verloren."""
    if art == "baustein":
        feld, text = roh.get("feld"), _t(roh.get("text"), MAX_KURZ)
        if feld not in BAUSTEIN_FELDER or not text:
            raise HTTPException(400, "Textbaustein braucht Feld und Text")
        return {"feld": feld, "text": text}
    if art == "plan":
        name = _t(roh.get("name"), 80)
        if not name:
            raise HTTPException(400, "Vorlage braucht einen Namen")
        voll = _inhalt({"ziele": roh.get("ziele"), "arbeit_hinweise": roh.get("arbeit_hinweise")})
        return {
            "name": name,
            "plan_art": roh.get("plan_art") if roh.get("plan_art") in ARTEN else "fach",
            "fach": _t(roh.get("fach"), 60),
            "ziele": [{k: z[k] for k in ("bereich", "ziel", "massnahme", "zeitraum")} for z in voll["ziele"]],
            "absprache_lehrkraft": _t(roh.get("absprache_lehrkraft")),
            "arbeit_hinweise": voll["arbeit_hinweise"],
        }
    raise HTTPException(400, "Art muss „baustein“ oder „plan“ sein")


@router.get("/vorlagen", response_model=List[VorlageOut])
async def vorlagen(user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(FoerderVorlage).where(FoerderVorlage.owner_id == user.id)
                             .order_by(FoerderVorlage.id))).scalars().all()
    return [VorlageOut(id=v.id, art=v.art, inhalt=v.inhalt or {}) for v in rows]


@router.post("/vorlagen", response_model=VorlageOut, status_code=201)
async def vorlage_anlegen(body: VorlageIn, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    inhalt = _vorlage_inhalt(body.art, body.inhalt)
    anzahl = len((await db.execute(select(FoerderVorlage.id).where(
        FoerderVorlage.owner_id == user.id, FoerderVorlage.art == body.art))).all())
    grenze = MAX_BAUSTEINE if body.art == "baustein" else MAX_VORLAGEN
    if anzahl >= grenze:
        raise HTTPException(400, f"Höchstens {grenze} Einträge")
    v = FoerderVorlage(owner_id=user.id, art=body.art, inhalt=inhalt)
    db.add(v)
    await db.commit()
    await db.refresh(v)
    return VorlageOut(id=v.id, art=v.art, inhalt=v.inhalt)


@router.delete("/vorlagen/{vorlage_id}", status_code=204)
async def vorlage_loeschen(vorlage_id: int, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    v = await db.get(FoerderVorlage, vorlage_id)
    if not v or v.owner_id != user.id:
        raise HTTPException(404, "Vorlage nicht gefunden")
    await db.delete(v)
    await db.commit()


# ─── Massnahmen-Uebersicht je Kurs ───────────────────────────────────────

@router.get("/uebersicht")
async def uebersicht(kurs_id: int, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Wer bekommt in diesem Kurs was? Drei Quellen: die Massnahmen am Kurs (Kern,
    darunter die aus einem gewaehrten Nachteilsausgleich), die offenen Foerderziele
    mit Massnahme und die Absprachen fuer Klassenarbeiten. Je Kind, Art und Fach
    zaehlt nur die juengste Plan-Fassung."""
    from ..schueler import roster_kurs
    await _kurs_ok(db, user, kurs_id)
    kinder = await roster_kurs(db, kurs_id)
    pids = {s.person_id for s in kinder if s.person_id}
    juengste = {}
    if pids:
        q = select(Foerderplan).where(Foerderplan.owner_id == user.id, Foerderplan.person_id.in_(pids)).order_by(Foerderplan.id)
        for pl in (await db.execute(q)).scalars().all():
            juengste[(pl.person_id, pl.art, pl.fach or "")] = pl
    out = []
    for s in kinder:
        kurs = [{"art": m.get("art") or "", "detail": m.get("detail") or "", "arbeit": bool(m.get("arbeit")),
                 "nta": bool(m.get("nta"))}
                for m in (s.massnahmen or []) if m.get("kurs_id") in (None, kurs_id)]
        ziele, hinweise_ = [], []
        for (pid, art, fach), pl in juengste.items():
            if pid != s.person_id:
                continue
            inh = pl.inhalt or {}
            ziele += [{"plan_id": pl.id, "art": art, "fach": fach, "bereich": z.get("bereich") or "",
                       "massnahme": z.get("massnahme") or "", "zeitraum": z.get("zeitraum") or ""}
                      for z in inh.get("ziele") or [] if z.get("massnahme") and z.get("erreicht") != "ja"]
            hinweise_ += [h for h in inh.get("arbeit_hinweise") or [] if isinstance(h, str) and h not in hinweise_]
        if kurs or ziele or hinweise_:
            out.append({"person_id": s.person_id, "name": s.name, "kurs": kurs, "ziele": ziele, "hinweise": hinweise_})
    return out


@router.get("/{plan_id}", response_model=PlanOut)
async def lesen(plan_id: int, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    pl = await _eigener(db, user, plan_id)
    p = await db.get(Person, pl.person_id)
    return _out(pl, p.name if p else "", True)


@router.put("/{plan_id}", response_model=PlanOut)
async def aendern(plan_id: int, body: PlanIn, user: User = Depends(require_module),
                  db: AsyncSession = Depends(get_db)):
    pl = await _eigener(db, user, plan_id)
    if body.art not in ARTEN:
        raise HTTPException(400, "Art muss „allgemein“ oder „fach“ sein")
    pl.art = body.art
    pl.fach = (body.fach or "").strip()[:60] if body.art == "fach" else ""
    pl.kurs_id = await _kurs_ok(db, user, body.kurs_id)
    pl.von, pl.bis, pl.pruefung = _datum(body.von), _datum(body.bis), _datum(body.pruefung)
    if body.inhalt is not None:
        pl.inhalt = _inhalt(body.inhalt)
    await db.commit()
    await db.refresh(pl)
    p = await db.get(Person, pl.person_id)
    return _out(pl, p.name if p else "", True)


@router.get("/{plan_id}/pdf")
async def pdf(plan_id: int, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Der Plan als PDF — Ausgabe auf Wunsch der Lehrkraft, nie in einem Sammelexport."""
    from ..foerderplan_pdf import foerderplan_pdf
    from ..pdfdruck import als_anhang
    pl = await _eigener(db, user, plan_id)
    p = await db.get(Person, pl.person_id)
    name = p.name if p else ""
    daten = foerderplan_pdf(name, pl.art, pl.fach, pl.von, pl.bis, _inhalt(pl.inhalt))
    teile = [x for x in ("Foerderplan", name.replace(" ", "_"), pl.fach.replace(" ", "_")) if x]
    return als_anhang(daten, "-".join(teile) + ".pdf")


@router.post("/{plan_id}/kopie", response_model=PlanOut, status_code=201)
async def kopie(plan_id: int, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Fortschreiben: die naechste Fassung beginnt mit dem Stand der letzten.
    Ergebnisse und Erreicht-Haken werden geleert, Ziele und Ausgangslage bleiben."""
    pl = await _eigener(db, user, plan_id)
    inh = _inhalt(pl.inhalt)
    for z in inh["ziele"]:
        z["ergebnis"], z["erreicht"] = "", ""
    inh["eltern"] = {"datum": "", "weg": ""}
    inh["beobachtungen"] = []      # sie gehoeren zur Fassung, in der sie entstanden
    neu = Foerderplan(owner_id=user.id, person_id=pl.person_id, kurs_id=pl.kurs_id, art=pl.art,
                      fach=pl.fach, von="", bis="", pruefung="", inhalt=inh)
    db.add(neu)
    await db.commit()
    await db.refresh(neu)
    p = await db.get(Person, neu.person_id)
    return _out(neu, p.name if p else "", True)


@router.delete("/{plan_id}", status_code=204)
async def loeschen(plan_id: int, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    pl = await _eigener(db, user, plan_id)
    await db.delete(pl)
    await db.commit()
