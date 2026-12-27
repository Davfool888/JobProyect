"""Busqueda automatica y continua de vacantes.

Cada perfil activo se ejecuta segun su frecuencia (defecto 10 min).
Corre en el backend (nube), nunca en el navegador: con el PC apagado
las busquedas continuan mientras el backend este disponible.

Diseno anti-solapamiento:
- Lock en memoria (un solo proceso).
- Guardia persistida: un perfil con last_run_status == "running" y
  last_run_at reciente (< 30 min) se omite; tras 30 min se reintenta.
"""
from __future__ import annotations

import logging
import os
import threading
import time
from datetime import datetime
from datetime import timedelta

logger = logging.getLogger(__name__)

# Si una ejecucion murio hace mas de esto, se considera liberado el lock.
STALE_RUNNING_MINUTES = 30
# Maximo de queries por perfil y ejecucion (titulo + keywords).
MAX_QUERIES_PER_RUN = 10

_lock = threading.Lock()
_running_profiles: set[str] = set()
_scheduler = None
_last_tick: dict = {"at": None, "profiles": 0, "new": 0, "error": None}
# Hay alguna busqueda automatica encendida (lo actualiza cada tick).
_any_active = False


def _new_db():
    """Sesion/handle fresca para el scheduler (fuera de requests)."""
    from app.config import DB_BACKEND

    if DB_BACKEND == "firestore":
        from app.database.firestore_client import FirestoreDatabase

        return FirestoreDatabase(), False
    from app.database.connection import SessionLocal

    return SessionLocal(), True


def _close_db(db, needs_close: bool) -> None:
    if needs_close:
        try:
            db.close()
        except Exception:  # noqa: BLE001
            pass


def _profile_is_locked(profile: dict, now: datetime) -> bool:
    if str(profile.get("id")) in _running_profiles:
        return True
    if profile.get("last_run_status") == "running":
        from app.database.firestore_client import as_naive_utc

        started = as_naive_utc(profile.get("last_run_at"))
        if started is not None and now - started < timedelta(
                minutes=STALE_RUNNING_MINUTES):
            return True
    return False


def build_queries(profile: dict) -> list[str]:
    """Titulo + palabras relacionadas, sin duplicados."""
    queries = []
    for query in [profile.get("title"), *(profile.get("keywords") or [])]:
        text = str(query or "").strip()
        if text and text.lower() not in {q.lower() for q in queries}:
            queries.append(text)
    return queries[:MAX_QUERIES_PER_RUN]


def _portal_errors(errors: list[str]) -> str | None:
    """Que portales fallaron, para contarselo a la persona."""
    from app.scraper.registry import SOURCES

    failed = {e.split("/")[0].split(":")[0].split()[-1] for e in errors}
    names = sorted(failed & set(SOURCES))
    return ", ".join(names) or None


def run_profile(profile_id, *, db=None, uid: str | None = None, email: str | None = None) -> dict:
    """Ejecuta un perfil: scraping + dedup + analisis. Devuelve resumen."""
    from app.services import job_service as jobs
    from app.services import search_orchestrator as orch
    from app.services import search_profiles as profiles

    owns_db = db is None
    if owns_db:
        db, needs_close = _new_db()
    else:
        needs_close = False
    started_at = datetime.utcnow()
    summary = {
        "profile_id": str(profile_id), "found": 0, "new": 0,
        "analyzed": 0, "relevant": 0, "errors": [],
        "fit_filtered": {}, "telegram": {"sent": 0, "skipped": 0,
                                         "errors": []},
    }
    try:
        profile = profiles.get_profile(db, profile_id)
        if not profile:
            summary["errors"].append("perfil no existe")
            return summary
        if not profile.get("active"):
            summary["errors"].append("perfil inactivo")
            return summary
        if _profile_is_locked(profile, started_at):
            summary["errors"].append("ejecucion en curso (omitido)")
            return summary

        _running_profiles.add(str(profile_id))
        try:
            profiles.touch_run(
                db, profile_id, status="running", now=started_at
            )
            user_profile = jobs.get_profile(db, uid=uid, email=email)
            queries = build_queries(profile)
            sources = profile.get("sources") or ["computrabajo"]
            location = profile.get("location")
            max_age_days = int(profile.get("max_age_days") or 0)
            # Ajuste jerarquico perfil > global (Dashboard/automaticas).
            from app.services.search_config import resolve_for_request

            fit_config = resolve_for_request(
                db, jobs._store_uid(uid, email), profile)
            fit_discarded: dict = {}
            all_rows: list = []

            for source in sources:
                try:
                    scraper = orch.resolve_scraper(source)
                except ValueError as error:
                    summary["errors"].append(f"{source}: {error}")
                    continue
                rows: list = []
                for query in queries:
                    try:
                        found = orch.scrape_with(
                            scraper, source, query, max_pages=1,
                            location=location,
                        )
                    except Exception as error:  # noqa: BLE001
                        summary["errors"].append(
                            f"{source}/{query}: {str(error)[:150]}"
                        )
                        logger.warning(
                            "Scheduler %s/%s fallo: %s",
                            source, query, error,
                        )
                        continue
                    # Antigüedad del perfil: lo viejo ni se guarda.
                    found = orch.filter_by_age(found, max_age_days)
                    found, _fit = orch.filter_by_fit(found, fit_config)
                    for reason, count in _fit.items():
                        fit_discarded[reason] = fit_discarded.get(
                            reason, 0) + count
                    summary["found"] += len(found)
                    try:
                        saved = orch.save_batch(
                            db, found, search_query=query,
                            search_profile_id=str(profile_id),
                            uid=uid, email=email,
                        )
                    except Exception as error:  # noqa: BLE001
                        summary["errors"].append(
                            f"guardado {source}/{query}: {str(error)[:150]}"
                        )
                        continue
                    rows.extend(saved)
                    time.sleep(0.5)
                if rows:
                    try:
                        stats = orch.analyze_batch(
                            db, scraper=scraper, profile=user_profile,
                            rows=rows, max_details=8, delay=0.5,
                            uid=uid, email=email,
                        )
                        summary["analyzed"] += stats["analyzed"]
                        summary["relevant"] += stats["relevant"]
                    except Exception as error:  # noqa: BLE001
                        summary["errors"].append(
                            f"analisis {source}: {str(error)[:150]}"
                        )

            # Nuevas = vistas por primera vez en esta ejecucion.
            new_ids = _count_new(db, started_at, str(profile_id))
            summary["new"] = len(new_ids)
            summary["fit_filtered"] = dict(fit_discarded)
            if profile.get("auto_prepare") and new_ids:
                try:
                    from app.services import applications

                    summary["prepared"] = applications.prepare_best(
                        db, uid, email, new_ids, profile["auto_prepare"])
                except Exception as error:  # noqa: BLE001
                    logger.warning("No se prepararon ofertas: %s", error)
            # Telegram: ofertas nuevas (y recordatorios) al dueño.
            # Jamas rompe la busqueda: todo fallo queda en el resumen.
            try:
                from app.services import telegram as _tg

                summary["telegram"] = _tg.notify_new_jobs(
                    db, uid, list(new_ids), email=email,
                    profile_id=str(profile_id), since=started_at)
            except Exception as error:  # noqa: BLE001
                summary["telegram"] = {"sent": 0, "skipped": 0,
                                       "errors": [str(error)[:150]]}
            profiles.touch_run(
                db, profile_id, status="ok", found=summary["found"],
                new=summary["new"], now=datetime.utcnow(),
                error=_portal_errors(summary["errors"]),
            )
        finally:
            _running_profiles.discard(str(profile_id))
        return summary
    finally:
        if owns_db:
            _close_db(db, needs_close)


def run_due_profiles(*, db=None) -> dict:
    """Ejecuta perfiles activos vencidos (next_run_at <= ahora)."""
    global _any_active
    from app.services import search_profiles as profiles

    owns_db = db is None
    if owns_db:
        db, needs_close = _new_db()
    else:
        needs_close = False
    now = datetime.utcnow()
    result = {"at": now.isoformat(), "ran": [], "skipped": 0, "error": None}
    try:
        found = profiles.list_profiles(db)
        _any_active = any(
            p.get("active") and not p.get("is_demo") for p in found)
        for profile in found:
            if not profile.get("active"):
                continue
            next_run = profile.get("next_run_at")
            if next_run:
                from app.database.firestore_client import as_naive_utc

                due_at = as_naive_utc(next_run)
                if due_at is not None and due_at > now:
                    continue
            if profile.get("is_demo"):
                continue  # La demostracion no consulta los portales.
            from app.services.user_service import owner_identity

            uid, email = owner_identity(db, profile.get("owner_uid"))
            summary = run_profile(
                profile["id"], db=db, uid=uid, email=email)
            result["ran"].append({
                "profile_id": profile["id"],
                "name": profile.get("name"),
                "found": summary["found"],
                "new": summary["new"],
                "errors": len(summary["errors"]),
            })
        _last_tick.update({
            "at": now.isoformat(),
            "profiles": len(result["ran"]),
            "new": sum(r["new"] for r in result["ran"]),
            "error": None,
        })
    except Exception as error:  # noqa: BLE001
        logger.exception("Tick del scheduler fallo")
        result["error"] = str(error)[:300]
        _last_tick.update({
            "at": now.isoformat(), "profiles": 0, "new": 0,
            "error": result["error"],
        })
    finally:
        if owns_db:
            _close_db(db, needs_close)
    return result


def _tick_job() -> None:
    with _lock:
        # Fase 4: no ejecuta inline (bloquearia el hilo del scheduler
        # si un tick tarda mas que el intervalo). Encola coalescido;
        # el worker unico lo procesa y actualiza _last_tick al terminar.
        from app.services import run_queue as queue

        queue.submit_tick(wait=False)


def _public_health_url() -> str | None:
    """Direccion publica que Render le informa al servidor."""
    from app.config import KEEP_AWAKE

    base = (os.getenv("RENDER_EXTERNAL_URL") or "").strip().rstrip("/")
    return f"{base}/health" if base and KEEP_AWAKE else None


def _keep_awake_job() -> None:
    """El plan gratuito de Render duerme el servidor tras 15 minutos sin
    visitas, y dormido no busca. Mientras haya una busqueda encendida se
    visita a si mismo; sin busquedas se deja dormir."""
    url = _public_health_url()
    if not url or not _any_active:
        return
    try:
        import requests

        requests.get(url, timeout=30)
    except Exception as error:  # noqa: BLE001
        logger.warning("No se pudo mantener despierto: %s",
                       type(error).__name__)


def start_scheduler() -> bool:
    """Inicia el scheduler en proceso (idempotente). Devuelve False si
    esta deshabilitado por configuracion."""
    global _scheduler
    from app.config import SCHEDULER_ENABLED
    from app.config import SCHEDULER_INTERVAL_SECONDS

    if not SCHEDULER_ENABLED:
        logger.info("Scheduler deshabilitado (SCHEDULER_ENABLED=false).")
        return False
    if _scheduler is not None:
        return True
    try:
        from apscheduler.schedulers.background import BackgroundScheduler
    except ImportError:
        logger.warning("apscheduler no instalado; scheduler inactivo.")
        return False
    _scheduler = BackgroundScheduler(timezone="UTC", daemon=True)
    _scheduler.add_job(
        _tick_job, "interval", seconds=max(60, SCHEDULER_INTERVAL_SECONDS),
        id="search_tick", max_instances=1, coalesce=True,
        misfire_grace_time=300,
    )
    if _public_health_url():
        _scheduler.add_job(
            _keep_awake_job, "interval", minutes=10, id="keep_awake",
            max_instances=1, coalesce=True, misfire_grace_time=300,
        )
    _scheduler.start()
    logger.info("Scheduler iniciado (tick cada %ss).",
                max(60, SCHEDULER_INTERVAL_SECONDS))
    return True


def stop_scheduler() -> None:
    global _scheduler
    if _scheduler is not None:
        try:
            _scheduler.shutdown(wait=False)
        except Exception:  # noqa: BLE001
            pass
        _scheduler = None


def scheduler_status() -> dict:
    from app.config import SCHEDULER_ENABLED
    from app.config import SCHEDULER_INTERVAL_SECONDS

    try:
        from app.services import run_queue as queue

        queue_info = queue.queue_status()
    except Exception:  # noqa: BLE001
        queue_info = {"pending": 0, "running": 0,
                      "worker_alive": False, "stored": 0}
    return {
        "enabled": bool(SCHEDULER_ENABLED and _scheduler is not None),
        "configured": bool(SCHEDULER_ENABLED),
        "interval_seconds": max(60, SCHEDULER_INTERVAL_SECONDS),
        "running_profiles": sorted(_running_profiles),
        "last_tick": dict(_last_tick),
        "queue": queue_info,
    }


def _count_new(db, started_at: datetime, profile_id: str) -> set[str]:
    """Ids con first_seen_at dentro de esta ejecucion (solo nuevas)."""
    import json

    from app.database.firestore_client import as_naive_utc
    from app.services import job_service as jobs

    fresh: set[str] = set()
    for row in jobs.iter_all_jobs(db, limit=5000):
        first = as_naive_utc(row.first_seen_at)
        profiles = row.search_profile_ids or []
        if isinstance(profiles, str):
            try:
                profiles = json.loads(profiles)
            except ValueError:
                profiles = []
        if str(profile_id) not in [str(p) for p in (profiles or [])]:
            continue
        if first is not None and first >= started_at:
            fresh.add(row.id)
    return fresh
