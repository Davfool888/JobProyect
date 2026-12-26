"""Matching deterministico oferta <-> perfil para la hoja de vida.

Dice que pide la oferta (con peso), que de eso tiene la persona y que
tan cerca esta de la vacante cada experiencia, proyecto o estudio.
Sin IA y sin red. Nunca filtra ni reescribe: solo puntua.
"""
from __future__ import annotations

import re

from app.adapt import terms

# Lo usa profile/textfix para no partir estos nombres.
EXTRA_SKILLS: list[str] = [
    "JavaScript", "TypeScript", "React", "Angular", "Vue", "Node.js",
    "VS Code", "JSON", "Postman", "Scrum", "Figma", ".NET", "C#",
    "Java", "Spring", "MySQL",
]


def _vocab() -> list[tuple[str, list[str]]]:
    """[(etiqueta, [variantes])] de signals + extras de desarrollo.
    Base de la verificacion de textos reescritos (adapt/rewrite)."""
    from app.analysis import signals as sig

    vocab: list[tuple[str, list[str]]] = [
        (label, [label, *aliases]) for label, aliases, _tier in sig.SKILLS
    ]
    seen = {label.lower() for label, _ in vocab}
    for tool in [*sig.TOOLS, *EXTRA_SKILLS]:
        if tool.lower() not in seen:
            vocab.append((tool, [tool]))
            seen.add(tool.lower())
    return vocab


def experiences_of(profile: dict) -> list[dict]:
    items = profile.get("experiences") or profile.get("experience") or []
    return [i for i in items if isinstance(i, dict)]


def profile_skills(profile: dict) -> list[str]:
    """Habilidades que la persona declara, unicas y en su orden: listas,
    grupos y las que marco en cada experiencia, proyecto o estudio."""
    ordered = list(profile.get("skills_technical") or [])
    groups = profile.get("skills_groups") or {}
    if isinstance(groups, dict):
        for group in groups.values():
            ordered.extend(group or [])
    ordered.extend(profile.get("skills_soft") or [])
    for items in (experiences_of(profile), profile.get("projects"),
                  profile.get("education"), profile.get("certifications")):
        for item in items or []:
            if isinstance(item, dict):
                ordered.extend(item.get("technical_skills") or [])
                ordered.extend(item.get("technologies") or [])
    out: dict[str, str] = {}
    for skill in ordered:
        text = terms.tidy(skill)
        if text:
            out.setdefault(terms.key(text) or text.lower(), text)
    return list(out.values())


def item_text(item: dict) -> str:
    parts = [item.get(k) for k in (
        "title", "name", "degree", "company", "institution", "description")]
    for field in ("bullets", "achievements", "technical_skills",
                  "technologies"):
        value = item.get(field)
        if isinstance(value, list):
            parts.extend(value)
    return " . ".join(str(p) for p in parts if p)


def profile_text(profile: dict) -> str:
    """Todo lo que la persona conto de si misma."""
    parts = [profile.get("title"), profile.get("summary")]
    parts += profile_skills(profile)
    for key in ("projects", "education", "certifications", "other_studies"):
        parts += [item_text(i) for i in profile.get(key) or []
                  if isinstance(i, dict)]
    parts += [item_text(i) for i in experiences_of(profile)]
    for lang in profile.get("languages") or []:
        if isinstance(lang, dict):
            parts.append(lang.get("label"))
    parts += [k for k in profile.get("other_knowledge") or []
              if isinstance(k, str)]
    return " . ".join(str(p) for p in parts if p)


def skill_labels(skill: str) -> set[str]:
    return terms.closure({terms.label_of(skill)} | terms.labels_in(skill))


def relevance(text: str, vacancy: dict) -> float:
    """Cuanto habla este texto de lo que la vacante pide."""
    labels = terms.closure(terms.labels_in(text))
    points = sum(row["weight"] for row in vacancy.get("terms") or []
                 if row["term"] in labels)
    vocabulary = vacancy.get("vocabulary") or {}
    shared = sorted((vocabulary[s] for s in terms.stems(text)
                     if s in vocabulary), reverse=True)[:8]
    points += 0.25 * sum(shared)
    # Entre dos logros igual de cercanos, gana el que trae cifras.
    if points and re.search(r"\d", text):
        points += 0.4
    return round(points, 3)


def _ranked(items, vacancy: dict) -> list[dict]:
    """Copias ordenadas por cercania; `index` = lugar en el perfil."""
    rows = [{"score": relevance(item_text(item), vacancy),
             "index": i, "item": dict(item)}
            for i, item in enumerate(items or []) if isinstance(item, dict)]
    rows.sort(key=lambda row: (-row["score"], row["index"]))
    return rows


def match_offer_profile(offer: dict, profile: dict) -> dict:
    """Compara oferta y perfil. Todo local y deterministico."""
    from app.adapt.vacancy import analyze_vacancy
    from app.analysis.signals import norm

    skills = profile_skills(profile)
    vacancy = analyze_vacancy(offer, skills)
    asked = {row["term"]: row for row in vacancy["terms"]}

    matched = [s for s in skills if skill_labels(s) & set(asked)]
    have = terms.closure(terms.labels_in(profile_text(profile)))
    for skill in skills:
        have |= skill_labels(skill)
    missing = [label for label in asked if label not in have]
    total = sum(row["weight"] for row in asked.values())
    got = sum(row["weight"] for label, row in asked.items() if label in have)

    modality_offer = norm(offer.get("modality"))
    modality_profile = norm(profile.get("modality"))
    place, home = norm(offer.get("location")), norm(profile.get("location"))
    blob = norm(f"{offer.get('title')} {offer.get('description')} "
                f"{offer.get('location')}")
    years = profile.get("years_experience")
    try:
        years = float(years) if years not in (None, "") else None
    except (TypeError, ValueError):
        years = None
    return {
        "percentage": round(100 * got / total) if total else 0,
        "matched_skills": matched,
        "missing_skills": missing,
        "vacancy": vacancy,
        "experiences": _ranked(experiences_of(profile), vacancy),
        "projects": _ranked(profile.get("projects"), vacancy),
        "certifications": _ranked(profile.get("certifications"), vacancy),
        "education": _ranked(profile.get("education"), vacancy),
        "other_studies": profile.get("other_studies") or [],
        "other_knowledge": profile.get("other_knowledge") or [],
        "modality_ok": (not modality_offer or not modality_profile
                        or modality_offer == modality_profile),
        "location_ok": (not place or not home or home in blob
                        or place in home),
        "target_roles_matched": [
            role for role in profile.get("target_roles") or []
            if norm(role) and norm(role) in blob],
        "years_experience": years,
    }
