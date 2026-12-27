"""Telegram: conexion de los bots de cada persona y avisos de ofertas.

Cada persona conecta hasta dos bots suyos, creados con @BotFather:
- "offers": avisa las ofertas de SUS busquedas y permite postularse
  (los botones se atienden en telegram_offers).
- "info": consulta sus postulaciones y estadisticas (telegram_info).

La conexion vive en telegram_links: el bot de ofertas en {uid} y el de
consulta en {uid}:info. Nunca detiene la busqueda: todo fallo se
registra y se continua.
"""
from __future__ import annotations

import html as _html
import logging
import os as _os
import secrets
from datetime import datetime, timedelta

logger = logging.getLogger(__name__)

_API = "https://api.telegram.org"

BOTS = ("offers", "info")
_INFO_SUFFIX = ":info"


def link_key(uid: str, bot: str = "offers") -> str:
    """Documento donde vive la conexion de ese bot."""
    if bot not in BOTS:
        raise ValueError(f"Bot desconocido: {bot}")
    return f"{uid}{_INFO_SUFFIX}" if bot == "info" else str(uid)


def link_owner(key: str) -> str:
    return str(key).removesuffix(_INFO_SUFFIX)


def _env_int(name: str, default: int) -> int:
    try:
        return int((_os.getenv(name) or "").strip() or default)
    except ValueError:
        return default


class TelegramError(Exception):
    """Fallo clasificado: no_bot|invalid_token|blocked|invalid_chat|
    rate_limited|not_modified|api_error|no_link|already_linked|same_bot|
    expired|used|disabled."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


def _user_token(db, uid: str) -> str:
    """Token del BOT PROPIO del usuario (descifrado). Jamas global."""
    from app.services import ai_keys as _keys

    link = _get_link(db, uid) or {}
    enc = link.get("bot_token_enc")
    if not enc:
        raise TelegramError(
            "no_bot",
            "Primero configura tu bot: pega tu token en "
            "Configuración → Telegram.")
    try:
        return _keys.decrypt_key(enc)
    except Exception as error:  # noqa: BLE001
        raise TelegramError(
            "invalid_token",
            f"No se pudo leer tu token guardado: {error}")


def _api(method: str, payload: dict, token: str, timeout: int = 20,
         files: dict | None = None) -> dict:
    """Llama a Bot API con el token dado. Devuelve result o lanza."""
    import httpx

    if not (token or "").strip():
        raise TelegramError("no_bot", "Sin token de bot.")
    try:
        url = f"{_API}/bot{token.strip()}/{method}"
        if files:
            response = httpx.post(url, data=payload, files=files,
                                  timeout=timeout)
        else:
            response = httpx.post(url, json=payload, timeout=timeout)
    except Exception as error:  # noqa: BLE001
        # Sin el texto del error: puede traer la URL con el token.
        raise TelegramError(
            "api_error",
            f"No hubo conexión con Telegram ({type(error).__name__}).")
    try:
        data = response.json()
    except ValueError:
        raise TelegramError("api_error",
                            f"Respuesta no JSON ({response.status_code})")
    if response.status_code == 200 and data.get("ok"):
        return data.get("result") or {}
    description = str(data.get("description") or "")
    lowered = description.lower()
    if response.status_code in (401, 404) or "unauthorized" in lowered:
        raise TelegramError("invalid_token",
                            "Token del bot inválido (revísalo en BotFather).")
    if response.status_code == 429:
        raise TelegramError("rate_limited",
                            "Telegram pidió esperar antes de enviar más.")
    if "not modified" in lowered:
        raise TelegramError("not_modified", "El mensaje ya estaba igual.")
    if response.status_code == 403 or "deactivated" in lowered:
        raise TelegramError("blocked", "El usuario bloqueo al bot.")
    if "chat not found" in lowered or "chat_id" in lowered:
        raise TelegramError("invalid_chat",
                            f"Chat invalido: {description[:150]}")
    raise TelegramError("api_error",
                        f"Telegram API ({response.status_code}): "
                        f"{description[:150]}")


def _global_token() -> str:
    """Token del bot global legacy (env). Vacio si no hay (multi-bot)."""
    return (_os.getenv("TELEGRAM_BOT_TOKEN") or "").strip()


def _effective_token(db, uid: str) -> str:
    """Token propio del usuario o, en su defecto, el global legacy.

    Permite que instalaciones que ya usaban un bot global sigan
    funcionando sin que cada usuario pegue su key.
    """
    try:
        return _user_token(db, uid)
    except TelegramError as error:
        if error.code != "no_bot" or uid.endswith(_INFO_SUFFIX):
            raise
    token = _global_token()
    if not token:
        raise TelegramError(
            "no_bot",
            "Primero configura tu bot: pega tu token en "
            "Configuración → Telegram.")
    return token


def _effective_username(db, uid: str) -> str:
    """@ del bot propio o del global (para deep links t.me)."""
    link = _get_link(db, uid) or {}
    own = str(link.get("bot_username") or "").strip().lstrip("@")
    if own or uid.endswith(_INFO_SUFFIX):
        return own
    configured = (_os.getenv("TELEGRAM_BOT_USERNAME") or "").strip().lstrip(
        "@")
    if configured:
        return configured
    token = _global_token()
    if not token:
        return ""
    try:
        me = _api("getMe", {}, token, timeout=15)
        return str(me.get("username") or "").strip().lstrip("@")
    except TelegramError as error:
        logger.warning("getMe global fallo: %s", error)
        return ""


# ---------------------------------------------------------------------------
# Persistencia (dual SQLite/Firestore, mismo patron que pdf_config)
# ---------------------------------------------------------------------------

def _get_link(db, uid: str) -> dict | None:
    from app.database.firestore_client import is_firestore

    if is_firestore(db):
        snap = db.collection("telegram_links").document(str(uid)).get()
        if not snap.exists:
            return None
        return dict(snap.to_dict() or {})
    from app.database.models import TelegramLink

    row = db.query(TelegramLink).filter(
        TelegramLink.uid == str(uid)).first()
    if row is None:
        return None
    return {
        "chat_id": row.chat_id,
        "username": row.username,
        "linked_at": row.linked_at.isoformat()
        if row.linked_at else None,
        "link_code": row.link_code,
        "code_created_at": row.code_created_at.isoformat()
        if row.code_created_at else None,
        "code_used": bool(row.code_used),
        "invalid": bool(row.invalid),
        "last_error": row.last_error or "",
        "has_bot": bool(row.bot_token_enc),
        "bot_token_enc": row.bot_token_enc or "",
        "bot_username": row.bot_username or "",
        "webhook_secret": row.webhook_secret or "",
    }


def _save_link(db, uid: str, fields: dict) -> None:
    from app.database.firestore_client import is_firestore

    now = datetime.utcnow()
    if is_firestore(db):
        from app.database import firestore_repo as _fs

        ref = db.collection("telegram_links").document(str(uid))
        snap = ref.get()
        current = dict(snap.to_dict() or {}) if snap.exists else {}
        merged = {**current, **fields, "updated_at": _fs.utcnow_naive()}
        ref.set(merged, merge=True)
        return
    from app.database.models import TelegramLink

    row = db.query(TelegramLink).filter(
        TelegramLink.uid == str(uid)).first()
    if row is None:
        row = TelegramLink(uid=str(uid))
        db.add(row)
    for key in ("chat_id", "username", "linked_at", "link_code",
                "code_created_at", "code_used", "invalid", "last_error",
                "bot_token_enc", "bot_username", "webhook_secret"):
        if key in fields:
            setattr(row, key, fields[key])
    row.updated_at = now
    db.commit()


def _find_by_code(db, code: str) -> tuple[str | None, dict | None]:
    """(uid, link) con ese codigo o (None, None)."""
    from app.database.firestore_client import is_firestore

    if is_firestore(db):
        for snap in db.collection("telegram_links").where(
                "link_code", "==", code).stream():
            return snap.id, dict(snap.to_dict() or {})
        return None, None
    from app.database.models import TelegramLink

    row = db.query(TelegramLink).filter(
        TelegramLink.link_code == code).first()
    if row is None:
        return None, None
    return row.uid, {
        "code_created_at": row.code_created_at.isoformat()
        if row.code_created_at else None,
        "code_used": bool(row.code_used),
    }


def _chat_keys(db, chat_id) -> list[str]:
    """Conexiones que usan ese chat."""
    from app.database.firestore_client import is_firestore

    if is_firestore(db):
        return [snap.id for snap in db.collection("telegram_links").where(
            "chat_id", "==", str(chat_id)).stream()]
    from app.database.models import TelegramLink

    return [row.uid for row in db.query(TelegramLink).filter(
        TelegramLink.chat_id == str(chat_id)).all()]


def _chat_linked_to_other(db, chat_id: str, uid: str) -> bool:
    """El mismo chat sirve para los dos bots, pero de UNA sola persona."""
    return any(link_owner(key) != link_owner(uid)
               for key in _chat_keys(db, chat_id))


def owner_of_chat(db, chat_id) -> str | None:
    """Persona de ese chat en el bot compartido (sin bot propio)."""
    for key in _chat_keys(db, chat_id):
        if key == link_owner(key) \
                and not (_get_link(db, key) or {}).get("bot_token_enc"):
            return key
    return None


# ---------------------------------------------------------------------------
# Que se mostro y cuando (para no repetir sin avisar)
# ---------------------------------------------------------------------------

def _sent_col(db, uid: str):
    return db.collection("users").document(str(uid)).collection(
        "telegram_sent")


def sent_records(db, uid: str) -> dict[str, dict]:
    """{job_id: {sent_at, last_sent_at, times}} de lo ya mostrado."""
    from app.database.firestore_client import as_naive_utc
    from app.database.firestore_client import is_firestore

    if is_firestore(db):
        from app.database import catalog_cache

        rows = catalog_cache.telegram_sent(db, uid).docs(_sent_col(db, uid))
    else:
        from app.database.models import TelegramSent

        rows = {row.job_id: {"sent_at": row.sent_at, "times": row.times,
                             "last_sent_at": row.last_sent_at}
                for row in db.query(TelegramSent).filter(
                    TelegramSent.uid == str(uid)).all()}
    out = {}
    for job_id, data in rows.items():
        first = as_naive_utc(data.get("sent_at"))
        out[job_id] = {
            "sent_at": first, "times": int(data.get("times") or 1),
            "last_sent_at": as_naive_utc(data.get("last_sent_at")) or first}
    return out


def was_sent(db, uid: str, job_id) -> bool:
    return str(job_id) in sent_records(db, uid)


def mark_sent(db, uid: str, job_id, message_id: int | None) -> None:
    from app.database.firestore_client import is_firestore

    now = datetime.utcnow()
    before = sent_records(db, uid).get(str(job_id))
    data = {"sent_at": (before or {}).get("sent_at") or now,
            "last_sent_at": now, "message_id": message_id,
            "times": before["times"] + 1 if before else 1}
    if is_firestore(db):
        from app.database import catalog_cache

        _sent_col(db, uid).document(str(job_id)).set(data)
        catalog_cache.telegram_sent(db, uid).put(str(job_id), data)
        return
    from app.database.models import TelegramSent

    db.merge(TelegramSent(uid=str(uid), job_id=str(job_id), **data))
    db.commit()


# ---------------------------------------------------------------------------
# Preferencias del bot de ofertas (pausa, coincidencia minima)
# ---------------------------------------------------------------------------

def get_settings(db, uid: str) -> dict:
    from app.services import user_store

    return user_store.get(db, uid, "telegram", "settings") or {}


def save_settings(db, uid: str, **changes) -> dict:
    from app.services import user_store

    return user_store.put(db, uid, "telegram", "settings",
                          {**get_settings(db, uid), **changes})


# ---------------------------------------------------------------------------
# Bot propio del usuario (cada persona pega su key de BotFather)
# ---------------------------------------------------------------------------

def _valid_bot_format(raw: str) -> bool:
    import re as _re

    return bool(_re.fullmatch(r"\d{6,}:[A-Za-z0-9_-]{20,}", raw.strip()))


def webhook_url_for(uid: str, bot: str = "offers") -> str | None:
    """URL que el bot del usuario debe tener como webhook (o None si no
    se conoce la direccion publica y toca registro manual). Render
    informa la suya en RENDER_EXTERNAL_URL."""
    base = (_os.getenv("TELEGRAM_PUBLIC_URL")
            or _os.getenv("RENDER_EXTERNAL_URL") or "").strip().rstrip("/")
    if not base:
        return None
    extra = "" if bot == "offers" else f"&bot={bot}"
    return f"{base}/telegram/webhook?uid={uid}{extra}"


def _commands(bot: str) -> list[dict]:
    from app.services import telegram_info
    from app.services import telegram_offers

    module = telegram_info if bot == "info" else telegram_offers
    return [{"command": name, "description": text}
            for name, text in module.COMMANDS]


def set_user_bot(db, uid: str, raw_token: str, bot: str = "offers") -> dict:
    """Valida la key con getMe, la cifra y la guarda; registra el webhook
    del bot propio (best-effort). Devuelve vista publica (sin secretos)."""
    import secrets as _secrets

    from app.services import ai_keys as _keys

    token = str(raw_token or "").strip()
    if not _valid_bot_format(token):
        raise TelegramError(
            "invalid_token",
            "Formato inválido: el token de BotFather es como "
            "123456789:AAH... (id:numérico + ':' + hash).")
    try:
        me = _api("getMe", {}, token, timeout=20)
    except TelegramError:
        raise
    username = str((me or {}).get("username") or "").strip().lstrip("@")
    if not username:
        raise TelegramError(
            "invalid_token",
            "Telegram no devolvió usuario para ese token (¿revocado?).")
    other = _get_link(db, link_key(
        uid, "info" if bot == "offers" else "offers")) or {}
    if username.lower() == str(other.get("bot_username") or "").lower():
        raise TelegramError(
            "same_bot",
            f"@{username} ya está en uso en la otra casilla. Crea un "
            "segundo bot en @BotFather y pega aquí su token.")
    try:
        enc = _keys.encrypt_key(token)
    except RuntimeError as error:
        raise TelegramError("disabled", str(error))
    key = link_key(uid, bot)
    link = _get_link(db, key) or {}
    secret = str(link.get("webhook_secret") or "").strip() or \
        _secrets.token_urlsafe(24)
    # Un bot distinto no puede escribir hasta que la persona lo inicie.
    fresh = {} if link.get("bot_username") in (None, "", username) else {
        "chat_id": None, "username": None, "linked_at": None}
    _save_link(db, key, {
        **fresh,
        "bot_token_enc": enc,
        "bot_username": username,
        "webhook_secret": secret,
        "invalid": 0,
        "last_error": "",
    })
    # Webhook automático del bot propio (no tumba el guardado si falla).
    url = webhook_url_for(uid, bot)
    webhook_ok, webhook_error = False, ""
    if url is None:
        webhook_error = (
            "Sin TELEGRAM_PUBLIC_URL: registra el webhook a mano "
            "(ver manual_url).")
    else:
        try:
            _api("setWebhook", {
                "url": url, "secret_token": secret,
                "allowed_updates": ["message", "callback_query"],
            }, token, timeout=20)
            webhook_ok = True
        except TelegramError as error:
            webhook_error = str(error)[:200]
    try:
        _api("setMyCommands", {"commands": _commands(bot)}, token)
    except TelegramError as error:
        logger.warning("Menu de comandos sin registrar: %s", error)
    logger.warning("tg-set-bot uid=%s bot=@%s webhook_ok=%s",
                   str(uid)[:6], username, webhook_ok)
    out = {"has_bot": True, "bot_username": username,
           "webhook_ok": webhook_ok}
    if webhook_error:
        out["webhook_error"] = webhook_error
    if url is None:
        out["manual_url"] = (
            "https://api.telegram.org/bot<TU_TOKEN>/setWebhook"
            f"?url=<TU_API>/telegram/webhook?uid={uid}"
            f"{'' if bot == 'offers' else f'%26bot={bot}'}"
            "&secret_token=<TU_SECRETO>")
        out["manual_secret"] = secret
    return out


def remove_user_bot(db, uid: str, bot: str = "offers") -> bool:
    """Borra el bot propio (best-effort deleteWebhook) y desvincula el
    chat, que pertenecía a ese bot. Devuelve si había bot."""
    uid = link_key(uid, bot)
    link = _get_link(db, uid) or {}
    if not link.get("bot_token_enc"):
        return False
    try:
        old = _user_token(db, uid)
    except TelegramError:
        old = ""  # Token ilegible: igual se puede quitar.
    try:
        _api("deleteWebhook", {"drop_pending_updates": False}, old,
             timeout=15)
    except TelegramError as error:
        logger.warning("deleteWebhook fallo (se borra igual): %s", error)
    _save_link(db, uid, {
        "bot_token_enc": None, "bot_username": None, "webhook_secret": None,
        "chat_id": None, "username": None, "linked_at": None,
        "invalid": 0, "last_error": "",
    })
    return True


# ---------------------------------------------------------------------------
# Vinculacion
# ---------------------------------------------------------------------------

def start_link(db, uid: str, bot: str = "offers") -> dict:
    """Genera codigo temporal + deep link del bot EFECTIVO (propio del
    usuario o global legacy) para el usuario autenticado."""
    uid = link_key(uid, bot)
    _effective_token(db, uid)  # no_bot si no hay ninguno configurado
    username = _effective_username(db, uid)
    if not username:
        raise TelegramError("api_error",
                            "No se pudo resolver el usuario del bot "
                            "(revisa el token).")
    code = secrets.token_urlsafe(9)
    _save_link(db, uid, {
        "link_code": code,
        "code_created_at": datetime.utcnow(),
        "code_used": 0,
    })
    ttl = _env_int("TELEGRAM_LINK_TTL_MINUTES", 15)
    logger.warning("tg-start uid=%s code=%s... expira=%s deep_link host=t.me",
                   str(uid)[:6], code[:4],
                   (datetime.utcnow() + timedelta(minutes=ttl)).isoformat(
                       timespec="seconds"))
    return {
        "code": code,
        "deep_link": f"https://t.me/{username}?start={code}",
        "bot_username": username,
        "expires_in_minutes": ttl,
    }


def confirm_link(db, code: str, chat_id, username: str | None,
                 expected: str | None = None) -> dict:
    """Vincula el chat al uid dueño del codigo (lo llama el webhook).

    `expected` es la conexion del bot que recibio el codigo: uno del bot
    de ofertas no sirve en el de consulta."""
    from app.database.firestore_client import as_naive_utc

    clean = str(code or "").strip()
    owner_uid, link = _find_by_code(db, clean)
    logger.warning("tg-confirm code=%s... len=%d found=%s",
                   clean[:4], len(clean), bool(owner_uid))
    if not owner_uid or not link or (
            expected and owner_uid != expected):
        logger.warning("tg-confirm resultado=desconocido")
        raise TelegramError("expired", "Codigo desconocido o vencido.")
    if link.get("code_used"):
        logger.warning("tg-confirm resultado=usado uid=%s",
                       str(owner_uid)[:6])
        raise TelegramError("used", "Codigo ya utilizado.")
    moment = as_naive_utc(link.get("code_created_at"))
    if moment is None:
        logger.warning("tg-confirm resultado=fecha-ilegible")
        raise TelegramError("expired", "Codigo vencido.")
    age = (datetime.utcnow() - moment).total_seconds()
    ttl = _env_int("TELEGRAM_LINK_TTL_MINUTES", 15)
    if age > ttl * 60:
        logger.warning("tg-confirm resultado=expirado age_s=%d ttl_min=%d",
                       int(age), ttl)
        raise TelegramError("expired", "Codigo vencido.")
    if _chat_linked_to_other(db, chat_id, owner_uid):
        logger.warning("tg-confirm resultado=otro-dueno uid=%s",
                       str(owner_uid)[:6])
        raise TelegramError(
            "already_linked",
            "Este Telegram ya esta vinculado a otra cuenta.")
    _save_link(db, owner_uid, {
        "chat_id": str(chat_id),
        "username": (username or "").lstrip("@")[:128],
        "linked_at": datetime.utcnow(),
        "code_used": 1,
        "invalid": 0,
        "last_error": "",
    })
    logger.warning("tg-confirm resultado=vinculado uid=%s chat=%s",
                   str(owner_uid)[:6], chat_id)
    return {"uid": link_owner(owner_uid)}


def get_status(db, uid: str, bot: str = "offers") -> dict:
    """Estado + validez en vivo (sin mutar nada, sin secretos)."""
    uid = link_key(uid, bot)
    link = _get_link(db, uid) or {}
    has_bot = bool(link.get("bot_token_enc") or link.get("has_bot")) \
        or (bot == "offers" and bool(_global_token()))
    bot_name = _effective_username(db, uid) or None
    base = {"has_bot": has_bot, "bot_username": bot_name}
    chat_id = link.get("chat_id")
    if not chat_id:
        return {"connected": False, "username": None, "linked_at": None,
                "valid": False, **base}
    try:
        token = _effective_token(db, uid)
    except TelegramError as error:
        return {"connected": True,
                "username": link.get("username"),
                "linked_at": link.get("linked_at"),
                "valid": False, "error": str(error)[:200], **base}
    try:
        _api("getChat", {"chat_id": chat_id}, token, timeout=15)
        valid, error = True, ""
    except TelegramError as err:
        valid, error = False, str(err)[:200]
    return {
        "connected": True,
        "username": link.get("username"),
        "linked_at": link.get("linked_at"),
        "valid": valid,
        "error": error,
        **base,
    }


def unlink(db, uid: str, bot: str = "offers") -> bool:
    """Desconecta (borra chat_id, conserva fila)."""
    uid = link_key(uid, bot)
    link = _get_link(db, uid)
    if not link or not link.get("chat_id"):
        return False
    _save_link(db, uid, {"chat_id": None, "username": None,
                         "linked_at": None, "invalid": 0,
                         "last_error": ""})
    return True


def _mark_invalid(db, uid: str, message: str) -> None:
    try:
        _save_link(db, uid, {"invalid": 1, "last_error": message[:200]})
    except Exception:  # noqa: BLE001
        pass


# ---------------------------------------------------------------------------
# Mensajes
# ---------------------------------------------------------------------------

def _esc(text) -> str:
    return _html.escape(str(text or ""), quote=False).strip()


_MONTHS = ("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep",
           "oct", "nov", "dic")


def day(value) -> str:
    """Fecha corta en hora de Colombia: "26 dic"."""
    from app.database.firestore_client import as_naive_utc

    moment = as_naive_utc(value)
    if moment is None:
        return ""
    local = moment - timedelta(hours=5)
    return f"{local.day} {_MONTHS[local.month - 1]}"


def seen_mark(record: dict | None, status: str = "new",
              application: dict | None = None) -> str:
    """Primera linea del aviso: nueva, ya mostrada o ya postulada."""
    if not record:
        return "🆕 <b>Nueva</b>"
    again = (f"Ya te la mostré el {day(record['sent_at'])} "
             f"(vez {record['times'] + 1})")
    if status == "applied":
        from app.services.applications import STAGES

        app = application or {}
        when = day(app.get("created_at"))
        stage = STAGES.get(app.get("stage") or "", "")
        return ("✅ <b>Ya le diste Postularme"
                + (f" el {when}" if when else "") + "</b>"
                + (f" · {stage}" if stage else "") + f"\n🔁 {again}")
    saved = " · la tienes guardada" if status == "kept" else ""
    return f"🔁 <b>{again}</b> · no te has postulado{saved}"


def build_keyboard(url: str, job_id=None, status: str = "new") -> dict:
    """Botones de una oferta segun lo que ya se decidio sobre ella."""
    rows = []
    if str(url).startswith(("http://", "https://")):
        rows.append([{"text": "Ver oferta", "url": url}])

    def button(text, action):
        return {"text": text, "callback_data": f"{action}:{job_id}"}

    if job_id is None:
        pass
    elif status == "applied":
        rows.append([button("📄 PDF, respuestas y pasos", "cv")])
    elif status == "discarded":
        rows.append([button("↩️ Volver a mostrarla", "un")])
    else:
        rows.append([button("✅ Postularme", "ap")])
        rows.append([
            button("⭐ Guardada", "sv") if status == "kept"
            else button("⭐ Guardar", "sv"),
            button("🙈 No me interesa", "no")])
    return {"inline_keyboard": rows}


def build_job_message(job, mark: str = "") -> tuple[str, dict]:
    """(texto HTML, reply_markup) desde un Record/dict de oferta."""
    if isinstance(job, dict):
        get = job.get
    else:
        def get(key, default=""):
            return getattr(job, key, default) or default
    from app.scraper.normalize import pay_and_modality
    from app.services.offers import place

    lines = [mark, ""] if mark else []
    lines.append(f"<b>{_esc(get('title')) or 'Oferta'}</b>")
    company = _esc(get("company"))
    if company:
        lines.append(f"🏢 {company}")
    salary, modality = pay_and_modality(get("salary"), get("modality"))
    meta = " · ".join(p for p in (
        _esc(place(get("location"))), _esc(modality)) if p)
    if meta:
        lines.append(f"📍 {meta}")
    if salary:
        lines.append(f"💰 {_esc(salary)}")
    score = get("match_score")
    try:
        if score is not None and float(score) > 0:
            lines.append(f"🎯 Coincidencia: {int(float(score))} %")
    except (TypeError, ValueError):
        pass
    if get("source"):
        lines.append(f"🌐 {_esc(portal(get('source')))}")
    desc = " ".join(str(get("description") or "").split())
    if desc:
        lines.append("")
        lines.append(_esc(desc if len(desc) <= 300
                          else desc[:300].rstrip() + "…"))
    url = str(get("url") or "").strip()
    return "\n".join(lines), build_keyboard(
        url, get("id") or None, get("status") or "new")


_PORTALS = {"computrabajo": "Computrabajo", "linkedin": "LinkedIn",
            "elempleo": "elempleo", "magneto": "Magneto",
            "indeed": "Indeed"}


def portal(source: str) -> str:
    return _PORTALS.get(str(source).lower(), str(source))


def send_message(chat_id, text: str, reply_markup: dict | None = None,
                 token: str = "", timeout: int = 20,
                 silent: bool = False) -> int | None:
    """Envia con el token dado y devuelve message_id."""
    payload = {"chat_id": str(chat_id), "text": text,
               "parse_mode": "HTML", "disable_web_page_preview": True}
    if silent:
        payload["disable_notification"] = True
    if reply_markup:
        payload["reply_markup"] = reply_markup
    result = _api("sendMessage", payload, token, timeout=timeout)
    message_id = result.get("message_id")
    try:
        return int(message_id) if message_id is not None else None
    except (TypeError, ValueError):
        return None


def send_test(db, uid: str, bot: str = "offers") -> dict:
    """Mensaje de prueba (tambien valida la conexion)."""
    uid = link_key(uid, bot)
    link = _get_link(db, uid) or {}
    chat_id = link.get("chat_id")
    if not chat_id:
        raise TelegramError("no_link", "Telegram no conectado.")
    token = _effective_token(db, uid)
    try:
        message_id = send_message(
            chat_id, "🔔 <b>Job Agent conectado</b>\n"
                     + ("Recibirás aquí las ofertas de tus búsquedas."
                        if bot == "offers" else
                        "Escribe /resumen para ver tus postulaciones."),
            token=token)
    except TelegramError as error:
        if error.code in ("blocked", "invalid_chat"):
            _mark_invalid(db, uid, str(error))
        raise
    return {"message_id": message_id}


def send_job(db, uid: str, job, again: bool = False,
             application: dict | None = None) -> int | None:
    """Avisa UNA oferta. Devuelve message_id, o None si ya se habia
    avisado y no se pidio repetirla. Lanza TelegramError en fallo real."""
    job_id = job["id"] if isinstance(job, dict) else job.id
    record = sent_records(db, uid).get(str(job_id))
    if record and not again:
        return None
    link = _get_link(db, uid) or {}
    chat_id = link.get("chat_id")
    if not chat_id:
        raise TelegramError("no_link", "Telegram no conectado.")
    token = _effective_token(db, uid)
    status = (job.get("status") if isinstance(job, dict)
              else getattr(job, "status", None)) or "new"
    text, keyboard = build_job_message(
        job, seen_mark(record, status, application))
    try:
        # Lo que ya se vio llega sin sonido.
        message_id = send_message(chat_id, text, keyboard, token=token,
                                  silent=bool(record))
    except TelegramError as error:
        if error.code in ("blocked", "invalid_chat"):
            _mark_invalid(db, uid, str(error))
        raise
    mark_sent(db, uid, job_id, message_id)
    return message_id


def _pick(db, uid: str, email: str | None, job_ids: list,
          profile_id: str | None, since: datetime | None,
          min_match: int) -> tuple[list, list, int]:
    """(nuevas por avisar, repetidas por recordar, nuevas que esperan).

    Nuevas: las de esta ejecucion y las de las ultimas 24 h que no
    cupieron antes. Repetidas: las que el portal sigue mostrando en esta
    ejecucion y no se recuerdan desde hace TELEGRAM_REPEAT_HOURS."""
    from app.analysis.fit import blocked_by
    from app.database.firestore_client import as_naive_utc
    from app.services import job_service as jobs
    from app.services import matching
    from app.services import search_config

    sent = sent_records(db, uid)
    now = datetime.utcnow()
    wanted = {str(i) for i in job_ids or []}
    if profile_id is None:
        pool = [j for j in (jobs.get_job_by_id(db, i, uid=uid, email=email)
                            for i in wanted) if j is not None]
    else:
        pool = [j for j in jobs.visible_jobs(db, uid, email)
                if str(profile_id) in [
                    str(i) for i in j.search_profile_ids or []]]
    config = search_config.resolve_for_request(
        db, jobs._store_uid(uid, email)) if pool else {}
    pool = [j for j in pool
            if j.status != "discarded" and not blocked_by(j, config)]
    known = {j.fingerprint for j in pool
             if j.fingerprint and str(j.id) in sent}

    fresh, repeated = [], []
    wait = timedelta(hours=max(1, _env_int("TELEGRAM_REPEAT_HOURS", 24)))
    for job in pool:
        record = sent.get(str(job.id))
        if record is None:
            first = as_naive_utc(job.first_seen_at or job.found_at)
            recent = first is not None and now - first < timedelta(days=1)
            if job.status in ("new", "opened", None) and (
                    str(job.id) in wanted or recent):
                fresh.append(job)
        elif since is not None and now - (
                record["last_sent_at"] or now) >= wait:
            seen = as_naive_utc(job.last_seen_at)
            if seen is not None and seen >= since:
                repeated.append(job)
    if fresh or repeated:
        matching.apply([*fresh, *repeated],
                       matching.person_for(db, uid, email))
    fresh = sorted((j for j in fresh if (j.match_score or 0) >= min_match),
                   key=lambda j: j.match_score or 0, reverse=True)
    unique = []
    for job in fresh:
        # La misma vacante republicada se avisa una sola vez.
        if job.fingerprint and job.fingerprint in known:
            continue
        known.add(job.fingerprint)
        unique.append(job)
    # Primero lo que falta por decidir; despues lo mas olvidado.
    repeated = sorted(
        (j for j in repeated
         if j.status == "applied" or (j.match_score or 0) >= min_match),
        key=lambda j: (j.status == "applied",
                       sent[str(j.id)]["last_sent_at"]))
    top = max(1, _env_int("TELEGRAM_MAX_PER_RUN", 10))
    again = max(0, _env_int("TELEGRAM_REPEATS_PER_RUN", 2))
    return unique[:top], repeated[:again], max(0, len(unique) - top)


def notify_new_jobs(db, uid: str | None, job_ids: list,
                    email: str | None = None,
                    profile_id: str | None = None,
                    since: datetime | None = None) -> dict:
    """Avisa ofertas nuevas y recuerda algunas ya mostradas. NUNCA
    lanza: devuelve resumen.

    Se llama al final de run_profile (cubre manual + automatico).

    `reason` explica los saltos silenciosos (para el aviso de la UI):
    no_uid | no_bot | no_chat | invalid | paused | no_new | ok.
    """
    summary: dict = {"sent": 0, "repeated": 0, "skipped": 0, "errors": [],
                     "reason": "ok", "note": ""}

    def stop(reason: str, note: str) -> dict:
        summary.update(reason=reason, note=note)
        return summary

    if not uid:
        return stop("no_uid", "Sin usuario.")
    try:
        _effective_token(db, uid)  # sin bot (ni propio ni global): silencio
    except TelegramError:
        return stop("no_bot",
                    "Sin bot para este perfil: pega tu token en "
                    "Configuración → Telegram con la misma cuenta.")
    except Exception as error:  # noqa: BLE001 (el scheduler nunca revienta)
        logger.warning("Telegram notify fallo (no rompe busqueda): %s",
                       error)
        summary["errors"].append(str(error)[:150])
        return summary
    try:
        link = _get_link(db, uid) or {}
        if not link.get("chat_id"):
            return stop("no_chat",
                        "Chat no vinculado para este perfil: usa Conectar "
                        "Telegram con la misma cuenta.")
        if link.get("invalid"):
            return stop("invalid",
                        "Chat marcado inválido (¿bloqueaste al bot?). "
                        "Reconecta Telegram.")
        settings = get_settings(db, uid)
        if settings.get("paused"):
            return stop("paused", "Avisos en pausa: escribe /seguir en el "
                                  "bot para reanudarlos.")
        fresh, repeated, summary["skipped"] = _pick(
            db, uid, email, job_ids, profile_id, since,
            int(settings.get("min_match") or 0))
        if not fresh and not repeated:
            return stop("no_new", "Sin ofertas nuevas en esta ejecución.")
        from app.services import applications

        for job, again in [*((j, False) for j in fresh),
                           *((j, True) for j in repeated)]:
            try:
                application = applications.get(db, uid, email, job.id) \
                    if job.status == "applied" else None
                if send_job(db, uid, job, again=again,
                            application=application) is not None:
                    summary["repeated" if again else "sent"] += 1
            except TelegramError as error:
                summary["errors"].append(str(error)[:150])
                # Insistir es inutil; lo pendiente sale en la proxima.
                if error.code in ("blocked", "invalid_chat", "rate_limited",
                                  "invalid_token"):
                    break
            except Exception as error:  # noqa: BLE001
                summary["errors"].append(str(error)[:150])
        if summary["sent"]:
            summary["note"] = (
                f"{summary['sent']} avisada(s) por Telegram.")
    except Exception as error:  # noqa: BLE001
        logger.warning("Telegram notify fallo (no rompe busqueda): %s",
                       error)
        summary["errors"].append(str(error)[:150])
    return summary
