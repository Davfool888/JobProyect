"""Bot de ofertas: lo que pasa al tocar un boton o escribir en el chat.

"Postularme" hace lo mismo que en la pagina: crea la postulacion en "Por
enviar", adapta la hoja de vida y responde lo que ya se sabe. El envio
final lo hace la persona en el portal, con su propia cuenta; el bot le
entrega el PDF, las respuestas listas para copiar y el enlace, y solo
marca "Enviada" cuando ella lo confirma.
"""
from __future__ import annotations

import logging
import threading
import time

from app.services import telegram as tg

logger = logging.getLogger(__name__)

COMMANDS = (
    ("buscar", "Buscar ofertas ahora mismo"),
    ("estado", "Ver mis búsquedas automáticas"),
    ("minimo", "Avisar solo desde cierta coincidencia"),
    ("pausa", "Pausar los avisos"),
    ("seguir", "Reanudar los avisos"),
    ("ayuda", "Cómo funciona este bot"),
)

HELP = (
    "🤖 <b>Bot de ofertas</b>\n"
    "Te aviso las ofertas que encuentran tus búsquedas automáticas.\n\n"
    "🆕 Nueva: es la primera vez que te la muestro.\n"
    "🔁 Ya te la mostré y no te has postulado.\n"
    "✅ Ya le diste Postularme.\n\n"
    "Al tocar <b>Postularme</b> te mando tu hoja de vida adaptada, las "
    "respuestas para copiar y el enlace. El envío final lo haces tú en el "
    "portal, porque pide tu cuenta. Después toca <b>Ya la envié</b>.\n\n"
    + "\n".join(f"/{name} · {text}" for name, text in COMMANDS))

PDF_WAIT_SECONDS = 150


class Chat:
    """El chat vinculado de una persona y como escribirle."""

    def __init__(self, db, uid: str, email: str, token: str, chat_id):
        self.db, self.uid, self.email = db, uid, email
        self.token, self.chat_id = token, chat_id

    def say(self, text: str, keyboard: dict | None = None) -> None:
        tg.send_message(self.chat_id, text, keyboard, token=self.token)

    def answer(self, callback: dict, text: str = "",
               alert: bool = False) -> None:
        """Quita el reloj del boton. Si ya vencio, no importa."""
        try:
            tg._api("answerCallbackQuery", {
                "callback_query_id": callback.get("id"), "text": text[:190],
                "show_alert": alert}, self.token)
        except tg.TelegramError as error:
            logger.info("Boton sin confirmar: %s", error)

    def buttons(self, callback: dict, keyboard: dict) -> None:
        """Cambia los botones del mensaje que se toco."""
        message = callback.get("message") or {}
        try:
            tg._api("editMessageReplyMarkup", {
                "chat_id": str(self.chat_id),
                "message_id": message.get("message_id"),
                "reply_markup": keyboard}, self.token)
        except tg.TelegramError as error:
            logger.info("Botones sin cambiar: %s", error)


def _row(*buttons) -> list[dict]:
    return [{"text": text, "callback_data": data} for text, data in buttons]


# ------------------------------------------------------------------ entrada

def on_message(chat: Chat, text: str) -> None:
    command, _, argument = text.partition(" ")
    if not command.startswith("/"):
        return _typed_answer(chat, text)
    name = command[1:].split("@")[0].lower()
    if name == "buscar":
        return _search_now(chat)
    if name == "estado":
        return _status(chat)
    if name == "minimo":
        return _minimum(chat, argument)
    if name in ("pausa", "seguir"):
        tg.save_settings(chat.db, chat.uid, paused=name == "pausa")
        return chat.say(
            "⏸ Avisos en pausa. Tus búsquedas siguen guardando ofertas en "
            "la página. Escribe /seguir para reanudar."
            if name == "pausa" else "▶️ Listo, vuelvo a avisarte.")
    chat.say(HELP)


def on_button(chat: Chat, callback: dict) -> None:
    action, _, rest = str(callback.get("data") or "").partition(":")
    if action == "op":
        return _picked_option(chat, callback, rest)
    if action == "sk":
        return _skip(chat, callback, rest)
    handler = {"ap": _apply, "cv": _resend, "sv": _save, "no": _discard,
               "un": _restore, "ok": _sent, "ud": _undo,
               "qa": _ask_from_button}.get(action)
    if handler is None or not rest:
        return chat.answer(callback)
    from app.services.job_service import get_job_by_id

    job = get_job_by_id(chat.db, rest, uid=chat.uid, email=chat.email)
    if job is None:
        return chat.answer(callback, "Esa oferta ya no está guardada.", True)
    handler(chat, callback, job)


# -------------------------------------------------------- decidir una oferta

def _decide(chat: Chat, callback: dict, job, status: str,
            note: str) -> None:
    from app.services.job_service import update_job_status

    if job.status == "applied":
        chat.buttons(callback, tg.build_keyboard(
            job.url, job.id, "applied"))
        return chat.answer(
            callback, "Ya le diste Postularme a esta oferta.", True)
    update_job_status(chat.db, job, status, uid=chat.uid, email=chat.email)
    chat.buttons(callback, tg.build_keyboard(job.url, job.id, status))
    chat.answer(callback, note)


def _save(chat, callback, job) -> None:
    _decide(chat, callback, job, "kept", "⭐ Guardada")


def _discard(chat, callback, job) -> None:
    _decide(chat, callback, job, "discarded",
            "No te la vuelvo a mostrar.")


def _restore(chat, callback, job) -> None:
    _decide(chat, callback, job, "new", "Puede volver a aparecer.")


def _apply(chat: Chat, callback: dict, job) -> None:
    from app.services import applications

    chat.answer(callback, "Preparando tu postulación…")
    applications.start(chat.db, chat.uid, chat.email, job)
    chat.buttons(callback, tg.build_keyboard(job.url, job.id, "applied"))
    deliver_later(chat, job.id)


def _resend(chat: Chat, callback: dict, job) -> None:
    from app.services import applications

    if applications.get(chat.db, chat.uid, chat.email, job.id) is None:
        return chat.answer(
            callback, "Esa postulación ya no existe.", True)
    chat.answer(callback, "Te lo mando enseguida…")
    deliver_later(chat, job.id)


def _sent(chat: Chat, callback: dict, job) -> None:
    from app.services import applications

    app = applications.get(chat.db, chat.uid, chat.email, job.id)
    if app is None:
        return chat.answer(
            callback, "Esa postulación ya no existe.", True)
    if app.get("stage") == "por_enviar":
        applications.update(chat.db, chat.uid, chat.email, job.id,
                            stage="enviada")
    chat.buttons(callback, {"inline_keyboard": _links(app)})
    chat.answer(callback, "✅ Marcada como enviada. ¡Suerte!")


def _undo(chat: Chat, callback: dict, job) -> None:
    from app.services import applications

    app = applications.get(chat.db, chat.uid, chat.email, job.id)
    if app and app.get("stage") != "por_enviar":
        return chat.answer(
            callback, "Ya figura como enviada. Cámbiala desde la página.",
            True)
    applications.remove(chat.db, chat.uid, chat.email, job.id)
    chat.buttons(callback, tg.build_keyboard(job.url, job.id, "new"))
    chat.answer(callback, "Postulación quitada.")


# ------------------------------------------------- entregar la postulacion

def deliver_later(chat: Chat, job_id) -> None:
    """El PDF tarda: se entrega aparte para responderle ya a Telegram."""
    def work() -> None:
        from app.scheduler import _close_db
        from app.scheduler import _new_db

        db, needs_close = _new_db()
        try:
            deliver(Chat(db, chat.uid, chat.email, chat.token,
                         chat.chat_id), job_id)
        except Exception as error:  # noqa: BLE001
            logger.warning("No se entrego la postulacion %s: %s", job_id,
                           str(error)[:200])
            try:
                chat.say("⚠️ No pude terminar de mandarte la postulación. "
                         "Está en la página, en Postulaciones.")
            except tg.TelegramError:
                pass
        finally:
            _close_db(db, needs_close)

    threading.Thread(target=work, daemon=True).start()


def _wait_pdf(chat: Chat, app: dict) -> tuple[bytes | None, str]:
    """(PDF, motivo si no hay)."""
    from app.adapt.service import adapt_dir
    from app.services import applications
    from app.services import cv_files

    job_id = app["job_id"]
    applications.prepare_cv(chat.db, chat.uid, chat.email, app)
    until = time.monotonic() + PDF_WAIT_SECONDS
    while True:
        state = applications._cv_state(chat.db, app, chat.uid, chat.email)
        if state["status"] != "processing" or time.monotonic() > until:
            break
        time.sleep(1)
    if state["status"] != "done":
        return None, state.get("message") or "tardó más de lo normal"
    path = adapt_dir(job_id, chat.uid, chat.email) / "cv.pdf"
    if not path.exists():
        cv_files.restore_adapted(chat.db, job_id, chat.uid, chat.email)
    if not path.exists():
        return None, "el archivo ya no está; créalo de nuevo en la página"
    return path.read_bytes(), ""


def deliver(chat: Chat, job_id) -> None:
    """Hoja de vida, respuestas y pasos para terminar en el portal."""
    from app.services import applications

    app = applications.get(chat.db, chat.uid, chat.email, job_id)
    if app is None:
        return
    pdf, problem = _wait_pdf(chat, app)
    waiting = any(not (q.get("answer") or "").strip()
                  for q in app.get("questions") or [])
    if waiting and not app.get("auto_answered"):
        applications.auto_answer(chat.db, chat.uid, chat.email, job_id)
        app = applications.get(chat.db, chat.uid, chat.email, job_id) or app
    if pdf:
        from app.scraper.base import slugify_query

        name = slugify_query(app.get("company") or "oferta")[:60] or "oferta"
        tg._api("sendDocument", {
            "chat_id": str(chat.chat_id),
            "caption": f"Hoja de vida para {app.get('title')}"[:900],
        }, chat.token, timeout=60, files={
            "document": (f"hoja-de-vida-{name}.pdf", pdf,
                         "application/pdf")})
    chat.say(*_package(app, problem))


def _links(app: dict) -> list[list[dict]]:
    url = str(app.get("url") or "")
    if not url.startswith(("http://", "https://")):
        return []
    return [[{"text": f"🌐 Abrir en {tg.portal(app.get('source') or '')}",
              "url": url}]]


def _package(app: dict, problem: str = "") -> tuple[str, dict]:
    from app.services.applications import STAGES

    questions = app.get("questions") or []
    missing = [q for q in questions if not (q.get("answer") or "").strip()]
    pending = app.get("stage") == "por_enviar"
    stage = STAGES.get(app.get("stage") or "", "")
    head = [f"📋 <b>{tg._esc(app.get('title'))}</b>",
            tg._esc(app.get("company")), f"Estado: <b>{stage}</b>"]
    if app.get("closed"):
        head.append("⚠️ El portal dice que esta oferta ya cerró.")
    if problem:
        head.append(f"⚠️ Sin hoja de vida adaptada: {tg._esc(problem)}")
    if pending:
        head += ["", "<b>Todavía falta enviarla.</b> El portal pide tu "
                     "cuenta, así que el último paso es tuyo:",
                 "1. Abre la oferta y toca Postularme en el portal.",
                 "2. Sube la hoja de vida de arriba." if not problem else
                 "2. Usa tu hoja de vida del portal.",
                 "3. Toca cada respuesta para copiarla y pégala.",
                 "4. Vuelve aquí y toca <b>Ya la envié</b>."]
        if app.get("contact_email"):
            head += ["", "La oferta también da un correo: "
                         f"{tg._esc(app['contact_email'])}"]
    text = "\n".join(line for i, line in enumerate(head) if line or i > 2)
    answered = [q for q in questions if q not in missing]
    if answered:
        text += "\n\n<b>Respuestas</b>"
    for question in answered:
        block = (f"\n\n{tg._esc(question['text'][:300])}\n"
                 f"<code>{tg._esc(question['answer'][:900])}</code>")
        if len(text) + len(block) > 3900:
            text += "\n\nEl resto está en la página."
            break
        text += block
    rows = _links(app)
    if pending:
        job_id = app["job_id"]
        if missing:
            rows.append(_row((
                f"✍️ Responder lo que falta ({len(missing)})",
                f"qa:{job_id}")))
        rows.append(_row(("✅ Ya la envié", f"ok:{job_id}"),
                         ("↩️ Quitar", f"ud:{job_id}")))
    return text, {"inline_keyboard": rows}


# ---------------------------------------------- responder desde el chat

def _ask_from_button(chat: Chat, callback: dict, job) -> None:
    chat.answer(callback)
    _ask_next(chat, str(job.id), [])


def _ask_next(chat: Chat, job_id: str, skipped: list[str]) -> None:
    from app.services import applications

    app = applications.get(chat.db, chat.uid, chat.email, job_id)
    if app is None:
        tg.save_settings(chat.db, chat.uid, asking=None)
        return chat.say("Esa postulación ya no existe.")
    left = [q for q in app.get("questions") or []
            if not (q.get("answer") or "").strip()
            and q["id"] not in skipped]
    if not left:
        tg.save_settings(chat.db, chat.uid, asking=None)
        return chat.say(*_package(app))
    question = left[0]
    tg.save_settings(chat.db, chat.uid, asking={
        "job_id": job_id, "question": question["id"], "skipped": skipped})
    rows = [_row((option[:60], f"op:{question['id']}:{index}"))
            for index, option in enumerate(question.get("options") or [])]
    rows.append(_row(("Saltar", f"sk:{question['id']}")))
    how = ("Elige una opción o escribe tu respuesta."
           if question.get("options") else "Escribe tu respuesta.")
    chat.say(f"❓ <b>{tg._esc(question['text'][:400])}</b>\n{how}",
             {"inline_keyboard": rows})


def _asking(chat: Chat, question_id: str | None = None) -> dict | None:
    asking = tg.get_settings(chat.db, chat.uid).get("asking")
    if not asking or question_id not in (None, asking["question"]):
        return None
    return asking


def _store(chat: Chat, asking: dict, text: str) -> None:
    from app.services import applications

    applications.answer(chat.db, chat.uid, chat.email, asking["job_id"],
                        {asking["question"]: text})
    _ask_next(chat, asking["job_id"], asking.get("skipped") or [])


def _typed_answer(chat: Chat, text: str) -> None:
    asking = _asking(chat)
    if asking is None:
        return chat.say(HELP)
    _store(chat, asking, text)


def _picked_option(chat: Chat, callback: dict, rest: str) -> None:
    from app.services import applications

    question_id, _, index = rest.rpartition(":")
    asking = _asking(chat, question_id)
    app = applications.get(chat.db, chat.uid, chat.email,
                           asking["job_id"]) if asking else None
    options = next((q.get("options") or [] for q in
                    (app or {}).get("questions") or []
                    if q["id"] == question_id), [])
    if not index.isdigit() or int(index) >= len(options):
        return chat.answer(callback, "Esa pregunta ya pasó.")
    chat.answer(callback, options[int(index)])
    _store(chat, asking, options[int(index)])


def _skip(chat: Chat, callback: dict, question_id: str) -> None:
    asking = _asking(chat, question_id)
    if asking is None:
        return chat.answer(callback, "Esa pregunta ya pasó.")
    chat.answer(callback)
    _ask_next(chat, asking["job_id"],
              [*(asking.get("skipped") or []), question_id])


# ---------------------------------------------------------------- busquedas

def _searches(chat: Chat) -> list[dict]:
    from app.services.search_profiles import list_profiles_for

    return [p for p in list_profiles_for(chat.db, chat.uid, chat.email)
            if p.get("active") and not p.get("is_demo")]


def _search_now(chat: Chat) -> None:
    from app.services import run_queue

    active = _searches(chat)
    if not active:
        return chat.say("No tienes búsquedas automáticas encendidas. "
                        "Créalas en la página, en Búsquedas.")
    for profile in active:
        run_queue.submit_profile_run(
            profile["id"], uid=chat.uid, email=chat.email, wait=False)
    paused = tg.get_settings(chat.db, chat.uid).get("paused")
    chat.say("🔎 Buscando ahora. Si sale algo nuevo te lo mando en unos "
             "minutos." + ("\n⏸ Tienes los avisos en pausa: escribe "
                           "/seguir para recibirlos." if paused else ""))


def _status(chat: Chat) -> None:
    from app.database.firestore_client import as_naive_utc
    from datetime import timedelta

    active = _searches(chat)
    settings = tg.get_settings(chat.db, chat.uid)
    lines = ["🔎 <b>Búsquedas encendidas</b>"]
    for profile in active:
        last = as_naive_utc(profile.get("last_run_at"))
        when = (f"{tg.day(last)}, "
                f"{(last - timedelta(hours=5)).strftime('%H:%M')}"
                if last else "todavía no")
        lines.append(
            f"\n<b>{tg._esc(profile['name'])}</b> · cada "
            f"{profile['frequency_minutes']} min\nÚltima vez: {when} · "
            f"{profile['last_new']} nuevas de {profile['last_found']}")
        if profile.get("last_error"):
            lines.append(f"⚠️ No respondió: {tg._esc(profile['last_error'])}")
    if not active:
        lines.append("Ninguna. Créalas en la página, en Búsquedas.")
    lines.append(f"\nAvisos: {'en pausa' if settings.get('paused') else 'encendidos'}"
                 f" · coincidencia mínima: {settings.get('min_match') or 0} %")
    chat.say("\n".join(lines))


def _minimum(chat: Chat, argument: str) -> None:
    value = argument.strip().rstrip("%").strip()
    if not value.isdigit() or int(value) > 100:
        now = tg.get_settings(chat.db, chat.uid).get("min_match") or 0
        return chat.say(
            f"Ahora aviso desde {now} % de coincidencia. Para cambiarlo "
            "escribe, por ejemplo: /minimo 60")
    tg.save_settings(chat.db, chat.uid, min_match=int(value))
    chat.say(f"Listo: solo te aviso ofertas desde {int(value)} %."
             if int(value) else "Listo: te aviso todas las ofertas.")
