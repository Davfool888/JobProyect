"""Postulaciones de cada usuario: preparar, responder, enviar, seguir.

Al deslizar "postularme" la app deja TODO listo en segundos: hoja de
vida adaptada en PDF, preguntas por responder (con lo que ya se sabe) y
enlace de la oferta. El envio final ocurre en la cuenta del usuario en el
portal: la app no tiene ni pide sus contraseñas, y una postulacion solo
queda "enviada" cuando el usuario lo confirma. Nunca se finge un envio.
"""
from __future__ import annotations

from collections import Counter
from datetime import datetime
from datetime import timedelta
import hashlib
import logging
import re
import threading
import unicodedata

from app.scraper.normalize import pay_and_modality
from app.services import auto_answers
from app.services import user_store
from app.services.offers import place

logger = logging.getLogger(__name__)

# id -> etiqueta. El orden es el del embudo.
STAGES: dict[str, str] = {
    "por_enviar": "Por enviar",
    "enviada": "Enviada",
    "en_revision": "En revisión",
    "entrevista": "Entrevista",
    "oferta": "Oferta recibida",
    "rechazada": "No seleccionada",
    "retirada": "Retirada",
}
_AFTER_SENT = ("enviada", "en_revision", "entrevista", "oferta", "rechazada")
_ANSWERED = ("en_revision", "entrevista", "oferta", "rechazada")
_LEGACY = {"pendiente": "por_enviar", "iniciada": "por_enviar",
           "aplicada": "enviada", "entrevista": "entrevista",
           "rechazada": "rechazada", "proceso terminado": "rechazada"}


def _now() -> str:
    return datetime.utcnow().isoformat(timespec="seconds")


def _plain(text) -> str:
    value = unicodedata.normalize("NFKD", str(text or "").lower())
    value = "".join(c for c in value if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", " ", value).strip()


def question_id(text: str) -> str:
    return hashlib.sha1(_plain(text).encode()).hexdigest()[:12]


# ---------------------------------------------------------------- preguntas

def _question(text: str, source: str, key: str | None = None,
              kind: str = "text", options: list[str] | None = None,
              hint: str = "") -> dict:
    return {"id": key or question_id(text), "text": text, "source": source,
            "kind": kind, "options": options or [], "hint": hint,
            "answer": ""}


def questions_from_text(description: str | None) -> list[dict]:
    """Preguntas que la empresa escribio en la propia oferta."""
    out: dict[str, dict] = {}
    for raw in re.findall(r"¿([^¿?\n]{12,220})\?", str(description or "")):
        text = "¿" + " ".join(raw.split()) + "?"
        # Ganchos publicitarios, no preguntas de seleccion.
        if re.search(r"(?i)est[aá]s? (buscando|list)|quieres|te gustar|"
                     r"te apasiona|qu[eé] (te )?(\w+ )?(ofrecemos|esperas|buscamos|"
                     r"har[aá]s|necesitas)|por ?qu[eé] (trabajar|elegir|"
                     r"unirte)|c[oó]mo (postular|aplicar)|te interesa|"
                     r"te imaginas|cumples|eres t[uú]|sue[nñ]as|"
                     r"qui[eé]nes somos|te identificas", text):
            continue
        out.setdefault(question_id(text), _question(text, "empresa"))
    return list(out.values())[:10]


def usual_questions(job, matched: list[str]) -> list[dict]:
    """Las que casi todos los portales hacen al postularse."""
    text = _plain(f"{job.title} {job.description}")
    out = [
        _question("¿Cuál es tu aspiración salarial mensual?", "habitual",
                  "salario", hint="En pesos colombianos"),
        _question("¿Qué disponibilidad tienes para empezar?", "habitual",
                  "disponibilidad", "choice",
                  ["Inmediata", "En una semana", "En dos semanas",
                   "En un mes"]),
        _question("¿Cuántos años de experiencia tienes en este cargo?",
                  "habitual", "experiencia"),
        _question("¿En qué ciudad vives?", "habitual", "ciudad"),
    ]
    for skill in matched[:2]:
        out.append(_question(
            f"¿Cuánta experiencia tienes con {skill}?", "habitual",
            f"exp-{question_id(skill)}"))
    if "ingles" in text or "english" in text:
        out.append(_question("¿Qué nivel de inglés tienes?", "habitual",
                             "ingles", "choice",
                             ["Básico", "Intermedio", "Avanzado", "Nativo"]))
    if "viajar" in text or "trasladar" in text or "desplazarse" in text:
        out.append(_question("¿Puedes viajar o trasladarte?", "habitual",
                             "traslado", "choice", ["Sí", "No"]))
    if "vehiculo propio" in text or "moto propia" in text:
        out.append(_question("¿Tienes vehículo o moto propia?", "habitual",
                             "vehiculo", "choice", ["Sí", "No"]))
    return out


def _person(db, uid, email, store_uid) -> tuple[dict, dict, dict[str, str]]:
    """Perfil plano, perfil detallado y lo que ya respondio antes."""
    from app.services.job_service import get_profile_for
    from app.services.job_service import get_rich_profile_for

    saved = {
        key: data["answer"] for key, data in
        user_store.list_all(db, store_uid, "answers").items()
        if data.get("answer")}
    return (get_profile_for(db, uid, email) or {},
            get_rich_profile_for(db, uid, email) or {}, saved)


def _fill(questions: list[dict], person) -> None:
    """Responde lo que el perfil permite y lo marca para revisarlo."""
    flat, rich, saved = person
    for question in questions:
        if (question.get("answer") or "").strip():
            continue
        found = auto_answers.suggest(question, flat, rich, saved)
        options = question.get("options") or []
        if found and (not options or found in options):
            question["answer"] = found
            question["auto"] = question["id"] not in saved


# ------------------------------------------------------------------ helpers

def _event(app: dict, kind: str, **extra) -> None:
    app.setdefault("events", []).append(
        {"at": _now(), "type": kind, **extra})


def _contact_email(description) -> str | None:
    found = re.findall(
        r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}",
        str(description or ""))
    return found[0].rstrip(".") if found else None


def _save(db, store_uid, app: dict) -> dict:
    app["updated_at"] = _now()
    user_store.put(db, store_uid, "applications", app["job_id"], app)
    return app


def _cv_state(db, app: dict, uid, email) -> dict:
    """Estado real del PDF de esta oferta (lo dice el disco)."""
    from app.adapt.jobs import get_adapt_status

    if app.get("cv_error"):
        return {"status": "error", "message": app["cv_error"]}
    try:
        state = get_adapt_status(db, app["job_id"], uid, email)
    except Exception:  # noqa: BLE001
        return {"status": "idle"}
    status = state.get("status", "idle")
    out = {"status": status}
    if status == "error":
        out["message"] = (state.get("error") or {}).get("message", "")
    report = (state.get("result") or {}).get("ats")
    if status == "done" and report:
        out["report"] = report
    return out


def public(db, app: dict, uid, email) -> dict:
    questions = app.get("questions") or []
    stage = app.get("stage") or "por_enviar"
    return {
        **app, "stage": stage, "stage_label": STAGES.get(stage, stage),
        "cv": _cv_state(db, app, uid, email),
        "pending_questions": sum(
            1 for q in questions if not (q.get("answer") or "").strip()),
    }


# ----------------------------------------------------------------- acciones

def get(db, uid, email, job_id) -> dict | None:
    from app.services.job_service import _store_uid

    return user_store.get(
        db, _store_uid(uid, email), "applications", str(job_id))


def start(db, uid, email, job, make_cv: bool = True,
          sent: bool = False) -> dict:
    """Crea la postulacion (idempotente) y deja el PDF generandose.

    Con `sent` la persona ya se postulo por su cuenta en el portal: solo
    se registra, sin preguntas ni PDF."""
    from app.services.job_service import _store_uid
    from app.services.job_service import update_job_status

    store_uid = _store_uid(uid, email)
    app = user_store.get(db, store_uid, "applications", job.id)
    created = app is None
    if created or app.get("stage") == "retirada":
        questions = []
        if not sent:
            questions = questions_from_text(
                job.description) + usual_questions(
                    job, list(job.matched_skills or []))
            _fill(questions, _person(db, uid, email, store_uid))
        app = {
            "job_id": str(job.id), "title": job.title or "",
            "company": job.company or "", "location": place(job.location),
            "salary": pay_and_modality(job.salary, job.modality)[0],
            "source": job.source or "",
            "url": job.url or "", "match_score": job.match_score,
            "contact_email": _contact_email(job.description),
            "stage": "por_enviar", "questions": questions,
            "created_at": _now(), "sent_at": None, "note": "",
            "events": (app or {}).get("events") or [],
        }
        _event(app, "creada")
        _save(db, store_uid, app)
        update_job_status(db, job, "applied", uid=uid, email=email,
                          application_status="por_enviar")
    if sent:
        if app.get("stage") != "por_enviar":
            return public(db, app, uid, email)  # Ya estaba registrada.
        return update(db, uid, email, job.id, stage="enviada")
    if make_cv:
        prepare_cv(db, uid, email, app)
        _check_link_later(store_uid, app["job_id"], app["url"])
    return public(db, app, uid, email)


PREPARE_PER_RUN = 5


def prepare_best(db, uid, email, job_ids, min_match: int) -> int:
    """Deja listas (PDF y respuestas) las mejores ofertas nuevas de una
    busqueda. No envia nada: quedan en "Por enviar"."""
    from app.services import job_service as jobs
    from app.services import matching

    found = [job for job in (jobs.get_job_by_id(db, i) for i in job_ids)
             if job is not None]
    matching.apply(found, matching.person_for(db, uid, email))
    best = sorted((job for job in found
                   if (job.match_score or 0) >= min_match),
                  key=lambda job: job.match_score, reverse=True)
    for job in best[:PREPARE_PER_RUN]:
        start(db, uid, email, job)
    return len(best[:PREPARE_PER_RUN])


def prepare_cv(db, uid, email, app: dict, force: bool = False) -> None:
    from app.adapt.jobs import get_adapt_status
    from app.adapt.jobs import prevalidate_adapt_job
    from app.adapt.jobs import start_adapt_job
    from app.adapt.service import AdaptError
    from app.services.job_service import _store_uid

    error = None
    try:
        prevalidate_adapt_job(db, app["job_id"], uid, email)
        state = get_adapt_status(db, app["job_id"], uid, email)
        if force or state.get("status") not in ("done", "processing"):
            start_adapt_job(app["job_id"], uid, email)
    except AdaptError as exc:
        error = str(exc)
    if error != app.get("cv_error"):
        app["cv_error"] = error
        _save(db, _store_uid(uid, email), app)


def _check_link_later(store_uid, job_id: str, url: str) -> None:
    """Avisa si la oferta ya cerro (404/410), sin frenar la respuesta."""
    if not str(url).startswith("http") or "linkedin.com" in url:
        return

    def work() -> None:
        import requests

        from app.config import USER_AGENT
        from app.scheduler import _close_db
        from app.scheduler import _new_db

        try:
            code = requests.get(url, timeout=15, stream=True, headers={
                "User-Agent": USER_AGENT}).status_code
        except Exception:  # noqa: BLE001
            return
        if code not in (404, 410):
            return
        db, needs_close = _new_db()
        try:
            app = user_store.get(db, store_uid, "applications", job_id)
            if app:
                app["closed"] = True
                _save(db, store_uid, app)
        finally:
            _close_db(db, needs_close)

    threading.Thread(target=work, daemon=True).start()


def answer(db, uid, email, job_id, answers: dict,
           remember: bool = True) -> dict | None:
    from app.services.job_service import _store_uid

    store_uid = _store_uid(uid, email)
    app = user_store.get(db, store_uid, "applications", str(job_id))
    if app is None:
        return None
    for question in app.get("questions") or []:
        if question["id"] not in answers:
            continue
        text = str(answers[question["id"]] or "").strip()[:2000]
        question["answer"] = text
        question["auto"] = False
        if remember and text:
            user_store.put(db, store_uid, "answers", question["id"], {
                "question": question["text"], "answer": text,
                "updated_at": _now()})
    _save(db, store_uid, app)
    return public(db, app, uid, email)


def add_question(db, uid, email, job_id, text: str) -> dict | None:
    """Una pregunta que el portal mostro al postularse."""
    from app.services.job_service import _store_uid

    text = " ".join(str(text or "").split())[:400]
    if len(text) < 4:
        raise ValueError("Escribe la pregunta que te hizo la empresa.")
    store_uid = _store_uid(uid, email)
    app = user_store.get(db, store_uid, "applications", str(job_id))
    if app is None:
        return None
    question = _question(text, "empresa")
    if question["id"] not in {q["id"] for q in app["questions"]}:
        _fill([question], _person(db, uid, email, store_uid))
        app["questions"].insert(0, question)
        _save(db, store_uid, app)
    return public(db, app, uid, email)


def auto_answer(db, uid, email, job_id) -> dict | None:
    """Responde las pendientes con el perfil de hoy y, si la persona
    tiene una clave de IA, con borradores comprobados."""
    from app.ai import user_llm
    from app.services.job_service import _store_uid

    store_uid = _store_uid(uid, email)
    app = user_store.get(db, store_uid, "applications", str(job_id))
    if app is None:
        return None
    person = _person(db, uid, email, store_uid)
    questions = app.get("questions") or []
    _fill(questions, person)
    left = [q for q in questions if not (q.get("answer") or "").strip()]
    client = user_llm.for_user(db, uid) if left else None
    if client:
        try:
            drafts = auto_answers.with_ai(client, left, *person[:2], app)
        except (user_llm.UserLLMError, ValueError) as error:
            logger.warning("Borradores de respuestas: %s", error)
            drafts = {}
        # La IA tarda: se relee para no pisar lo que la persona escribio.
        app = user_store.get(
            db, store_uid, "applications", str(job_id)) or app
        _fill(app.get("questions") or [], person)
        for question in app.get("questions") or []:
            if drafts.get(question["id"]) \
                    and not (question.get("answer") or "").strip():
                question["answer"] = drafts[question["id"]]
                question["auto"] = True
    app["auto_answered"] = True
    _save(db, store_uid, app)
    return {**public(db, app, uid, email), "ai_available": bool(client)}


def remove_question(db, uid, email, job_id, qid: str) -> dict | None:
    from app.services.job_service import _store_uid

    store_uid = _store_uid(uid, email)
    app = user_store.get(db, store_uid, "applications", str(job_id))
    if app is None:
        return None
    app["questions"] = [q for q in app["questions"] if q["id"] != qid]
    _save(db, store_uid, app)
    return public(db, app, uid, email)


def update(db, uid, email, job_id, stage: str | None = None,
           note: str | None = None) -> dict | None:
    from app.services.job_service import _store_uid
    from app.services.job_service import get_job_by_id
    from app.services.job_service import update_job_status

    if stage is not None and stage not in STAGES:
        raise ValueError("Estado de postulación desconocido.")
    store_uid = _store_uid(uid, email)
    app = user_store.get(db, store_uid, "applications", str(job_id))
    if app is None:
        return None
    if note is not None:
        app["note"] = str(note)[:4000]
    if stage and stage != app.get("stage"):
        _event(app, "etapa", stage=stage, previous=app.get("stage"))
        app["stage"] = stage
        if stage in _AFTER_SENT and not app.get("sent_at"):
            app["sent_at"] = _now()
        if stage == "por_enviar":
            app["sent_at"] = None
        job = get_job_by_id(db, job_id, uid=uid, email=email)
        if job:
            update_job_status(db, job, "applied", uid=uid, email=email,
                              application_status=stage)
    _save(db, store_uid, app)
    return public(db, app, uid, email)


def remove(db, uid, email, job_id) -> bool:
    """Deshacer: borra la postulacion y la oferta vuelve a "nueva"."""
    from app.services import cv_files
    from app.services.job_service import _store_uid
    from app.services.job_service import get_job_by_id
    from app.services.job_service import update_job_status

    done = user_store.delete(
        db, _store_uid(uid, email), "applications", str(job_id))
    job = get_job_by_id(db, job_id, uid=uid, email=email)
    if done and job:
        update_job_status(db, job, "new", uid=uid, email=email)
    if done:
        cv_files.drop_adapted(db, job_id, uid, email)
    return done


def _adopt_legacy(db, uid, email, apps: dict[str, dict]) -> None:
    """Ofertas marcadas "postulada" antes de existir este registro."""
    from app.services.job_service import _store_uid
    from app.services.job_service import get_all_jobs

    for job in get_all_jobs(db, limit=5000, status="applied",
                            uid=uid, email=email):
        if str(job.id) in apps:
            continue
        stage = job.application_status or "iniciada"
        stage = stage if stage in STAGES else _LEGACY.get(
            stage.strip().lower(), "por_enviar")
        when = (job.applied_at.isoformat(timespec="seconds")
                if isinstance(job.applied_at, datetime)
                else str(job.applied_at or "") or _now())
        app = {
            "job_id": str(job.id), "title": job.title or "",
            "company": job.company or "", "location": place(job.location),
            "salary": pay_and_modality(job.salary, job.modality)[0],
            "source": job.source or "",
            "url": job.url or "", "match_score": None,
            "contact_email": _contact_email(job.description),
            "stage": stage, "questions": [], "created_at": when,
            "sent_at": when if stage in _AFTER_SENT else None,
            "note": "", "events": [{"at": when, "type": "creada"}],
        }
        _save(db, _store_uid(uid, email), app)
        apps[str(job.id)] = app


def list_all(db, uid, email) -> list[dict]:
    from app.services.job_service import _store_uid

    apps = user_store.list_all(db, _store_uid(uid, email), "applications")
    _adopt_legacy(db, uid, email, apps)
    rows = sorted(apps.values(), key=lambda a: a.get("created_at") or "",
                  reverse=True)
    return [public(db, app, uid, email) for app in rows]


# ----------------------------------------------------------------- analisis

def _reached(app: dict, stage: str) -> bool:
    return app.get("stage") == stage or any(
        e.get("stage") == stage for e in app.get("events") or [])


def analysis(db, uid, email) -> dict:
    """Numeros de MIS postulaciones. Todo sale de lo registrado."""
    from app.services.job_service import _store_uid

    apps = user_store.list_all(db, _store_uid(uid, email), "applications")
    _adopt_legacy(db, uid, email, apps)
    rows = [a for a in apps.values() if a.get("stage") != "retirada"]
    sent = [a for a in rows if a.get("sent_at")]
    answered = [a for a in sent
                if any(_reached(a, s) for s in _ANSWERED)]
    interviews = [a for a in sent
                  if _reached(a, "entrevista") or _reached(a, "oferta")]
    offers = [a for a in sent if _reached(a, "oferta")]
    now = datetime.utcnow()

    def when(app, key="sent_at"):
        try:
            return datetime.fromisoformat(app.get(key) or "")
        except ValueError:
            return None

    monday = (now - timedelta(days=now.weekday())).date()
    weeks = [monday - timedelta(weeks=i) for i in range(7, -1, -1)]
    per_week = Counter(
        (d - timedelta(days=d.weekday())).date()
        for d in (when(a) for a in sent) if d)

    def group(key_of) -> list[dict]:
        table: dict[str, dict] = {}
        for app in sent:
            key = key_of(app)
            if not key:
                continue
            row = table.setdefault(
                key, {"label": key, "sent": 0, "answered": 0,
                      "interviews": 0})
            row["sent"] += 1
            row["answered"] += app in answered
            row["interviews"] += app in interviews
        return sorted(table.values(), key=lambda r: -r["sent"])

    def band(app):
        value = app.get("match_score")
        if value is None:
            return None
        return ("75 % o más" if value >= 75 else
                "50 a 74 %" if value >= 50 else "Menos de 50 %")

    waits = []
    for app in answered:
        first = next((e for e in app.get("events") or []
                      if e.get("stage") in _ANSWERED), None)
        start_at = when(app)
        if first and start_at:
            try:
                waits.append((datetime.fromisoformat(first["at"])
                              - start_at).total_seconds() / 86400)
            except ValueError:
                pass
    quiet = [a for a in sent if a.get("stage") == "enviada"
             and when(a) and (now - when(a)).days >= 14]

    def rate(part, whole):
        return round(100 * len(part) / len(whole)) if whole else None

    return {
        "total": len(rows), "to_send": len(rows) - len(sent),
        "sent": len(sent), "answered": len(answered),
        "interviews": len(interviews), "offers": len(offers),
        "response_rate": rate(answered, sent),
        "interview_rate": rate(interviews, sent),
        "avg_days_to_answer": round(sum(waits) / len(waits), 1)
        if waits else None,
        "sent_this_week": per_week.get(monday, 0),
        "per_week": [{"week": w.isoformat(), "count": per_week.get(w, 0)}
                     for w in weeks],
        "by_stage": [
            {"stage": key, "label": label,
             "count": sum(a.get("stage") == key for a in rows)}
            for key, label in STAGES.items() if key != "retirada"],
        "by_source": group(lambda a: a.get("source")),
        "by_match": group(band),
        "without_answer": [
            {"job_id": a["job_id"], "title": a["title"],
             "company": a["company"], "days": (now - when(a)).days}
            for a in sorted(quiet, key=lambda a: a["sent_at"])[:10]],
    }
