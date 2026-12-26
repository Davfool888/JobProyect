"""Que va en la hoja de vida de ESTA vacante, y en que orden.

Adaptar es elegir, ordenar y nombrar lo que la persona ya tiene:
- resumen: su frase de presentacion y lo que toca la vacante;
- empleos: del mas reciente al mas antiguo, con sus logros mas cercanos
  a la vacante primero;
- habilidades: las que pide la oferta arriba y con sus palabras.
Nada se agrega. Lo que se deja por fuera queda en `omitted`.
"""
from __future__ import annotations

import re

from app.adapt import matcher
from app.adapt import terms
from app.adapt.defaults import LIMIT_DEFAULTS

MAX_KEY_SKILLS = 14
_GROUP_TITLES = {
    "data": "Análisis de Datos", "analysis": "Análisis de Datos",
    "data_analysis": "Análisis de Datos",
    "languages": "Lenguajes y Análisis",
    "programming": "Lenguajes de Programación",
    "bi": "BI y Visualización", "databases": "Bases de Datos",
    "automation": "Automatización y APIs", "backend": "Desarrollo Backend",
    "ml": "Machine Learning / Computer Vision", "tools": "Herramientas",
    "business": "Negocios e Inteligencia de Negocios",
}


def _limit(config: dict | None, key: str) -> int:
    """Limite desde pdf_config. 0 o ausente = el normal."""
    try:
        value = int((config or {}).get(key) or 0)
    except (TypeError, ValueError):
        value = 0
    return value if value > 0 else LIMIT_DEFAULTS[key]


# ------------------------------------------------------------------ fechas

def _month(value) -> int | None:
    from app.adapt.html_renderer import _parse_ymd

    parsed = _parse_ymd(value)
    return int(parsed[0]) * 12 + int(parsed[1] or 1) if parsed else None


def period_years(item: dict) -> list[int]:
    return [int(y) for y in re.findall(
        r"\b(?:19|20)\d{2}\b",
        f"{item.get('period') or ''} {item.get('year') or ''}")]


def _when(item: dict) -> tuple[int, int] | None:
    """(fin, inicio) para ordenar; None si no hay fechas."""
    start = _month(item.get("start") or item.get("start_date"))
    end = _month(item.get("end") or item.get("end_date"))
    text = f"{item.get('period') or ''} {item.get('year') or ''}".lower()
    years = period_years(item)
    if years and start is None and end is None:
        start, end = years[0] * 12, years[-1] * 12 + 11
    if item.get("is_current") or "actual" in text:
        end = 10 ** 6
    if start is None and end is None:
        return None
    return (end if end is not None else start,
            start if start is not None else end)


def newest_first(rows: list[dict]) -> list[dict]:
    """Del mas reciente al mas antiguo. Si a alguno le falta la fecha se
    respeta el orden del perfil: adivinar seria peor."""
    rows = sorted(rows, key=lambda r: r.get("index", 0))
    dates = [_when(r["item"]) for r in rows]
    if any(d is None for d in dates):
        return rows
    order = sorted(range(len(rows)), key=lambda i: dates[i], reverse=True)
    return [rows[i] for i in order]


# ------------------------------------------------------------------ textos

def _sentences(text) -> list[str]:
    from app.adapt.html_renderer import _split_sentences

    return _split_sentences(re.sub(r"\s+", " ", str(text or "")))


def _join(items: list[str]) -> str:
    return items[0] if len(items) == 1 else \
        ", ".join(items[:-1]) + (" e " if re.match(
            r"h?i(?!e)", terms.flat(items[-1])) else " y ") + items[-1]


def adapt_summary(profile: dict, vacancy: dict, key_skills: list[str],
                  years: float | None) -> str:
    """La presentacion de la persona, sin lo ajeno a esta vacante.

    La primera frase (quien es) siempre abre. Del resto quedan, en su
    orden, las que hablan de la vacante. Si faltan por nombrar
    habilidades suyas que la oferta pide, cierra con ellas.
    """
    sentences = _sentences(profile.get("summary"))
    out = sentences[:1]
    rest = sentences[1:]
    near = [s for s in rest if terms.closure(terms.labels_in(s))
            & {r["term"] for r in vacancy.get("terms") or []}]
    out += near if vacancy.get("terms") else rest
    title = str(profile.get("title") or "").strip()
    if not out and title:
        out = [f"{title}."]
    text = " ".join(s if s[-1] in ".!?" else s + "." for s in out)
    if out and years and vacancy.get("years") \
            and not re.search(r"\baños?\b", text):
        amount = f"{years:g}".replace(".", ",")
        text += (f" {amount} {'año' if years == 1 else 'años'} "
                 "de experiencia laboral.")
    said = terms.closure(terms.labels_in(text))
    pending = [s for s in key_skills
               if not (matcher.skill_labels(s.split(" (")[0]) & said)
               and terms.key(s.split(" (")[0]) not in terms.key(text)][:6]
    if pending and (out or len(pending) > 1):
        text = f"{text} Conocimientos en {_join(pending)}.".strip()
    return text


def pick_bullets(bullets: list[str], vacancy: dict, limit: int) -> list[str]:
    """Los logros mas cercanos primero, sin repetir casi lo mismo."""
    scored = sorted(
        ((matcher.relevance(b, vacancy), i, b)
         for i, b in enumerate(bullets)), key=lambda r: (-r[0], r[1]))
    out: list[str] = []
    seen: list[set[str]] = []
    for _, _, bullet in scored:
        roots = terms.stems(bullet)
        if any(roots and len(roots & other) / len(roots | other) > 0.6
               for other in seen):
            continue
        seen.append(roots)
        out.append(bullet)
    return out[:limit]


def _short(text: str, vacancy: dict, limit: int) -> str:
    """Primera frase y las mas cercanas a la vacante, en su orden."""
    sentences = _sentences(text)
    if len(" ".join(sentences)) <= limit or len(sentences) < 2:
        return " ".join(sentences)
    keep, size = {0}, len(sentences[0])
    ranked = sorted(range(1, len(sentences)), key=lambda i: (
        -matcher.relevance(sentences[i], vacancy), i))
    for i in ranked:
        if size + len(sentences[i]) <= limit:
            keep.add(i)
            size += len(sentences[i])
    return " ".join(sentences[i] for i in sorted(keep))


# ------------------------------------------------------------- habilidades

def key_skills(profile: dict, vacancy: dict) -> list[str]:
    """Lo que la oferta pide y la persona declara, por peso y escrito
    como lo busca la oferta."""
    skills = matcher.profile_skills(profile)
    soft = {terms.key(s) for s in profile.get("skills_soft") or []}
    out: list[str] = []
    used: set[str] = set()
    for row in vacancy.get("terms") or []:
        exact = next((s for s in skills
                      if terms.label_of(s) == row["term"]), None)
        near = exact or next((s for s in skills if row["term"]
                              in terms.labels_in(s)
                              and len(s.split()) <= 5), None)
        if near:
            name = terms.wording(near, row["words"])
        elif any(row["term"] in matcher.skill_labels(s) for s in skills):
            name = row["term"]  # SQL para quien declara PostgreSQL
        else:
            continue
        own = terms.key(name.split(" (")[0])
        if own in used or own in soft:
            continue
        used.add(own)
        out.append(name[0].upper() + name[1:])
    # "Excel" sobra si ya dice "Excel avanzado".
    out = [s for s in out if not any(
        o != s and terms.key(o).startswith(terms.key(s) + " ")
        and "(" not in o for o in out)]
    return out[:MAX_KEY_SKILLS]


def skill_sections(profile: dict, vacancy: dict, chosen: list[str],
                   extra: int = 24) -> tuple[list[dict], int]:
    """Bloques de la seccion de habilidades y cuantas quedaron fuera."""
    sections = []
    shown: set[str] = set()

    def mark(name: str) -> None:
        # "KPIs" e "indicadores" son lo mismo: se escribe una vez.
        shown.update(terms.key(f) for f in (
            name, *terms._same().get(terms.key(name), ())))

    for name in chosen:
        mark(name.split(" (")[0])
    if chosen:
        sections.append({"title": "Competencias clave", "items": chosen})
    groups: dict[str, list[str]] = {}
    raw = profile.get("skills_groups") or {}
    for name, title in _GROUP_TITLES.items():
        groups.setdefault(title, []).extend(raw.get(name) or [])
    rest = "Otras" if any(groups.values()) else "Competencias Técnicas"
    groups[rest] = list(profile.get("skills_technical") or [])

    asked = {r["term"] for r in vacancy.get("terms") or []}
    blocks = []
    for order, (title, items) in enumerate(groups.items()):
        near = sum(bool(matcher.skill_labels(i) & asked) for i in items)
        fresh = []
        for item in items:
            item = terms.tidy(item)
            if item and terms.key(item) not in shown:
                mark(item)
                fresh.append(item)
        if fresh:
            blocks.append((-near, order, title, fresh))
    total = sum(len(b[3]) for b in blocks)
    # Sin nada en comun con la oferta no hay criterio para recortar.
    cap = extra if chosen else max(extra, 40)
    room = cap
    for near, _, title, items in sorted(blocks):
        items = items[:min(room, 10 if chosen else room)]
        if items:
            sections.append({"title": title, "items": items})
            room -= len(items)
    return sections, total - (cap - room)


# --------------------------------------------------------------- secciones

_SCHOOL = re.compile(
    r"^(?:universidad|politecnico|sena\b|servicio nacional|instituto|"
    r"colegio|corporacion|fundacion|academia|escuela|platzi|coursera|udemy|"
    r"institucion)|\b(?:academy|university|institute)\b")


_COURSES = re.compile(r"platzi|coursera|udemy|academy|academia")


def is_school_only(item: dict) -> bool:
    """True si en "titulo" quedo el nombre de la institucion."""
    degree = terms.flat(item.get("degree") or item.get("title")).strip()
    return bool(_SCHOOL.search(degree)) and not item.get("institution")


def _education(rows: list[dict], limit: int) -> list[dict]:
    titled = [r for r in rows if not is_school_only(r["item"])]
    schools: dict[str, dict] = {}
    for row in sorted((r for r in rows if is_school_only(r["item"])),
                      key=lambda r: (bool(_COURSES.search(terms.flat(
                          r["item"].get("degree")
                          or r["item"].get("title")))),
                          _when(r["item"]) is None, r.get("index", 0))):
        name = terms.key(row["item"].get("degree")
                         or row["item"].get("title"))
        schools.setdefault(name, row)
    chosen = newest_first(titled)[:limit]
    chosen += list(schools.values())[:max(0, limit - len(chosen))]
    return [r["item"] for r in chosen]


def select_cv_content(profile: dict, offer: dict, matching: dict,
                      config: dict | None = None) -> dict:
    """Contenido de la hoja de vida (los topes del usuario mandan)."""
    vacancy = matching.get("vacancy") or {}
    chosen = key_skills(profile, vacancy)
    omitted = {"bullets": 0, "projects": 0, "skills": 0, "experiences": 0}

    # Empleos: los mas cercanos, sin perder nunca el mas reciente.
    rows = matching.get("experiences") or []
    limit = _limit(config, "max_experiences")
    picked = rows[:limit]
    latest = newest_first(rows)[:1]
    if latest and latest[0] not in picked:
        picked = picked[:limit - 1] + latest
    omitted["experiences"] = len(rows) - len(picked)
    best = max((r["score"] for r in picked), default=0)
    try:
        user_cap = int((config or {}).get("max_bullets") or 0)
    except (TypeError, ValueError):
        user_cap = 0
    asked = {r["term"] for r in vacancy.get("terms") or []}
    experiences = []
    for row in newest_first(picked):
        exp = dict(row["item"])
        own = [re.sub(r"\s+", " ", str(b)).strip() for b in
               exp.get("bullets") or exp.get("achievements") or [] if b]
        # Sin logros sueltos, salen de las frases de la descripcion.
        own = own or _sentences(exp.get("description"))[1:]
        cap = user_cap or (6 if row["score"] == best else 4)
        exp["bullets"] = pick_bullets(own, vacancy, cap)
        omitted["bullets"] += len(own) - len(exp["bullets"])
        exp["technical_skills"] = sorted(
            exp.get("technical_skills") or [],
            key=lambda s: not (matcher.skill_labels(s) & asked))[:8]
        experiences.append(exp)

    # Proyectos: solo los que aportan, si alguno aporta.
    rows = matching.get("projects") or []
    top = rows[:_limit(config, "max_projects")]
    if top and top[0]["score"] > 0 and experiences:
        top = [r for r in top if r["score"] >= 0.2 * top[0]["score"]]
    omitted["projects"] = len(rows) - len(top)
    projects = []
    for i, row in enumerate(top):
        project = dict(row["item"])
        if project.get("description"):
            project["description"] = _short(
                project["description"], vacancy, 520 if i == 0 else 340)
        projects.append(project)

    studies = [s for s in profile.get("other_studies") or []
               if isinstance(s, dict)] or profile.get("other_studies") or []
    if studies and isinstance(studies, list) and isinstance(studies[0], dict):
        studies = [r["item"] for r in matcher._ranked(studies, vacancy)][:4]

    wanted_soft = {terms.key(s) for s in vacancy.get("soft") or []}
    soft = sorted(
        profile.get("skills_soft") or [],
        key=lambda s: not (terms.key(s) in wanted_soft
                           or set(terms.soft_in(s)) & set(
                               vacancy.get("soft") or [])))[:6]
    sections, dropped = skill_sections(profile, vacancy, chosen)
    order = (config or {}).get("section_order") or []
    if order and "soft_skills" not in order \
            and (config or {}).get("show_soft_skills", True):
        # Sin seccion propia, las que la oferta nombra van aqui.
        named = {row["term"] for row in vacancy.get("terms") or []}
        personal = [s for s in soft if s in named or set(
            terms.soft_in(s)) & set(vacancy.get("soft") or [])]
        if personal:
            sections.append({"title": "Habilidades personales",
                             "items": personal})
    omitted["skills"] = dropped

    return {
        "target_role": vacancy.get("clean_role")
        or str(offer.get("title") or "").strip()
        or str(profile.get("title") or "").strip(),
        "company": str(offer.get("company") or "").strip(),
        "summary": adapt_summary(profile, vacancy, chosen,
                                 matching.get("years_experience")),
        "skills": chosen[:LIMIT_DEFAULTS["max_skills"]],
        "skills_sections": sections,
        "skills_groups": profile.get("skills_groups") or {},
        "skills_technical": profile.get("skills_technical") or [],
        "skills_soft": soft,
        "other_studies": studies,
        "other_knowledge": profile.get("other_knowledge") or [],
        "experiences": experiences,
        "education": _education(matching.get("education") or [],
                                LIMIT_DEFAULTS["max_education"]),
        "projects": projects,
        "certifications": [r["item"] for r in (
            matching.get("certifications") or [])][
                :LIMIT_DEFAULTS["max_certifications"]],
        "languages": list(profile.get("languages") or []),
        "omitted": omitted,
        "matching": {
            "percentage": matching.get("percentage", 0),
            "matched_skills": list(matching.get("matched_skills") or []),
            "missing_skills": list(matching.get("missing_skills") or []),
        },
    }


def tighten(content: dict, vacancy: dict, step: int) -> dict:
    """Copia con menos detalle cuando no cabe en las paginas pedidas.
    Se quita primero lo mas lejano a la vacante; nunca un empleo."""
    import copy

    out = copy.deepcopy(content)
    first, others, projects, detail, skills = (
        (5, 3, 2, 260, 12) if step == 1 else (4, 2, 1, 200, 6))
    # Los logros ya vienen ordenados: se cortan los ultimos.
    for i, exp in enumerate(out.get("experiences") or []):
        if isinstance(exp, dict) and exp.get("bullets"):
            exp["bullets"] = exp["bullets"][:first if i == 0 else others]
    out["projects"] = (out.get("projects") or [])[:projects]
    for project in out["projects"]:
        if project.get("description"):
            project["description"] = _short(
                project["description"], vacancy, detail)
    left = skills
    kept = []
    for i, section in enumerate(out.get("skills_sections") or []):
        fixed = i == 0 or section["title"] == "Habilidades personales"
        items = section["items"] if fixed else section["items"][:left]
        left -= 0 if fixed else len(items)
        if items:
            kept.append({**section, "items": items})
    out["skills_sections"] = kept
    if isinstance(out.get("other_studies"), list):
        out["other_studies"] = out["other_studies"][:3]
    return out
