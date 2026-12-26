"""Helpers compartidos (Fase 1: movidos de app/main.py sin cambios)."""
from datetime import datetime
from typing import Any

from fastapi import HTTPException
from fastapi import Request
from pydantic import BaseModel

from app.database.models import PDFConfig


def _json_list(value) -> list:
    import json as _json

    if not value:
        return []
    if isinstance(value, list):
        return value
    try:
        parsed = _json.loads(value)
        return parsed if isinstance(parsed, list) else []
    except (ValueError, TypeError):
        return []


def _auth_account_complete(user: dict | None) -> bool:
    """Cuenta lista = existe con nombre. El telefono es opcional: solo
    hace falta para la hoja de vida y se completa en el perfil."""
    return bool(user) and bool((user.get("nombre") or "").strip())


class PDFConfigOut(BaseModel):
    font_family: str
    font_size_pt: int
    section_order: list[str]
    date_format: str
    show_skill_chips: bool
    compact_mode: bool
    header_style: str
    section_divider: str
    margin_top_mm: int
    margin_bottom_mm: int
    margin_left_mm: int
    margin_right_mm: int
    section_spacing_pt: int
    accent_color: str
    max_projects: int = 3
    max_experiences: int = 3
    max_bullets: int = 0
    profile_length: str = "full"
    show_soft_skills: bool = True
    show_courses: bool = True
    show_languages: bool = True
    show_links: bool = True
    max_pages: int = 0
    ai_rewrite_bullets: bool = False

    class Config:
        from_attributes = True


class PDFConfigIn(BaseModel):
    font_family: str | None = None
    font_size_pt: int | None = None
    section_order: list[str] | None = None
    date_format: str | None = None
    show_skill_chips: bool | None = None
    compact_mode: bool | None = None
    header_style: str | None = None
    section_divider: str | None = None
    margin_top_mm: int | None = None
    margin_bottom_mm: int | None = None
    margin_left_mm: int | None = None
    margin_right_mm: int | None = None
    section_spacing_pt: int | None = None
    accent_color: str | None = None
    max_projects: int | None = None
    max_experiences: int | None = None
    max_bullets: int | None = None
    profile_length: str | None = None
    show_soft_skills: bool | None = None
    show_courses: bool | None = None
    show_languages: bool | None = None
    show_links: bool | None = None
    max_pages: int | None = None
    ai_rewrite_bullets: bool | None = None


def _pdf_config_to_out(cfg) -> PDFConfigOut:
    """Acepta fila ORM o dict plano (Fase 2: servicio dual)."""
    import json
    get = (lambda k: cfg.get(k)) if isinstance(cfg, dict) else (
        lambda k: getattr(cfg, k))
    order = get("section_order")
    return PDFConfigOut(
        font_family=get("font_family"),
        font_size_pt=get("font_size_pt"),
        section_order=json.loads(order) if order else [],
        date_format=get("date_format"),
        show_skill_chips=bool(get("show_skill_chips")),
        compact_mode=bool(get("compact_mode")),
        header_style=get("header_style"),
        section_divider=get("section_divider"),
        margin_top_mm=get("margin_top_mm"),
        margin_bottom_mm=get("margin_bottom_mm"),
        margin_left_mm=get("margin_left_mm"),
        margin_right_mm=get("margin_right_mm"),
        section_spacing_pt=get("section_spacing_pt"),
        accent_color=get("accent_color"),
        max_projects=get("max_projects") if get("max_projects")
        is not None else 3,
        max_experiences=get("max_experiences") if get("max_experiences")
        is not None else 3,
        max_bullets=get("max_bullets") if get("max_bullets")
        is not None else 0,
        profile_length=get("profile_length") or "full",
        show_soft_skills=bool(get("show_soft_skills")
                              if get("show_soft_skills") is not None
                              else True),
        show_courses=bool(get("show_courses")
                          if get("show_courses") is not None else True),
        show_languages=bool(get("show_languages")
                            if get("show_languages") is not None else True),
        show_links=bool(get("show_links")
                        if get("show_links") is not None else True),
        max_pages=get("max_pages") if get("max_pages")
        is not None else 0,
        ai_rewrite_bullets=bool(get("ai_rewrite_bullets")
                                if get("ai_rewrite_bullets") is not None
                                else False),
    )


def db_read(fn, what="leer la base de datos"):
    """Ejecuta una lectura de BD mapeando fallos a HTTPException.

    Las excepciones crudas (ej. 429 de Firestore) suben como 500 en
    texto plano SIN headers CORS, y el navegador las reporta como un
    falso "bloqueo CORS". Con HTTPException la respuesta sí lleva CORS
    y el frontend muestra el error real (ErrorState) en vez de fallar
    en silencio.
    """
    try:
        return fn()
    except HTTPException:
        raise
    except Exception as error:  # noqa: BLE001
        text = str(error)
        if ("429" in text or "Quota exceeded" in text
                or "ResourceExhausted" in type(error).__name__):
            raise HTTPException(
                status_code=503,
                detail="Firestore sin cuota (429). Espera al reset diario "
                       "o revisa el plan en Firebase Console. Reintenta en "
                       "unos minutos.",
                headers={"Retry-After": "300"})
        raise HTTPException(
            status_code=502,
            detail=f"No se pudo {what}: {text[:200]}")


def _no_session() -> tuple:
    """Peticion sin token: siempre 401 (nunca datos de otra persona)."""
    raise HTTPException(
        status_code=401, detail="Inicia sesión para continuar.")


def _profile_identity(request: Request | None,
                      token: str | None = None) -> tuple:
    """(uid, email) de la sesion Firebase. Obligatoria.

    Fail-closed: sin token -> 401; token invalido -> 401; servidor sin
    Firebase -> 503. Nada degrada a "modo local" ni al perfil del dueño.
    `token` solo lo pasan las rutas que aceptan ?token= (stream y PDF).
    """
    raw = request.headers.get("authorization") if request is not None else None
    if (not raw or not raw.lower().startswith("bearer ")) and token:
        raw = f"Bearer {token}"
    if not raw:
        return _no_session()
    from app.auth import verify_bearer_token

    claims = verify_bearer_token(raw)
    uid = claims.get("uid")
    if not uid:
        raise HTTPException(status_code=401, detail="Sesión inválida.")
    return uid, claims.get("email")


def _adapt_identity(request: Request | None,
                    token: str | None = None) -> tuple[str | None, str | None]:
    """Identidad para los PDF adaptados (acepta ?token= en descargas)."""
    return _profile_identity(request, token)


def require_session(request: Request) -> tuple:
    """Dependencia de router: ninguna ruta de datos queda abierta aunque
    a un endpoint se le olvide pedir la identidad."""
    path = request.url.path
    if path in PUBLIC_PATHS or path.startswith(PUBLIC_PREFIXES):
        return None, None
    return _profile_identity(request, request.query_params.get("token"))


# Catalogos sin datos personales y el disparador del cron (con secreto).
PUBLIC_PATHS = {
    "/catalogs", "/search-config/options", "/discovery/packs",
    "/scheduler/tick", "/ai-keys/providers",
}
# Telegram llama a estas con su propio secreto.
PUBLIC_PREFIXES = ("/telegram/webhook",)


def require_owner(request: Request) -> tuple:
    """Rutas que trabajan sobre el perfil base del dueño."""
    from app.config import is_admin_email

    uid, email = _profile_identity(request)
    if uid and not is_admin_email(email):
        raise HTTPException(
            status_code=403, detail="Esta función no está disponible.")
    return uid, email


def forbid_guest(uid: str | None, email: str | None) -> None:
    """La demostración no puede lanzar busquedas reales en los portales."""
    if uid and not (email or "").strip():
        raise HTTPException(
            status_code=403,
            detail="En la demostración no se hacen búsquedas nuevas. "
                   "Entra con tu cuenta de Google.")
