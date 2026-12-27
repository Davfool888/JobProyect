"""Telegram: bot propio por usuario + vinculacion + avisos.

- POST /telegram/bot (auth): guarda la key del bot propio (validada
  con getMe, cifrada) y registra su webhook. Sin secretos en respuesta.
- DELETE /telegram/bot (auth): borra el bot propio y desvincula el chat.
- POST /telegram/link/start (auth): codigo temporal + deep link.
- POST /telegram/webhook: lo llama Telegram con cada mensaje o boton.
- GET /telegram/status (auth): conectado/valido/bot. Sin secretos.
- POST /telegram/test (auth): mensaje de prueba (valida el canal).
- DELETE /telegram (auth): desconectar chat (conserva el bot).

Todas aceptan ?bot=offers (avisa ofertas, por defecto) o ?bot=info
(consulta postulaciones).
"""
from collections import OrderedDict
import logging
import threading
from typing import Literal

from fastapi import APIRouter
from fastapi import Depends
from fastapi import HTTPException
from fastapi import Query
from fastapi import Request
from sqlalchemy.orm import Session

from app.database.connection import get_db

router = APIRouter()
logger = logging.getLogger("job-agent.telegram.webhook")

Bot = Literal["offers", "info"]


def _uid_or_401(request: Request) -> str:
    from app.auth import verify_bearer_token

    try:
        claims = verify_bearer_token(request.headers.get("authorization"))
    except HTTPException:
        raise
    except Exception as error:  # noqa: BLE001
        raise HTTPException(status_code=401,
                            detail=f"Sesion invalida: {error}")
    uid = claims.get("uid")
    if not uid:
        raise HTTPException(status_code=401, detail="Sesion invalida.")
    return uid


def _own_uid(request: Request) -> str:
    """La demostracion es compartida: ahi no se conectan bots."""
    from .common import _profile_identity
    from .common import forbid_guest

    uid = _uid_or_401(request)
    forbid_guest(uid, _profile_identity(request)[1])
    return uid


@router.post("/telegram/bot")
async def telegram_set_bot(request: Request, bot: Bot = "offers",
                           db: Session = Depends(get_db)):
    """Guarda el bot propio del usuario (key de BotFather).

    Body: {"token": "123:AAH..."}. Valida en vivo con getMe, cifra con
    Fernet, registra el webhook del bot. Nunca devuelve el token.
    """
    from app.services import telegram as tg

    try:
        body = await request.json()
    except Exception:  # noqa: BLE001
        body = {}
    token = str((body or {}).get("token") or "").strip()
    if not token:
        raise HTTPException(status_code=400,
                            detail="Falta el token del bot.")
    try:
        return tg.set_user_bot(db, _own_uid(request), token, bot)
    except tg.TelegramError as error:
        if error.code in ("invalid_token", "same_bot"):
            raise HTTPException(status_code=400, detail=str(error))
        if error.code == "disabled":
            raise HTTPException(status_code=500, detail=str(error))
        raise HTTPException(status_code=502, detail=str(error))


@router.delete("/telegram/bot", status_code=204)
def telegram_remove_bot(request: Request, bot: Bot = "offers",
                        db: Session = Depends(get_db)):
    """Borra el bot propio y desvincula el chat."""
    from app.services import telegram as tg

    tg.remove_user_bot(db, _uid_or_401(request), bot)
    return None


@router.post("/telegram/link/start")
def telegram_link_start(request: Request, bot: Bot = "offers",
                        db: Session = Depends(get_db)):
    """Codigo temporal + deep link t.me para el usuario autenticado."""
    from app.services import telegram as tg

    try:
        return tg.start_link(db, _uid_or_401(request), bot)
    except tg.TelegramError as error:
        raise HTTPException(status_code=502, detail=str(error))


@router.post("/telegram/webhook")
async def telegram_webhook(
    request: Request,
    secret: str | None = Query(None),
    uid: str | None = Query(None),
    bot: Bot = "offers",
    db: Session = Depends(get_db),
):
    """Lo llama Telegram con cada mensaje o boton.

    Cada bot propio apunta aqui con ?uid=<dueno> (y &bot=info el de
    consulta). El secreto se valida contra el de esa conexion, o contra
    el global legacy cuando no hay uid. Siempre responde 200 a lo que
    venga de Telegram: con un error lo reenviaria una y otra vez.
    """
    from starlette.concurrency import run_in_threadpool

    given = request.headers.get(
        "X-Telegram-Bot-Api-Secret-Token") or secret or ""
    try:
        update = await request.json()
    except Exception:  # noqa: BLE001
        update = {}
    # Lee la base y llama a Telegram: fuera del hilo que atiende a todos.
    return await run_in_threadpool(
        _handle_update, db, uid, bot, given, update or {})


# Telegram reenvia lo que no alcanzo a confirmar (servidor despertando).
_seen_updates: OrderedDict = OrderedDict()
_seen_lock = threading.Lock()


def _already_seen(key: str, update_id) -> bool:
    if update_id is None:
        return False
    with _seen_lock:
        if (key, update_id) in _seen_updates:
            return True
        _seen_updates[(key, update_id)] = True
        while len(_seen_updates) > 1000:
            _seen_updates.popitem(last=False)
    return False


def _handle_update(db, uid: str | None, bot: str, given: str,
                   update: dict) -> dict:
    import hmac
    import os as _os

    from app.services import telegram as tg

    key = tg.link_key(uid, bot) if uid else None
    if key:
        link = tg._get_link(db, key) or {}
        expected = str(link.get("webhook_secret") or "").strip()
    else:
        expected = (_os.getenv("TELEGRAM_WEBHOOK_SECRET") or "").strip()
    if (key or expected) and not (expected and hmac.compare_digest(
            given.encode(), expected.encode())):
        raise HTTPException(status_code=401, detail="No autorizado.")
    try:
        token = tg._user_token(db, key) if key else tg._global_token()
    except tg.TelegramError:
        token = ""
    if _already_seen(key or "", update.get("update_id")):
        return {"ok": True}

    callback = update.get("callback_query") or {}
    message = callback.get("message") or update.get("message") or {}
    chat = message.get("chat") or {}
    chat_id = chat.get("id")
    text = "" if callback else str(message.get("text") or "").strip()
    if chat_id is None or not (callback or text):
        return {"ok": True}

    def reply(body: str) -> None:
        try:
            tg.send_message(chat_id, body, token=token)
        except tg.TelegramError as error:
            logger.warning("Telegram sin responder: %s", error)

    parts = text.split()
    if parts and parts[0] == "/start" and len(parts) > 1:
        try:
            result = tg.confirm_link(
                db, parts[1], chat_id,
                str((message.get("from") or {}).get("username") or ""),
                expected=key)
        except tg.TelegramError as error:
            reply(f"⚠ No se pudo vincular: {error}")
            return {"ok": True}
        reply("✅ <b>Telegram vinculado con Job Agent</b>\n" + (
            "Escribe /resumen para ver tus postulaciones."
            if bot == "info" else
            "Recibirás aquí las ofertas de tus búsquedas. "
            "Escribe /ayuda para ver qué puedes hacer."))
        return {"ok": True, "uid": result["uid"]}

    # Con el bot compartido la persona se reconoce por su chat; sin
    # secreto cualquiera podria hacerse pasar por ella.
    owner = uid or (tg.owner_of_chat(db, chat_id) if expected else None)
    link = tg._get_link(db, tg.link_key(owner, bot)) if owner else None
    if not link or str(link.get("chat_id") or "") != str(chat_id):
        reply("Hola 👋 Para vincular tu cuenta, abre Job Agent "
              "→ Configuración → Conectar Telegram y usa el "
              "botón que te lleva aquí.")
        return {"ok": True}

    from app.services import telegram_info
    from app.services import telegram_offers
    from app.services.user_service import get_user

    module = telegram_info if bot == "info" else telegram_offers
    person = telegram_offers.Chat(
        db, owner, (get_user(db, owner) or {}).get("email") or "", token,
        chat_id)
    try:
        if callback:
            module.on_button(person, callback)
        else:
            module.on_message(person, text)
    except Exception as error:  # noqa: BLE001
        logger.exception("Telegram: fallo al atender un mensaje")
        from .common import failure

        reply(f"⚠️ {failure(error, 'hacer eso')[1]}")
    return {"ok": True}


@router.get("/telegram/status")
def telegram_status(request: Request, bot: Bot = "offers",
                    db: Session = Depends(get_db)):
    """Conectado/valido/username. Sin secretos."""
    from app.services import telegram as tg

    return tg.get_status(db, _uid_or_401(request), bot)


@router.post("/telegram/test")
def telegram_test(request: Request, bot: Bot = "offers",
                  db: Session = Depends(get_db)):
    """Envia mensaje de prueba (valida el canal de punta a punta)."""
    from app.services import telegram as tg

    try:
        return tg.send_test(db, _uid_or_401(request), bot)
    except tg.TelegramError as error:
        raise HTTPException(status_code=502, detail=str(error))


@router.delete("/telegram", status_code=204)
def telegram_unlink(request: Request, bot: Bot = "offers",
                    db: Session = Depends(get_db)):
    from app.services import telegram as tg

    tg.unlink(db, _uid_or_401(request), bot)
    return None
