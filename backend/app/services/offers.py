"""Ofertas como las ve una persona: su coincidencia, su estado y sin lo
que bloqueo. Una sola puerta para el mazo, la lista y las guardadas."""
from __future__ import annotations

from collections import Counter
from datetime import datetime
from datetime import timedelta

from app.analysis.fit import _norm
from app.analysis.fit import blocked_by
from app.services import matching

VIEWS = ("deck", "all", "saved", "discarded", "blocked")
SORTS = ("match", "recent")


def _when(job):
    from app.database.firestore_client import as_naive_utc

    return as_naive_utc(job.published_at or job.found_at or job.created_at)


def _found(job):
    from app.database.firestore_client import as_naive_utc

    return as_naive_utc(job.found_at or job.created_at)


def place(location: str | None) -> str:
    """"Bogotá, D.C., Bogotá, D.C." -> "Bogotá, D.C."."""
    parts = [p.strip() for p in (location or "").split(",") if p.strip()]
    half = len(parts) // 2
    if parts and len(parts) % 2 == 0 and parts[:half] == parts[half:]:
        parts = parts[:half]
    return ", ".join(parts)


def _card(job, blocked, full: bool = False) -> dict:
    from app.scraper.normalize import pay_and_modality

    salary, modality = pay_and_modality(job.salary, job.modality)
    description = job.description or ""
    published = _when(job)
    found = _found(job)
    return {
        "id": job.id, "title": job.title or "", "company": job.company or "",
        "location": place(job.location), "salary": salary,
        "modality": modality, "source": job.source or "",
        "url": job.url or "", "status": job.status or "new",
        "discard_reason": job.discard_reason,
        "description": description if full else description[:700],
        "has_description": bool(description),
        "requirements": job.requirements or [] if full else [],
        "published_at": published.isoformat() if published else None,
        "published_text": job.published_text or "",
        "found_at": found.isoformat() if found else None,
        "times_seen": job.times_seen or 1,
        "search_profile_ids": job.search_profile_ids or [],
        "match_score": job.match_score,
        "match_confidence": job.match_confidence,
        "match_reasons": job.match_reasons or [],
        "match_parts": job.match_parts or {},
        "matched_skills": job.matched_skills or [],
        "missing_skills": job.missing_skills or [],
        "blocked": {"kind": blocked[0], "term": blocked[1]}
        if blocked else None,
    }


def _config(db, uid, email) -> tuple[dict, list[dict]]:
    from app.services import search_config
    from app.services import search_profiles
    from app.services.job_service import _store_uid

    own = search_profiles.list_profiles_for(db, uid, email)
    return search_config.resolve_for_request(
        db, _store_uid(uid, email)), own


def browse(db, uid, email, view="all", q="", source="", search_id="",
           min_match=0, max_age_days=0, sort="match", page=1,
           page_size=30) -> dict:
    from app.services.job_service import visible_jobs

    config, own = _config(db, uid, email)
    jobs = matching.apply(
        visible_jobs(db, uid, email), matching.person_for(db, uid, email))
    own_ids = {str(p["id"]) for p in own}

    counts: Counter = Counter()
    rows = []
    seen_prints: set[str] = set()
    cutoff = datetime.utcnow() - timedelta(days=max_age_days) \
        if max_age_days else None
    words = _norm(q).split()
    for job in jobs:
        status = job.status or "new"
        blocked = blocked_by(job, config)
        if blocked:
            counts["blocked"] += 1
            if view != "blocked":
                # Lo ya guardado se respeta aunque despues se bloquee.
                if not (view == "saved" and status == "kept"):
                    continue
        elif view == "blocked":
            continue
        counts[status] += 1
        if view == "deck":
            if status not in ("new", "opened"):
                continue
            # La misma vacante republicada aparece una sola vez.
            if job.fingerprint and job.fingerprint in seen_prints:
                continue
            seen_prints.add(job.fingerprint)
        elif view == "saved" and status != "kept":
            continue
        elif view == "discarded" and status != "discarded":
            continue
        elif view == "all" and status == "discarded":
            continue
        if source and job.source != source:
            continue
        ids = [str(i) for i in job.search_profile_ids or []]
        if search_id == "auto" and not own_ids.intersection(ids):
            continue
        if search_id == "manual" and own_ids.intersection(ids):
            continue
        if search_id not in ("", "auto", "manual") and search_id not in ids:
            continue
        if min_match and (job.match_score or 0) < min_match:
            continue
        when = _when(job)
        if cutoff and when and when < cutoff:
            continue
        if words:
            text = _norm(f"{job.title} {job.company} {job.location} "
                         f"{job.description}")
            if not all(w in text for w in words):
                continue
        rows.append((job, blocked))

    old = datetime(1970, 1, 1)
    if sort == "recent":
        rows.sort(key=lambda r: _found(r[0]) or old, reverse=True)
    else:
        rows.sort(key=lambda r: (
            r[0].match_score if r[0].match_score is not None else -1,
            _when(r[0]) or old), reverse=True)
    page = max(1, page)
    page_size = max(1, min(page_size, 100))
    start = (page - 1) * page_size
    return {
        "items": [_card(j, b) for j, b in rows[start:start + page_size]],
        "total": len(rows), "page": page, "page_size": page_size,
        "counts": dict(counts),
        "sources": sorted({j.source for j in jobs if j.source}),
        "has_profile": not matching.person_for(db, uid, email).is_empty,
    }


def detail(db, uid, email, job_id) -> dict | None:
    from app.services.job_service import get_job_by_id

    job = get_job_by_id(db, job_id, uid=uid, email=email)
    if not job:
        return None
    config, _own = _config(db, uid, email)
    matching.apply([job], matching.person_for(db, uid, email))
    return _card(job, blocked_by(job, config), full=True)


def summary(db, uid, email) -> dict:
    """Numeros de la pantalla de inicio."""
    from app.services import applications
    from app.services import user_store
    from app.services.job_service import _store_uid

    deck = browse(db, uid, email, view="deck", max_age_days=30, page_size=5)
    week = datetime.utcnow() - timedelta(days=7)
    from app.services.job_service import visible_jobs

    new_week = sum(1 for j in visible_jobs(db, uid, email)
                   if (_found(j) or datetime(1970, 1, 1)) >= week)
    apps = user_store.list_all(db, _store_uid(uid, email), "applications")
    applications._adopt_legacy(db, uid, email, apps)
    stages = Counter(a.get("stage") for a in apps.values())
    to_send = [a for a in apps.values() if a.get("stage") == "por_enviar"]
    return {
        "deck_total": deck["total"], "top": deck["items"],
        "found_this_week": new_week,
        "saved": deck["counts"].get("kept", 0),
        "blocked": deck["counts"].get("blocked", 0),
        "applications_to_send": len(to_send),
        "applications_sent": sum(
            stages[s] for s in ("enviada", "en_revision", "entrevista",
                                "oferta", "rechazada")),
        "interviews": stages["entrevista"],
        "has_profile": deck["has_profile"],
    }
