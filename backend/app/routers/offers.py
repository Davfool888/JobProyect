"""Ofertas para la persona de la sesion (mazo, lista, guardadas)."""
from fastapi import APIRouter
from fastapi import Depends
from fastapi import HTTPException
from fastapi import Query
from fastapi import Request
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.services import offers
from .common import _profile_identity
from .common import db_read

router = APIRouter()


@router.get("/offers")
def browse_offers(
    request: Request,
    view: str = Query("all", pattern="^(deck|all|saved|discarded|blocked)$"),
    q: str = Query("", max_length=120),
    source: str = "",
    search_id: str = "",
    min_match: int = Query(0, ge=0, le=100),
    max_age_days: int = Query(0, ge=0, le=365),
    sort: str = Query("match", pattern="^(match|recent)$"),
    page: int = Query(1, ge=1),
    page_size: int = Query(30, ge=1, le=100),
    db: Session = Depends(get_db),
):
    uid, email = _profile_identity(request)
    return db_read(lambda: offers.browse(
        db, uid, email, view=view, q=q, source=source, search_id=search_id,
        min_match=min_match, max_age_days=max_age_days, sort=sort,
        page=page, page_size=page_size), "leer las ofertas")


@router.get("/offers/summary")
def offers_summary(request: Request, db: Session = Depends(get_db)):
    uid, email = _profile_identity(request)
    return db_read(lambda: offers.summary(db, uid, email),
                   "calcular el resumen")


@router.get("/offers/{job_id}")
def offer_detail(job_id: str, request: Request,
                 db: Session = Depends(get_db)):
    uid, email = _profile_identity(request)
    found = db_read(lambda: offers.detail(db, uid, email, job_id),
                    "ver la oferta")
    if not found:
        raise HTTPException(status_code=404, detail="Oferta no encontrada.")
    return found
