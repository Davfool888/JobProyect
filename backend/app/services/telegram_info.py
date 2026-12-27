"""Bot de consulta: postulaciones hechas y estadisticas. Solo lee."""
from __future__ import annotations

from app.services import telegram as tg

COMMANDS = (
    ("resumen", "Mis números de un vistazo"),
    ("postulaciones", "Todas mis postulaciones"),
    ("pendientes", "Las que faltan por enviar"),
    ("sinrespuesta", "Enviadas hace 14 días o más sin respuesta"),
    ("semanas", "Cuántas envié cada semana"),
    ("portales", "Resultados por portal y coincidencia"),
    ("ofertas", "Lo que han encontrado mis búsquedas"),
    ("ayuda", "Cómo funciona este bot"),
)

HELP = (
    "📊 <b>Bot de consulta</b>\n"
    "Te muestra tus postulaciones y tus números. Aquí no se cambia nada: "
    "para postularte usa el bot de ofertas.\n\n"
    + "\n".join(f"/{name} · {text}" for name, text in COMMANDS)
    + "\n\nTambién puedes escribir una empresa o un cargo para buscarlo "
      "entre tus postulaciones.")

PAGE = 6
_ICONS = {"por_enviar": "⏳", "enviada": "📤", "en_revision": "👀",
          "entrevista": "🗣", "oferta": "🎉", "rechazada": "✖️",
          "retirada": "🚪"}


def _button(text: str, data: str) -> dict:
    return {"text": text, "callback_data": data}


MENU = [
    [_button("📊 Resumen", "resumen"), _button("📋 Todas", "lista:todas:0")],
    [_button("⏳ Por enviar", "lista:por_enviar:0"),
     _button("🔕 Sin respuesta", "sinrespuesta")],
    [_button("📅 Por semana", "semanas"), _button("🌐 Por portal",
                                                 "portales")],
]


def on_message(chat, text: str) -> None:
    command, _, _rest = text.partition(" ")
    if not command.startswith("/"):
        body, rows = _find(chat, text)
    else:
        name = command[1:].split("@")[0].lower()
        body, rows = _screen(chat, {
            "postulaciones": "lista:todas:0",
            "pendientes": "lista:por_enviar:0"}.get(name, name))
    chat.say(body, {"inline_keyboard": rows})


def on_button(chat, callback: dict) -> None:
    chat.answer(callback)
    body, rows = _screen(chat, str(callback.get("data") or ""))
    try:
        tg._api("editMessageText", {
            "chat_id": str(chat.chat_id),
            "message_id": (callback.get("message") or {}).get("message_id"),
            "text": body, "parse_mode": "HTML",
            "disable_web_page_preview": True,
            "reply_markup": {"inline_keyboard": rows}}, chat.token)
    except tg.TelegramError as error:
        if error.code != "not_modified":
            chat.say(body, {"inline_keyboard": rows})


def _screen(chat, data: str) -> tuple[str, list]:
    name, _, rest = data.partition(":")
    if name == "lista":
        stage, _, page = rest.partition(":")
        return _list(chat, stage, int(page) if page.isdigit() else 0)
    if name == "ver":
        return _detail(chat, rest)
    screen = {"resumen": _summary, "sinrespuesta": _quiet,
              "semanas": _weeks, "portales": _groups,
              "ofertas": _offers}.get(name)
    return screen(chat) if screen else (HELP, MENU)


def _apps(chat) -> list[dict]:
    """De la mas reciente a la mas antigua (sin consultar cada PDF)."""
    from app.services import applications
    from app.services import user_store
    from app.services.job_service import _store_uid

    apps = user_store.list_all(
        chat.db, _store_uid(chat.uid, chat.email), "applications")
    applications._adopt_legacy(chat.db, chat.uid, chat.email, apps)
    return sorted(apps.values(), key=lambda a: a.get("created_at") or "",
                  reverse=True)


def _analysis(chat) -> dict:
    from app.services import applications

    return applications.analysis(chat.db, chat.uid, chat.email)


def _percent(value) -> str:
    return "sin datos" if value is None else f"{value} %"


def _summary(chat) -> tuple[str, list]:
    data = _analysis(chat)
    lines = ["📊 <b>Tus postulaciones</b>",
             f"\n📤 Enviadas: <b>{data['sent']}</b> "
             f"({data['sent_this_week']} esta semana)",
             f"⏳ Por enviar: <b>{data['to_send']}</b>",
             f"💬 Con respuesta: <b>{data['answered']}</b> "
             f"({_percent(data['response_rate'])})",
             f"🗣 Entrevistas: <b>{data['interviews']}</b> "
             f"({_percent(data['interview_rate'])})",
             f"🎉 Ofertas recibidas: <b>{data['offers']}</b>"]
    if data["avg_days_to_answer"] is not None:
        lines.append("⏱ Tardan en responder: "
                     f"{data['avg_days_to_answer']} días en promedio")
    if data["without_answer"]:
        lines.append("🔕 Hay enviadas hace 14 días o más sin respuesta.")
    stages = [row for row in data["by_stage"] if row["count"]]
    if stages:
        lines.append("\n<b>Por estado</b>")
        lines += [f"{_ICONS[r['stage']]} {r['label']}: {r['count']}"
                  for r in stages]
    return "\n".join(lines), MENU


def _line(app: dict) -> str:
    when = tg.day(app.get("sent_at") or app.get("created_at"))
    company = tg._esc(app.get("company"))
    return (f"{_ICONS.get(app.get('stage'), '•')} "
            f"<b>{tg._esc((app.get('title') or '')[:90])}</b>\n"
            + " · ".join(p for p in (company, when) if p))


def _open_buttons(apps: list[dict], first: int) -> list:
    """Un boton numerado por postulacion, tres por fila."""
    buttons = [_button(f"Ver {first + i}", f"ver:{app['job_id']}")
               for i, app in enumerate(apps)]
    return [buttons[i:i + 3] for i in range(0, len(buttons), 3)]


def _numbered(apps: list[dict], first: int = 1) -> str:
    return "\n\n".join(f"{first + i}. {_line(app)}"
                       for i, app in enumerate(apps))


def _list(chat, stage: str, page: int) -> tuple[str, list]:
    from app.services.applications import STAGES

    apps = [a for a in _apps(chat)
            if stage not in STAGES or a.get("stage") == stage]
    title = STAGES.get(stage, "Todas tus postulaciones")
    if not apps:
        return f"<b>{title}</b>\n\nNo hay ninguna por ahora.", MENU
    last = (len(apps) - 1) // PAGE
    page = max(0, min(page, last))
    start = page * PAGE
    shown = apps[start:start + PAGE]
    text = (f"<b>{title}</b> · {len(apps)} en total\n\n"
            + _numbered(shown, start + 1))
    rows = _open_buttons(shown, start + 1)
    turn = []
    if page > 0:
        turn.append(_button("◀️ Más nuevas", f"lista:{stage}:{page - 1}"))
    if page < last:
        turn.append(_button("Más antiguas ▶️", f"lista:{stage}:{page + 1}"))
    if turn:
        text += f"\n\nPágina {page + 1} de {last + 1}"
        rows.append(turn)
    return text, [*rows, *MENU]


def _find(chat, words: str) -> tuple[str, list]:
    from app.analysis.fit import _norm

    wanted = _norm(words).split()
    if not wanted:
        return HELP, MENU
    found = [a for a in _apps(chat) if all(
        w in _norm(f"{a.get('title')} {a.get('company')} "
                   f"{a.get('location')} {a.get('source')}")
        for w in wanted)]
    if not found:
        return (f"No tienes postulaciones con «{tg._esc(words[:80])}».",
                MENU)
    shown = found[:PAGE]
    more = f"\n\nHay {len(found)}; te muestro {PAGE}." \
        if len(found) > PAGE else ""
    return (f"🔎 <b>{tg._esc(words[:80])}</b>\n\n" + _numbered(shown) + more,
            [*_open_buttons(shown, 1), *MENU])


def _detail(chat, job_id: str) -> tuple[str, list]:
    from app.services import applications

    app = applications.get(chat.db, chat.uid, chat.email, job_id)
    if app is None:
        return "Esa postulación ya no existe.", MENU
    stage = app.get("stage") or "por_enviar"
    lines = [f"<b>{tg._esc(app.get('title'))}</b>"]
    for icon, value in (("🏢", app.get("company")),
                        ("📍", app.get("location")),
                        ("💰", app.get("salary")),
                        ("🌐", tg.portal(app.get("source") or ""))):
        if value:
            lines.append(f"{icon} {tg._esc(value)}")
    if app.get("match_score") is not None:
        lines.append(f"🎯 Coincidencia: {int(app['match_score'])} %")
    lines.append(f"\n{_ICONS.get(stage, '•')} Estado: "
                 f"<b>{applications.STAGES.get(stage, stage)}</b>")
    if app.get("closed"):
        lines.append("⚠️ El portal dice que esta oferta ya cerró.")
    lines.append("\n<b>Historia</b>")
    for event in (app.get("events") or [])[-10:]:
        what = applications.STAGES.get(event.get("stage") or "", "Creada")
        lines.append(f"{tg.day(event.get('at'))} · {what}")
    if app.get("note"):
        lines.append(f"\n📝 {tg._esc(app['note'][:600])}")
    rows = []
    if str(app.get("url") or "").startswith(("http://", "https://")):
        rows.append([{"text": "Ver oferta", "url": app["url"]}])
    return "\n".join(lines), [*rows, *MENU]


def _quiet(chat) -> tuple[str, list]:
    rows = _analysis(chat)["without_answer"]
    if not rows:
        return ("🔕 No tienes postulaciones de 14 días o más sin "
                "respuesta."), MENU
    text = "🔕 <b>Sin respuesta hace 14 días o más</b>\n\n" + "\n\n".join(
        f"{i}. <b>{tg._esc(r['title'][:90])}</b>\n"
        f"{tg._esc(r['company'])} · {r['days']} días"
        for i, r in enumerate(rows, 1))
    return text, [*_open_buttons(rows, 1), *MENU]


def _bar(value: int, top: int) -> str:
    return "▇" * max(1, round(10 * value / top)) if value else "·"


def _weeks(chat) -> tuple[str, list]:
    from datetime import date

    weeks = _analysis(chat)["per_week"]
    top = max(w["count"] for w in weeks) or 1
    lines = ["📅 <b>Enviadas por semana</b>\n"]
    for week in weeks:
        start = date.fromisoformat(week["week"])
        label = f"{start.day:>2} {tg._MONTHS[start.month - 1]}"
        lines.append(f"<code>{label} {_bar(week['count'], top)} "
                     f"{week['count']}</code>")
    return "\n".join(lines), MENU


def _groups(chat) -> tuple[str, list]:
    data = _analysis(chat)
    if not data["sent"]:
        return "Todavía no hay postulaciones enviadas para comparar.", MENU

    def table(rows) -> list[str]:
        return [f"{tg._esc(tg.portal(r['label']))}: {r['sent']} enviadas, "
                f"{r['answered']} con respuesta, "
                f"{r['interviews']} entrevistas" for r in rows]

    lines = ["🌐 <b>Por portal</b>", *table(data["by_source"])]
    if data["by_match"]:
        lines += ["\n🎯 <b>Por coincidencia</b>", *table(data["by_match"])]
    return "\n".join(lines), MENU


def _offers(chat) -> tuple[str, list]:
    from app.services import offers

    data = offers.summary(chat.db, chat.uid, chat.email)
    shown = len(tg.sent_records(chat.db, chat.uid))
    return (f"🔎 <b>Ofertas</b>\n\nEncontradas esta semana: "
            f"<b>{data['found_this_week']}</b>\nPor decidir: "
            f"<b>{data['deck_total']}</b>\nGuardadas: "
            f"<b>{data['saved']}</b>\nBloqueadas por tus filtros: "
            f"<b>{data['blocked']}</b>\nAvisadas por Telegram: "
            f"<b>{shown}</b>"), MENU
