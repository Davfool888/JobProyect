"""Respuestas a las preguntas de una postulacion con lo que ya se sabe.

Primero reglas directas sobre el perfil; lo que quede puede responderlo
la IA de la persona, si configuro una clave. Nunca se inventa: si el
perfil no lo dice, la pregunta queda en blanco para la persona.
"""
from __future__ import annotations

from datetime import date
import logging
import re
import unicodedata

logger = logging.getLogger(__name__)

_ENGLISH = {"a1": "Básico", "a2": "Básico", "b1": "Intermedio",
            "b2": "Intermedio", "c1": "Avanzado", "c2": "Avanzado",
            "native": "Nativo", "nativo": "Nativo"}


def _plain(text) -> str:
    value = unicodedata.normalize("NFKD", str(text or "").lower())
    value = "".join(c for c in value if not unicodedata.combining(c))
    return " ".join(re.sub(r"[^a-z0-9+#]+", " ", value).split())


_NO_JOBS = "Aún no tengo experiencia laboral"


def _years_text(value) -> str:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return ""
    if number <= 0:
        return _NO_JOBS
    if number < 1:
        return f"{round(number * 12)} meses"
    shown = f"{number:g}".replace(".", ",")
    return f"{shown} {'año' if number == 1 else 'años'}"


def _month(value) -> int | None:
    found = re.match(r"(\d{4})(?:-(\d{1,2}))?", str(value or ""))
    if not found:
        return None
    return int(found[1]) * 12 + int(found[2] or 1) - 1


def _entry_text(entry: dict) -> str:
    parts = [entry.get("title"), entry.get("description"),
             *(entry.get("skills") or []), *(entry.get("tools") or [])]
    for view in entry.get("perspectives") or []:
        parts += [view.get("description"), *(view.get("skills") or []),
                  *(view.get("tools") or [])]
    return f" {_plain(' '.join(str(p) for p in parts if p))} "


def _all_skills(rich: dict) -> list[str]:
    groups = rich.get("skills")
    grouped = [s for items in groups.values() for s in items or []] \
        if isinstance(groups, dict) else list(groups or [])
    return [str(s) for s in dict.fromkeys(
        [*grouped, *(rich.get("technical_skills") or [])]) if s]


def _where(entry: dict) -> str:
    title, company = entry.get("title"), entry.get("company")
    return f"{title} en {company}" if title and company \
        else str(title or company or "")


def _experience_with(skill: str, rich: dict) -> str:
    """Cuanto y donde se uso; suma los empleos sin contar dos veces."""
    needle = f" {_plain(skill)} "
    used = [e for e in rich.get("experience") or []
            if needle in _entry_text(e)]
    months: set[int] = set()
    today = date.today()
    for entry in used:
        start = _month(entry.get("start_date"))
        end = today.year * 12 + today.month - 1 \
            if entry.get("is_current") else _month(entry.get("end_date"))
        if start is not None and end is not None:
            months.update(range(start, end + 1))
    places = ", ".join(filter(None, (_where(e) for e in used[:2])))
    if months and places:
        total = len(months)
        span = f"{total} {'mes' if total == 1 else 'meses'}" \
            if total < 12 else _years_text(round(total / 12 * 2) / 2)
        return f"{span}, como {places}."
    if places:
        return f"Lo he usado como {places}."
    if any(_plain(s) == needle.strip() for s in _all_skills(rich)):
        return f"Manejo {skill}; hace parte de mis habilidades."
    return ""


def _city(flat: dict, rich: dict) -> str:
    personal = rich.get("personal") or {}
    city = personal.get("city")
    if isinstance(city, dict):
        city = city.get("label")
    return str(city or personal.get("location") or flat.get("location")
               or "")


def _english(rich: dict) -> str:
    for item in rich.get("languages") or []:
        name = _plain(item.get("language_label") or item.get("language"))
        if name in ("ingles", "english", "en"):
            return _ENGLISH.get(str(item.get("level") or "").lower(), "")
    return ""


def _studies(rich: dict) -> str:
    rows = [e for e in rich.get("education") or [] if e.get("degree")]
    if not rows:
        return ""
    last = max(rows, key=lambda e: _month(
        e.get("end_date") or e.get("start_date")) or 0)
    place = last.get("institution")
    return f"{last['degree']}, {place}" if place else str(last["degree"])


def _topic(text: str) -> str:
    """De que trata la pregunta ("" si no es una de las conocidas)."""
    for topic, pattern in (
        ("salario", r"(aspiracion|expectativa|pretension)\w* "
                    r"(salarial|economica)|(cuanto|que salario) "
                    r"(quieres|esperas|aspiras|deseas)"),
        ("ingles", r"\bingles\b|\benglish\b"),
        ("disponibilidad", r"cuando (puedes|podrias) (empezar|iniciar|"
                           r"ingresar)|disponibilidad (para|de) "
                           r"(empezar|iniciar|ingres|inicio)"),
        ("traslado", r"disponibilidad (para|de) (viajar|traslad)|"
                     r"(puedes|podrias) (viajar|trasladarte)"),
        ("ciudad", r"en que (ciudad|municipio)|donde (vives|resides)|"
                   r"(lugar|ciudad) de residencia"),
        ("estudios", r"nivel (de estudios|educativo|academico|de "
                     r"formacion)|que (estudiaste|estudios)|"
                     r"(ultimo|cual es tu) titulo|formacion academica"),
        ("actual", r"(trabajas|laboras|empleado|laborando|trabajando) "
                   r"(actualmente|hoy)|actualmente (trabajas|laboras|"
                   r"estas (trabajando|laborando))"),
    ):
        if re.search(pattern, text):
            return topic
    return ""


def facts(flat: dict, rich: dict) -> dict[str, str]:
    """Respuestas que salen tal cual del perfil, por tema."""
    out = {
        "salario": str(flat.get("min_salary") or ""),
        "experiencia": _years_text(rich.get("years_experience")),
        "ciudad": _city(flat, rich),
        "ingles": _english(rich),
        "estudios": _studies(rich),
    }
    jobs = rich.get("experience") or []
    if jobs:
        now = next((e for e in jobs if e.get("is_current")), None)
        out["actual"] = (f"Sí, como {_where(now)}." if now
                         else "No, estoy disponible.")
    return {key: value for key, value in out.items() if value}


def suggest(question: dict, flat: dict, rich: dict,
            saved: dict[str, str]) -> str:
    """La respuesta que se puede dar hoy, o "" si el perfil no la dice."""
    key = question.get("id") or ""
    known = facts(flat, rich)
    # Se guardo cuando el perfil aun no tenia empleos.
    old = saved.get(key) == _NO_JOBS and known.get(key)
    if saved.get(key) and not old:
        return saved[key]
    if known.get(key):
        return known[key]
    text = _plain(question.get("text"))
    topic = _topic(text)
    if topic:
        return saved.get(topic) or known.get(topic, "")
    if "experiencia" not in text and "manej" not in text:
        return ""
    hits = [s for s in _all_skills(rich)
            if len(_plain(s)) > 1 and f" {_plain(s)} " in f" {text} "]
    if hits:
        return _experience_with(max(hits, key=len), rich)
    # Solo la pregunta general: "¿cuántos años de experiencia en X?"
    # sobre algo que el perfil no nombra queda para la persona.
    if re.fullmatch(r"(cuantos anos|cuanto tiempo|cuanta|que) (de )?"
                    r"experiencia( laboral)?( general| total)?"
                    r"( tienes| posees)?( en (este|el) cargo)?", text):
        return known.get("experiencia", "")
    # Un oficio que no esta en las habilidades pero si en un empleo.
    about = re.search(r"experiencia .*?(?:en|con|como) (.{4,60})$", text)
    if about and not about[1].startswith(("el ", "la ", "este ", "los ")):
        return _experience_with(about[1], rich)
    return ""


def profile_text(flat: dict, rich: dict) -> str:
    """El perfil en texto plano, sin datos de contacto."""
    lines = [f"{key}: {value}" for key, value in facts(flat, rich).items()]
    if rich.get("professional_summary"):
        lines.append(f"Resumen: {rich['professional_summary']}")
    skills = _all_skills(rich)
    if skills:
        lines.append("Habilidades: " + ", ".join(skills[:60]))
    for entry in rich.get("experience") or []:
        end = "hoy" if entry.get("is_current") else entry.get("end_date")
        views = " ".join(str(v.get("description") or "")
                         for v in entry.get("perspectives") or [])
        lines.append(
            f"Empleo: {_where(entry)} ({entry.get('start_date') or '?'} a "
            f"{end or '?'}). {entry.get('description') or ''} {views}")
    for entry in rich.get("education") or []:
        lines.append(f"Estudio: {entry.get('degree') or ''}, "
                     f"{entry.get('institution') or ''}")
    for entry in rich.get("languages") or []:
        lines.append(f"Idioma: {entry.get('language_label') or ''} "
                     f"{entry.get('level') or ''}")
    return "\n".join(lines)[:7000]


def with_ai(client, questions: list[dict], flat: dict, rich: dict,
            offer: dict) -> dict[str, str]:
    """Borradores de la IA de la persona, comprobados con su perfil."""
    from app.adapt.rewrite import verify_claims
    from app.ai.providers.gemini import _extract_json

    source = profile_text(flat, rich)
    listed = "\n".join(
        f"{i}. {q['text']}"
        + (f" (elige una: {' / '.join(q['options'])})"
           if q.get("options") else "")
        for i, q in enumerate(questions))
    raw = client.generate(
        "Responde exclusivamente con JSON valido.",
        "Eres la persona de este PERFIL y respondes las preguntas de una "
        "postulación en primera persona, en español, con una a tres frases "
        "naturales. Usa SOLO hechos del PERFIL. Si el perfil no permite "
        "responder con certeza, deja \"\" en esa pregunta: no inventes "
        "experiencia, cifras, fechas, disponibilidad ni datos legales. "
        'Formato: {"answers": [{"index": 0, "answer": "..."}]}.\n\n'
        f"OFERTA: {offer.get('title', '')} en {offer.get('company', '')}\n"
        f"PERFIL:\n{source}\n\nPREGUNTAS:\n{listed}")
    parsed = _extract_json(raw)
    out: dict[str, str] = {}
    for item in (parsed or {}).get("answers") or []:
        try:
            question = questions[int(item["index"])]
            answer = str(item.get("answer") or "").strip()[:1200]
        except (KeyError, TypeError, ValueError, IndexError):
            continue
        if not answer:
            continue
        if question.get("options"):
            if answer in question["options"]:
                out[question["id"]] = answer
            continue
        allowed = " . ".join([source, question["text"],
                              str(offer.get("title")),
                              str(offer.get("company"))])
        ok, reason = verify_claims(allowed, answer, max_new=0.7)
        if ok:
            out[question["id"]] = answer
        else:
            logger.info("Respuesta de IA descartada: %s", reason)
    return out
