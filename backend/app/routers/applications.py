"""Postulaciones: preparar, responder preguntas, enviar y analizar."""
from typing import Any

from fastapi import APIRouter
from fastapi import Depends
from fastapi import HTTPException
from fastapi import Request
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.services import applications as service
from .common import _profile_identity
from .common import db_read

router = APIRouter()


def _or_404(value):
    if not value:
        raise HTTPException(
            status_code=404, detail="Postulación no encontrada.")
    return value


@router.get("/applications")
def list_applications(request: Request, db: Session = Depends(get_db)):
    uid, email = _profile_identity(request)
    return db_read(lambda: {
        "stages": [{"id": k, "label": v} for k, v in service.STAGES.items()],
        "items": service.list_all(db, uid, email),
    }, "leer las postulaciones")


@router.get("/applications/analysis")
def applications_analysis(request: Request, db: Session = Depends(get_db)):
    uid, email = _profile_identity(request)
    return db_read(lambda: service.analysis(db, uid, email),
                   "analizar las postulaciones")


@router.get("/applications/{job_id}")
def get_application(job_id: str, request: Request,
                    db: Session = Depends(get_db)):
    uid, email = _profile_identity(request)
    return service.public(
        db, _or_404(service.get(db, uid, email, job_id)), uid, email)


@router.post("/applications/{job_id}", status_code=201)
def start_application(job_id: str, request: Request, sent: bool = False,
                      db: Session = Depends(get_db)):
    """Deslizar a la derecha: registra, genera el PDF y las preguntas.

    `?sent=true`: ya se postulo en el portal; solo queda registrada."""
    from app.services.job_service import get_job_by_id

    uid, email = _profile_identity(request)
    job = get_job_by_id(db, job_id, uid=uid, email=email)
    if not job:
        raise HTTPException(status_code=404, detail="Oferta no encontrada.")
    from app.services import matching

    matching.apply([job], matching.person_for(db, uid, email))
    return service.start(db, uid, email, job, sent=sent)


@router.patch("/applications/{job_id}")
def update_application(job_id: str, payload: dict[str, Any],
                       request: Request, db: Session = Depends(get_db)):
    uid, email = _profile_identity(request)
    try:
        return _or_404(service.update(
            db, uid, email, job_id,
            stage=payload.get("stage"), note=payload.get("note")))
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))


@router.delete("/applications/{job_id}", status_code=204)
def delete_application(job_id: str, request: Request,
                       db: Session = Depends(get_db)):
    uid, email = _profile_identity(request)
    _or_404(service.remove(db, uid, email, job_id))


@router.put("/applications/{job_id}/answers")
def answer_questions(job_id: str, payload: dict[str, Any], request: Request,
                     db: Session = Depends(get_db)):
    uid, email = _profile_identity(request)
    answers = payload.get("answers")
    if not isinstance(answers, dict):
        raise HTTPException(status_code=400, detail="Faltan las respuestas.")
    return _or_404(service.answer(
        db, uid, email, job_id, answers,
        remember=bool(payload.get("remember", True))))


@router.post("/applications/{job_id}/answers/auto")
def auto_answer(job_id: str, request: Request,
                db: Session = Depends(get_db)):
    """Responde las preguntas pendientes con lo que dice el perfil."""
    uid, email = _profile_identity(request)
    return _or_404(service.auto_answer(db, uid, email, job_id))


@router.post("/applications/{job_id}/questions", status_code=201)
def add_question(job_id: str, payload: dict[str, Any], request: Request,
                 db: Session = Depends(get_db)):
    uid, email = _profile_identity(request)
    try:
        return _or_404(service.add_question(
            db, uid, email, job_id, payload.get("text") or ""))
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))


@router.delete("/applications/{job_id}/questions/{question_id}")
def remove_question(job_id: str, question_id: str, request: Request,
                    db: Session = Depends(get_db)):
    uid, email = _profile_identity(request)
    return _or_404(service.remove_question(
        db, uid, email, job_id, question_id))


@router.post("/applications/{job_id}/cv", status_code=202)
def rebuild_cv(job_id: str, request: Request, db: Session = Depends(get_db)):
    """Vuelve a generar el PDF (perfil corregido o fallo anterior)."""
    uid, email = _profile_identity(request)
    app = _or_404(service.get(db, uid, email, job_id))
    service.prepare_cv(db, uid, email, app, force=True)
    return service.public(db, app, uid, email)
