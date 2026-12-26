"""Coincidencia por usuario: arma la "persona" con su perfil y sus
busquedas, y la compara con cada oferta al vuelo.

No se guarda en la oferta (el catalogo es compartido y la coincidencia es
de cada quien). Una cache en memoria evita recalcular mientras no cambien
ni el perfil ni la oferta.
"""
from __future__ import annotations

from collections import OrderedDict
import hashlib
import threading

from app.analysis.match import Person
from app.analysis.match import score

_CACHE_MAX = 40_000
_cache: OrderedDict = OrderedDict()
_lock = threading.Lock()


def _years_from_dates(entries) -> float | None:
    """Suma los periodos declarados (sin contar dos veces lo solapado)."""
    from datetime import date

    spans = []
    for entry in entries or []:
        if not isinstance(entry, dict):
            continue
        try:
            start = date.fromisoformat(str(entry.get("start_date"))[:10])
            end = (date.today() if entry.get("is_current") else
                   date.fromisoformat(str(entry.get("end_date"))[:10]))
        except ValueError:
            continue
        if end > start:
            spans.append((start, end))
    if not spans:
        return None
    spans.sort()
    days, (low, high) = 0, spans[0]
    for start, end in spans[1:]:
        if start <= high:
            high = max(high, end)
        else:
            days += (high - low).days
            low, high = start, end
    days += (high - low).days
    return round(days / 365.25, 1)


def person_for(db, uid: str | None, email: str | None) -> Person:
    from app.services import search_profiles as searches
    from app.services.job_service import get_profile_for
    from app.services.job_service import get_rich_profile_for

    flat = get_profile_for(db, uid, email) or {}
    rich = get_rich_profile_for(db, uid, email) or {}
    personal = rich.get("personal") or {}
    own = [p for p in searches.list_profiles_for(db, uid, email)
           if p.get("active")]

    def unique(items) -> list[str]:
        out: dict[str, str] = {}
        for item in items:
            text = " ".join(str(item or "").split())
            if text:
                out.setdefault(text.lower(), text)
        return list(out.values())

    skills = [*(flat.get("skills") or []),
              *(rich.get("technical_skills") or [])]
    groups = rich.get("skills")
    if isinstance(groups, dict):
        for group in groups.values():
            skills.extend(group or [])
    for language in rich.get("languages") or []:
        if isinstance(language, dict):
            skills.append(language.get("language_label")
                          or language.get("language"))
        else:
            skills.append(language)

    experiences = rich.get("experiences") or rich.get("experience") or []
    years = rich.get("years_experience")
    try:
        years = float(years) if years not in (None, "") else None
    except (TypeError, ValueError):
        years = None
    if years is None:
        years = _years_from_dates(experiences)

    city = personal.get("city")
    city = city.get("label") if isinstance(city, dict) else city
    return Person(
        targets=unique([
            *(flat.get("target_roles") or []),
            *(rich.get("target_roles") or []),
            *[p.get("title") for p in own]])[:12],
        past_roles=unique(
            [e.get("title") or e.get("position") or e.get("role")
             for e in experiences if isinstance(e, dict)])[:8],
        skills=unique(skills)[:120],
        years=years,
        cities=unique([
            flat.get("preferred_location"), city,
            personal.get("location"), flat.get("location"),
            *[p.get("location") for p in own]])[:8],
    )


def _job_key(job) -> tuple:
    text = "|".join(str(getattr(job, k, "") or "") for k in (
        "title", "description", "requirements", "responsibilities",
        "location", "modality"))
    return job.id, hashlib.blake2b(text.encode(), digest_size=8).digest()


def apply(jobs: list, person: Person) -> list:
    """Pone en cada Record la coincidencia de ESA persona."""
    who = hashlib.blake2b(
        repr(person.key).encode(), digest_size=8).digest()
    for job in jobs:
        key = (who, *_job_key(job))
        with _lock:
            result = _cache.get(key)
            if result is not None:
                _cache.move_to_end(key)
        if result is None:
            result = score(job, person)
            with _lock:
                _cache[key] = result
                while len(_cache) > _CACHE_MAX:
                    _cache.popitem(last=False)
        for name, value in result.items():
            setattr(job, name, value)
    return jobs
