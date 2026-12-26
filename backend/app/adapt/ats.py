"""Revision ATS de la hoja de vida YA generada.

Lee el texto que sale del PDF (lo mismo que lee un filtro) y lo compara
con lo que pide la oferta. Es un calculo propio: cada empresa usa un ATS
distinto y ninguno publica su formula, asi que no predice el resultado de
un portal; dice que se encontro, que no, y que puede completar la persona.
"""
from __future__ import annotations

import re

from app.adapt import matcher
from app.adapt import terms
from app.adapt.html_renderer import OBJECTIVE_LABEL

# Con menos de esto la oferta no dice lo suficiente para un porcentaje.
MIN_TERMS = 3


def _visible(text: str, target_role: str) -> str:
    """Texto sin la linea del cargo objetivo: nombra lo que se busca, no
    lo que la persona sabe, y no debe contar como coincidencia."""
    text = re.sub(r"\s+", " ", str(text or ""))
    role = " ".join(str(target_role or "").split())
    return text.replace(f"{OBJECTIVE_LABEL} {role}".strip(), " ")


def _checks(text: str, content: dict, vacancy: dict, pages: int,
            max_pages: int) -> list[dict]:
    """Avisos accionables, solo los que aplican."""
    from app.adapt.selector import _when
    from app.adapt.selector import is_school_only

    out = []

    def add(code: str, message: str) -> None:
        out.append({"code": code, "message": message})

    low = terms.flat(text)
    if "\ufffd" in text or len(text) < 200:
        add("texto", "El PDF tiene muy poco texto legible.")
    name = terms.flat(content.get("full_name")).split()
    if name and not all(n in low for n in name):
        add("nombre", "Tu nombre no se lee bien en el PDF.")
    for field, label in (("email", "correo"), ("phone", "teléfono")):
        value = str(content.get(field) or "").strip()
        if not value:
            add(field, f"Falta tu {label} en el perfil.")
        elif value not in text:
            add(field, f"Tu {label} no se lee bien en el PDF.")
    if not str(content.get("title") or "").strip():
        add("titulo", "Tu perfil no tiene título profesional.")
    jobs = [e for e in content.get("experiences") or []
            if isinstance(e, dict)]
    if not jobs:
        add("experiencia", "Tu perfil no tiene experiencia laboral.")

    def listing(items) -> str:
        return ", ".join(f"«{i}»" for i in items[:3] if i)

    blank = [e.get("title") for e in jobs if not e.get("company")]
    if blank:
        add("empresa", f"Falta la empresa en {listing(blank)}.")
    undated = [e.get("title") for e in jobs if _when(e) is None]
    if undated:
        add("fechas", f"Faltan las fechas de {listing(undated)}.")
    studies = [e for e in content.get("education") or []
               if isinstance(e, dict)]
    if not studies:
        add("educacion", "Tu perfil no tiene estudios.")
    loose = [e.get("degree") or e.get("title") for e in studies
             if not e.get("institution") and not is_school_only(e)]
    if loose:
        add("institucion", f"Falta la institución de {listing(loose)}.")
    if any(is_school_only(e) for e in studies):
        add("estudio", "Hay instituciones guardadas como si fueran el "
                       "título de estudio.")
    if max_pages and pages > max_pages:
        add("paginas", f"Quedó de {pages} páginas y pediste {max_pages}.")
    if vacancy.get("english"):
        add("idioma", "La oferta está en inglés y tu hoja de vida en "
                      "español.")
    return out


def evaluate(text: str, content: dict, profile: dict, vacancy: dict,
             pages: int = 0, max_pages: int = 0) -> dict:
    """Informe: porcentaje, encontrado, en tu perfil sin salir y faltante."""
    seen = _visible(text, str(content.get("target_role") or ""))
    printed = terms.closure(terms.labels_in(seen))
    low = f" {re.sub(r' +', ' ', terms.flat(seen))} "
    own = terms.closure(terms.labels_in(matcher.profile_text(profile)))
    for skill in matcher.profile_skills(profile):
        own |= matcher.skill_labels(skill)

    found, unused, missing = [], [], []
    total = got = 0.0
    for row in vacancy.get("terms") or []:
        plain = re.sub(r" +", " ", terms.flat(row["term"])).strip()
        there = row["term"] in printed or f" {plain} " in low
        total += row["weight"]
        got += row["weight"] if there else 0
        (found if there else unused if row["term"] in own
         else missing).append(row["term"])
    return {
        "score": round(100 * got / total)
        if len(vacancy.get("terms") or []) >= MIN_TERMS else None,
        "found": found,
        "unused": unused,
        "missing": missing,
        "checks": _checks(seen, content, vacancy, pages, max_pages),
        "pages": pages,
    }
