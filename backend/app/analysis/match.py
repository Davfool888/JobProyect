"""Coincidencia oferta <-> persona, de 0 a 100 (sin IA, sin red).

Responde "¿que tanto encaja ESTA oferta conmigo?":

  cargo        35  el titulo de la oferta se parece a lo que busco
  habilidades  40  cuanto de lo que PIDE la oferta ya lo tengo
  experiencia  15  años pedidos contra años mios
  ubicacion    10  mi ciudad, o trabajo remoto

Lo que la oferta no declara puntua neutro (ni premia ni castiga) y baja
la confianza. Sin perfil con que comparar no hay porcentaje: None.
"""
from __future__ import annotations

from dataclasses import dataclass
from dataclasses import field
from functools import lru_cache
import re

from app.analysis import skills_canonical as canon
from app.analysis.trades import TRADES

WEIGHTS = {"cargo": 35, "habilidades": 40, "experiencia": 15, "ubicacion": 10}

_SOFT = {
    "Trabajo en equipo", "Comunicación", "Liderazgo",
    "Orientación a resultados", "Atención al detalle",
    "Pensamiento analítico", "Resolución de problemas", "Adaptabilidad",
    "Gestión del tiempo",
}

# Alias demasiado cortos o que son palabras corrientes en español/ingles:
# "go", "node", "express"... darian habilidades que nadie pidio.
_AMBIGUOUS = {
    "r", "c", "go", "py", "pd", "js", "ts", "ml", "dl", "node", "rest",
    "lean", "express", "swift", "rust", "spring", "shell", "torch", "api",
    "equipo", "lider", "agil", "agile", "flask", "scala", "vue", "less",
    "informes", "ssr", "reporte", "indicador", "tablero",
}

# Oficios fuera de tecnologia: sin esto una oferta de nomina o ventas no
# "pediria" nada y no habria con que comparar.
_TRADE = {
    "Nómina": ["nomina", "liquidacion de nomina"],
    "Seguridad social": ["seguridad social", "parafiscales", "pila"],
    "Contabilidad": ["contabilidad", "contable", "causacion"],
    "Facturación": ["facturacion", "facturacion electronica"],
    "Cartera y cobranza": ["cartera", "cobranza", "cobranzas", "recaudo"],
    "Conciliaciones": ["conciliaciones", "conciliacion bancaria",
                       "conciliaciones bancarias"],
    "Tesorería": ["tesoreria"],
    "Presupuestos": ["presupuesto", "presupuestos"],
    "Impuestos": ["impuestos", "tributaria", "declaraciones tributarias"],
    "Ventas": ["ventas", "venta directa", "prospeccion", "cierre de ventas"],
    "Atención al cliente": ["atencion al cliente", "servicio al cliente",
                            "atencion a clientes", "customer service"],
    "Call center": ["call center", "contact center"],
    "CRM": ["crm"],
    "Productos financieros": ["productos financieros", "sector financiero",
                              "creditos", "libranza", "libranzas"],
    "Inventarios": ["inventario", "inventarios"],
    "Logística": ["logistica", "despachos"],
    "Compras": ["compras", "gestion de compras",
                "gestion de proveedores"],
    "Archivo y gestión documental": ["gestion documental", "archivo",
                                     "radicacion"],
    "Digitación": ["digitacion", "digitar"],
    "Recursos humanos": ["recursos humanos", "talento humano",
                         "gestion humana"],
    "Selección de personal": ["seleccion de personal", "reclutamiento"],
    "Seguridad y salud en el trabajo": [
        "sg sst", "sst", "seguridad y salud en el trabajo"],
    "Marketing digital": ["marketing digital", "redes sociales", "seo",
                          "google ads", "meta ads"],
    "Diseño gráfico": ["diseno grafico", "photoshop", "illustrator"],
    "Soporte técnico": ["soporte tecnico", "mesa de ayuda", "help desk",
                        "soporte de primer nivel"],
    "Redes": ["redes lan", "redes de datos", "cableado estructurado",
              "routers", "switches"],
    "Licencia de conducción": ["licencia de conduccion", "licencia c1",
                               "licencia c2", "licencia a2"],
    "Inglés": ["ingles", "english", "bilingue"],
    "Francés": ["frances"], "Portugués": ["portugues"],
    "Tableros y reportes": ["power bi reports"],
}

_ROLE_STOP = {
    "de", "del", "la", "el", "los", "las", "y", "e", "o", "en", "con",
    "para", "por", "a", "al", "un", "una", "the", "of", "and", "for",
    "junior", "jr", "senior", "sr", "semi", "ssr", "trainee", "medio",
    "tiempo", "completo", "remoto", "hibrido", "presencial", "urgente",
    "bogota", "medellin", "cali", "barranquilla", "colombia", "home",
    "office", "experiencia", "sin", "ii", "iii", "i",
}
_ROLE_SAME = {
    "analyst": "analista", "analytics": "dato", "data": "dato",
    "developer": "desarrollador", "programador": "desarrollador",
    "dev": "desarrollador", "engineer": "ingeniero",
    "engineering": "ingeniero", "ingenieria": "ingeniero",
    "scientist": "cientifico", "ciencia": "cientifico",
    "assistant": "asistente", "auxiliar": "asistente",
    "sales": "venta", "vendedor": "venta", "comercial": "venta",
    "payroll": "nomina", "business": "negocio",
    "intelligence": "inteligencia", "informacion": "dato",
    "bi": "dato", "reporteria": "reporte", "reporting": "reporte",
    "backend": "desarrollador", "frontend": "desarrollador",
    "fullstack": "desarrollador", "software": "desarrollador",
    "contador": "contable", "contabilidad": "contable",
}
# Dicen el nivel del puesto, no el oficio: pesan menos al comparar.
_ROLE_GENERIC = {
    "analista", "asistente", "asesor", "coordinador", "profesional",
    "especialista", "tecnico", "tecnologo", "ejecutivo", "gestor",
    "jefe", "director", "gerente", "lider", "practicante", "aprendiz",
    "ingeniero", "operario", "agente", "consultor", "supervisor",
}


def _text(value) -> str:
    if isinstance(value, (list, tuple)):
        value = " . ".join(str(v) for v in value)
    return canon.canonical_key(str(value or ""))


@lru_cache(maxsize=1)
def _lexicon() -> tuple[re.Pattern, dict[str, str]]:
    terms: dict[str, str] = {}
    for alias, label in canon._ALIASES.items():
        if label in _SOFT or alias in _AMBIGUOUS or len(alias) < 2:
            continue
        terms[alias] = label
    # Lo especifico (Photoshop) manda sobre lo general (Diseño gráfico).
    for group in (TRADES, _TRADE):
        for label, aliases in group.items():
            for alias in aliases:
                terms.setdefault(canon.canonical_key(alias), label)
    ordered = sorted(terms, key=len, reverse=True)
    pattern = re.compile(
        r"(?<![a-z0-9])(?:" + "|".join(re.escape(t) for t in ordered)
        + r")(?![a-z0-9+#])")
    return pattern, terms


def skills_in(text) -> list[str]:
    """Habilidades (canonicas, tecnicas o de oficio) que nombra un texto."""
    pattern, terms = _lexicon()
    found: dict[str, None] = {}
    for hit in pattern.findall(_text(text)):
        found.setdefault(terms[hit])
    return list(found)


def _stem(token: str) -> str:
    token = re.sub(r"ora(s?)$", r"or\1", token)
    token = _ROLE_SAME.get(token, token)
    if len(token) > 3:
        token = re.sub(r"(?<=[^aeiou])es$|s$", "", token)
        token = _ROLE_SAME.get(token, token)
        token = re.sub(r"[ao]$", "", token)
    return token


_GENERIC_STEMS = {_stem(t) for t in _ROLE_GENERIC}


def role_tokens(text) -> set[str]:
    words = re.findall(r"[a-z+#]+", _text(text))
    return {_stem(w) for w in words if w not in _ROLE_STOP and len(w) > 1}


def role_similarity(target: set[str], title: set[str]) -> float:
    """0..1: cuanto del cargo buscado aparece en el titulo."""
    if not target or not title:
        return 0.0

    def weight(token: str) -> float:
        return 0.35 if token in _GENERIC_STEMS else 1.0

    total = sum(weight(t) for t in target)
    return sum(weight(t) for t in target & title) / total


@dataclass
class Person:
    """Lo que se compara de una persona. `key` cambia si algo cambia."""

    targets: list[str] = field(default_factory=list)
    past_roles: list[str] = field(default_factory=list)
    skills: list[str] = field(default_factory=list)
    years: float | None = None
    cities: list[str] = field(default_factory=list)
    accepts_remote: bool = True

    def __post_init__(self):
        self._targets = [(t, role_tokens(t)) for t in self.targets if t]
        self._past = [(t, role_tokens(t)) for t in self.past_roles if t]
        labels: dict[str, str] = {}
        # Lo que se hizo en un trabajo tambien es una habilidad: quien fue
        # ejecutivo de nomina sabe de nomina.
        for raw in [*self.skills, *self.past_roles]:
            for label in [canon.canonicalize_one(str(raw)) or str(raw),
                          *skills_in(raw)]:
                if raw in self.past_roles and label not in skills_in(raw):
                    continue
                labels.setdefault(canon.canonical_key(label), label)
        self._labels = labels
        self._have = set(labels) | canon.expand_implied(list(labels.values()))
        self._cities = [c for c in (_city(c) for c in self.cities) if c]

    @property
    def is_empty(self) -> bool:
        return not (self._targets or self._labels)

    @property
    def key(self) -> tuple:
        return (tuple(self.targets), tuple(self.past_roles),
                tuple(self.skills), self.years, tuple(self.cities))


def _city(text) -> str:
    value = _text(text).replace("d.c.", "").replace("d.c", "")
    return re.split(r"[,.\-/(]", value)[0].strip()


def _get(job, key):
    return (job.get(key) if isinstance(job, dict)
            else getattr(job, key, None)) or ""


def _role(person: Person, title: str) -> tuple[float | None, str | None]:
    if not person._targets and not person._past:
        return None, None
    tokens = role_tokens(title)
    best, name = 0.0, None
    for label, target in person._targets:
        value = role_similarity(target, tokens)
        if value > best:
            best, name = value, label
    # Haber trabajado en algo parecido cuenta, pero menos que buscarlo.
    for label, target in person._past:
        value = 0.6 * role_similarity(target, tokens)
        if value > best:
            best, name = value, label
    return best, name


def _remote(job) -> bool:
    return bool(re.search(
        r"\bremot[oa]\b|teletrabajo|home office|trabajo en casa",
        _text(f"{_get(job, 'modality')} {_get(job, 'location')} "
              f"{_get(job, 'title')}")))


def score(job, person: Person) -> dict:
    """Coincidencia explicada. `match_score` es None sin perfil."""
    from app.analysis.fit import parse_experience_required

    title = str(_get(job, "title"))
    body = " . ".join(_text(_get(job, k)) for k in (
        "description", "requirements", "responsibilities"))
    has_body = len(body.strip(" .")) >= 80
    empty = {"match_score": None, "matched_skills": [], "missing_skills": [],
             "match_confidence": None, "match_reasons": [],
             "match_parts": {}}
    if person.is_empty:
        return empty

    parts: dict[str, float] = {}
    unknown: set[str] = set()  # factores sin dato en la oferta o el perfil
    reasons: list[str] = []
    known = 0

    role, role_name = _role(person, title)
    if role is None:
        parts["cargo"] = 0.5
        unknown.add("cargo")
    else:
        parts["cargo"] = role
        known += WEIGHTS["cargo"]
        if role >= 0.75:
            reasons.append(f"El cargo coincide con «{role_name}».")
        elif role < 0.3:
            reasons.append("El cargo es distinto de los que buscas.")

    asked = skills_in(f"{title} . {body}")
    # Habilidades del perfil que el lexico no conoce, buscadas tal cual.
    full = f" {_text(title)} {body} "
    for key, label in person._labels.items():
        if (label not in asked and len(key) > 3 and label not in _SOFT
                and re.search(rf"(?<![a-z0-9]){re.escape(key)}(?![a-z0-9])",
                              full)):
            asked.append(label)
    matched = [s for s in asked if canon.canonical_key(s) in person._have]
    missing = [s for s in asked if s not in matched]
    if asked and person._labels:
        # Con 1 o 2 datos sueltos no se concluye: se completa con neutro.
        pad = max(0, 4 - len(asked))
        parts["habilidades"] = (
            len(matched) + 0.4 * pad) / (len(asked) + pad)
        known += WEIGHTS["habilidades"] * min(1, len(asked) / 4)
        reasons.append(
            f"Tienes {len(matched)} de {len(asked)} habilidades que nombra.")
    else:
        parts["habilidades"] = 0.4
        unknown.add("habilidades")

    required = parse_experience_required(
        f"{title} {_get(job, 'description')} "
        f"{_text(_get(job, 'requirements'))}")
    if required is None or required > 20:
        parts["experiencia"] = 0.6
        unknown.add("experiencia")
    elif required == 0:
        parts["experiencia"] = 1.0
        known += WEIGHTS["experiencia"]
        reasons.append("No pide experiencia.")
    elif person.years is None:
        parts["experiencia"] = 0.5
        unknown.add("experiencia")
    else:
        parts["experiencia"] = min(1.0, person.years / required)
        known += WEIGHTS["experiencia"]
        if person.years < required:
            reasons.append(
                f"Pide {required:g} años y tienes {person.years:g}.")
        else:
            reasons.append(
                "Cumples el año de experiencia que pide." if required == 1
                else f"Cumples los {required:g} años que pide.")

    place = _city(_get(job, "location"))
    if _remote(job) and person.accepts_remote:
        parts["ubicacion"] = 1.0
        known += WEIGHTS["ubicacion"]
        reasons.append("Es trabajo remoto.")
    elif place and person._cities and place not in ("colombia", "remoto"):
        near = any(c in _text(_get(job, "location")) for c in person._cities)
        parts["ubicacion"] = 1.0 if near else 0.0
        known += WEIGHTS["ubicacion"]
        reasons.append("Está en tu ciudad." if near
                       else f"Es en {_get(job, 'location')}.")
    else:
        parts["ubicacion"] = 0.6
        unknown.add("ubicacion")

    total = sum(WEIGHTS[k] * v for k, v in parts.items())
    if not has_body:
        # Solo se conoce el titulo: nunca puede parecer una certeza.
        total = min(total, 70)
        confidence = "baja"
        reasons.append("La oferta aún no tiene descripción: es un estimado.")
    else:
        confidence = "alta" if known >= 75 else "media"
    # Con un cargo ajeno, saber Excel no convierte la oferta en la tuya.
    if role is not None and person._targets and role < 0.2:
        total = min(total, 55)
    return {
        "match_score": round(total),
        "matched_skills": matched[:20],
        "missing_skills": missing[:12],
        "match_confidence": confidence,
        "match_reasons": reasons,
        # Sin dato se dice sin dato (en el total cuenta como neutro).
        "match_parts": {k: None if k in unknown else round(100 * v)
                        for k, v in parts.items()},
    }
