"""Une lo leido de una hoja de vida con el perfil que ya existe.

Manda el documento en lo que trae; lo que no trae se conserva. Una misma
experiencia, estudio, proyecto, curso o idioma se completa, no se repite.
"""
from __future__ import annotations

import re
import unicodedata

# Seccion -> (campo que la identifica, campo que la distingue).
_KEYS = {
    "experience": ("title", "company"),
    "education": ("degree", "institution"),
    "projects": ("name", None),
    "certifications": ("name", "institution"),
    "languages": ("language", None),
}


def _plain(value) -> str:
    text = unicodedata.normalize("NFKD", str(value or "").lower())
    text = "".join(c for c in text if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9+#]+", " ", text).strip()


def _filled(data: dict) -> dict:
    return {k: v for k, v in data.items() if v not in (None, "", [], {})}


def _same(old: dict, new: dict, name: str, other: str | None) -> bool:
    if _plain(old.get(name)) != _plain(new.get(name)):
        return False
    if other is None:
        return True
    first, second = _plain(old.get(other)), _plain(new.get(other))
    # Sin empresa o institucion anotada, basta el nombre.
    return not first or not second or first == second


def _entries(old: list, new: list, name: str, other: str | None) -> list:
    left = [dict(item) for item in old or [] if isinstance(item, dict)]
    out = []
    for item in new:
        match = next((e for e in left if _same(e, item, name, other)), None)
        if match is None:
            out.append(item)
            continue
        left.remove(match)
        merged = {**match, **_filled(item)}
        if match.get("id"):
            merged["id"] = match["id"]
        out.append(merged)
    return out + left


def _names(*lists) -> list[str]:
    found: dict[str, str] = {}
    for items in lists:
        for item in items or []:
            found.setdefault(_plain(item), item)
    found.pop("", None)
    return list(found.values())


def merge_import(current: dict, found: dict) -> dict:
    """Perfil listo para guardar. No modifica lo que recibe."""
    out = dict(current)
    out["personal"] = {**(current.get("personal") or {}),
                       **_filled(found.get("personal") or {})}
    if found.get("professional_summary"):
        out["professional_summary"] = found["professional_summary"]
    if found.get("years_experience") and not current.get("years_experience"):
        out["years_experience"] = found["years_experience"]
    for section, (name, other) in _KEYS.items():
        if found.get(section):
            out[section] = _entries(
                current.get(section), found[section], name, other)
    old, new = current.get("skills") or {}, found.get("skills") or {}
    if isinstance(old, dict):
        out["skills"] = {group: _names(old.get(group), new.get(group))
                         for group in {**old, **new}}
    for key in ("technical_skills", "soft_skills"):
        out[key] = _names(current.get(key), found.get(key))
    return out
