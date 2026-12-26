"""Terminos de la oferta y del perfil, con las palabras exactas.

Un filtro ATS compara texto: si la vacante dice "tableros de control" y
la hoja de vida dice "dashboards", muchos no lo cuentan. Aqui se sabe
que termino es cada cosa, con que palabras lo escribio la oferta y que
puede escribirse de otra forma SIN cambiar lo que la persona sabe.
"""
from __future__ import annotations

from functools import lru_cache
import re
import unicodedata

from app.analysis import skills_canonical as canon

# Formas de decir LO MISMO. Solo aqui se permite usar la palabra de la
# oferta en lugar de la del perfil. Nada "parecido": tablas dinamicas no
# es Excel avanzado, ni Google Ads es marketing digital.
SAME: tuple[tuple[str, ...], ...] = (
    ("dashboards", "dashboard", "tableros de control", "tablero de control",
     "tableros"),
    ("KPIs", "KPI", "indicadores", "indicadores de gestión",
     "seguimiento de indicadores"),
    ("análisis de datos", "analítica de datos", "data analysis",
     "data analytics", "análisis de información"),
    ("visualización de datos", "data visualization",
     "visualización de información"),
    ("limpieza de datos", "depuración de datos", "data cleaning",
     "data cleansing"),
    ("transformación de datos", "procesamiento de datos", "data processing"),
    ("modelado de datos", "data modeling"),
    ("bases de datos", "base de datos", "databases"),
    ("reportes", "informes", "generación de reportes"),
    ("business intelligence", "inteligencia de negocios"),
    ("machine learning", "aprendizaje automático"),
    ("computer vision", "visión por computador", "visión por computadora",
     "visión artificial"),
    ("procesamiento de lenguaje natural", "NLP"),
    ("APIs REST", "API REST", "REST API", "REST APIs", "REST"),
    ("automatización de procesos", "automatización"),
    ("microservicios", "microservices"),
    ("metodologías ágiles", "agile"),
    ("gestión de proyectos", "project management"),
    ("mejora continua", "continuous improvement"),
    ("atención al cliente", "servicio al cliente", "customer service"),
    ("recursos humanos", "talento humano", "gestión humana"),
    ("selección de personal", "reclutamiento", "reclutamiento y selección"),
    ("nómina", "liquidación de nómina", "payroll"),
    ("cartera", "cobranza", "recaudo"),
    ("facturación", "facturación electrónica"),
    ("cadena de suministro", "supply chain", "cadena de abastecimiento"),
    ("NIIF", "IFRS"),
    ("Excel", "Microsoft Excel", "MS Excel"),
    ("trabajo en equipo", "teamwork"),
    ("comunicación", "comunicación efectiva", "comunicación asertiva"),
    ("resolución de problemas", "solución de problemas", "problem solving"),
    ("orientación a resultados", "orientación al logro"),
    ("atención al detalle", "attention to detail"),
    ("gestión del tiempo", "manejo del tiempo"),
    ("liderazgo", "leadership"),
)
# "nómina" no prueba que la liquide, ni "facturación" que sea electronica:
# estas formas mas especificas solo valen si la persona las escribio.
_NARROWER = {"liquidacion de nomina", "facturacion electronica",
             "reclutamiento y seleccion", "seguimiento de indicadores",
             "comunicacion asertiva"}

# Saber lo primero ES saber lo segundo (sin zonas grises).
IMPLIES: dict[str, tuple[str, ...]] = {
    "PostgreSQL": ("SQL", "Bases de datos"),
    "MySQL": ("SQL", "Bases de datos"),
    "SQL Server": ("SQL", "Bases de datos"),
    "SQLite": ("SQL", "Bases de datos"),
    "MariaDB": ("SQL", "Bases de datos"),
    "BigQuery": ("SQL", "Bases de datos"),
    "MongoDB": ("Bases de datos",),
    "Pandas": ("Python",), "NumPy": ("Python",), "FastAPI": ("Python",),
    "Django": ("Python",), "Flask": ("Python",),
    "Scikit-learn": ("Python",),
    "React": ("JavaScript",), "Next.js": ("React", "JavaScript"),
    "Node.js": ("JavaScript",),
    "Excel avanzado": ("Excel",),
}

SOFT_WORDS: dict[str, tuple[str, ...]] = {
    "Trabajo en equipo": ("trabajo en equipo", "trabajar en equipo",
                          "teamwork"),
    "Comunicación": ("comunicacion asertiva", "comunicacion efectiva",
                     "habilidades comunicativas", "communication skills"),
    "Liderazgo": ("liderazgo", "leadership"),
    "Orientación a resultados": ("orientacion a resultados",
                                 "orientacion al logro",
                                 "orientado a resultados"),
    "Atención al detalle": ("atencion al detalle", "attention to detail"),
    "Pensamiento analítico": ("pensamiento analitico",
                              "capacidad de analisis", "capacidad analitica",
                              "analytical thinking"),
    "Resolución de problemas": ("resolucion de problemas",
                                "solucion de problemas", "problem solving"),
    "Adaptabilidad": ("adaptabilidad", "adaptacion al cambio"),
    "Gestión del tiempo": ("gestion del tiempo", "manejo del tiempo"),
    "Organización": ("organizado", "organizada", "capacidad de organizacion"),
    "Proactividad": ("proactividad", "proactivo", "proactiva"),
    "Negociación": ("negociacion",),
}

# Etiquetas del perfil mal escritas por importadores de PDF.
_FIX_LABEL = {"c #": "C#", "net": ".NET", "c + +": "C++"}


def key(text) -> str:
    return canon.canonical_key(str(text or ""))


def tidy(label) -> str:
    text = re.sub(r"\s+", " ", str(label or "")).strip(" .;,")
    return _FIX_LABEL.get(text.lower(), text)


def flat(text) -> str:
    """Minusculas sin tildes y del MISMO largo que la entrada, para poder
    volver a las palabras originales por posicion."""
    out = []
    for char in str(text or ""):
        base = unicodedata.normalize("NFKD", char)[0].lower()
        out.append(base if len(base) == 1 and re.match(r"[a-z0-9+#.]", base)
                   else " ")
    return "".join(out)


@lru_cache(maxsize=1)
def _same() -> dict[str, tuple[str, ...]]:
    return {key(form): group for group in SAME for form in group}


@lru_cache(maxsize=1)
def _aliases() -> dict[str, str]:
    """alias normalizado -> etiqueta (canon tecnico + oficios)."""
    from app.analysis.match import _lexicon

    out = dict(_lexicon()[1])
    # El canon une .NET con C#; en una hoja de vida son dos cosas.
    out.update({form: ".NET" for form in (
        ".net", "dotnet", "asp.net", "asp net", ".net core")})
    for group in SAME:
        known = next((out[key(f)] for f in group if key(f) in out), None)
        for form in group:
            # "rest" suelto es una palabra corriente en ingles.
            if known and key(form) not in _NARROWER | {"rest"}:
                out.setdefault(key(form), known)
    return out


def label_of(text) -> str:
    """Etiqueta canonica de una habilidad escrita por la persona."""
    text = tidy(text)
    return _aliases().get(key(text)) or canon.canonicalize_one(text) or text


def _compile(words) -> re.Pattern:
    parts = [re.escape(w).replace(r"\ ", " +")
             for w in sorted(words, key=len, reverse=True) if w]
    return re.compile(r"(?<![a-z0-9])(?:" + "|".join(parts)
                      + r")(?![a-z0-9+#])")


@lru_cache(maxsize=1)
def _pattern() -> re.Pattern:
    return _compile(_aliases())


def find(text, extra: dict[str, str] | None = None
         ) -> list[tuple[str, str, int]]:
    """[(etiqueta, palabras tal como aparecen, posicion)]."""
    text = str(text or "")
    lowered = flat(text)
    hits = []
    for match in _pattern().finditer(lowered):
        label = _aliases()[re.sub(r" +", " ", match.group())]
        hits.append((label, text[match.start():match.end()], match.start()))
    if extra:
        taken = {h[0] for h in hits}
        for match in _compile(extra).finditer(lowered):
            label = extra[re.sub(r" +", " ", match.group())]
            if label not in taken:
                hits.append((label, text[match.start():match.end()],
                             match.start()))
    return hits


def labels_in(text) -> set[str]:
    return {label for label, _, _ in find(text)}


def closure(labels) -> set[str]:
    out = set(labels)
    for label in list(out):
        out.update(IMPLIES.get(label, ()))
    return out


def soft_in(text) -> list[str]:
    lowered = re.sub(r" +", " ", flat(text))
    return [label for label, forms in SOFT_WORDS.items()
            if any(re.search(rf"\b{re.escape(f)}\b", lowered)
                   for f in forms)]


def wording(own: str, asked: str) -> str:
    """Como escribir una habilidad propia para esta oferta.

    Si la oferta dice lo mismo con otras palabras quedan las dos formas:
    "Dashboards (tableros de control)". Si no es un sinonimo declarado,
    la habilidad queda como la escribio la persona.
    """
    own = tidy(own)
    asked = re.sub(r"\s+", " ", str(asked or "")).strip()
    group = _same().get(key(own))
    if not asked or group is None or key(asked) == key(own):
        return own
    form = next((f for f in group if key(f) == key(asked)), None)
    if form is None or key(form) in _NARROWER or key(own) in key(asked) \
            or key(asked) in key(own):
        return own
    return f"{own} ({form})"


def allowed_forms(skills) -> set[str]:
    """Todo lo que puede declararse a partir de estas habilidades reales
    (lo usan la validacion y la auditoria contra inventos)."""
    from app.analysis.signals import norm

    out: set[str] = set()
    for skill in skills:
        own = tidy(skill)
        forms = [own]
        for form in _same().get(key(own), ()):
            if key(form) not in _NARROWER:
                forms.append(f"{own} ({form})")
        forms.extend(IMPLIES.get(label_of(own), ()))
        out.update(norm(f) for f in forms)
    return out


# ------------------------------------------------- parecido entre textos

_STOP = set("""
a al algo ante antes asi aun aunque cada como con contra cual cuales cuando
de del desde donde dos el ella ellas ellos en entre era es esa ese eso esta
estan estar este esto estos fue ha han hasta hay la las le les lo los mas me
mi mientras muy nada ni no nos nuestra nuestro nuestros o otra otro otros para
pero por porque que quien se sea ser si sin sobre son su sus tal tambien te
tener tiene todo todos tu tus un una uno unos y ya the and of to in for with
our you your we are is on as or an be will at by from this that
empresa cargo buscamos busca requiere experiencia anos ano persona personas
trabajo trabajar trabajamos equipo oferta vacante perfil importante bogota
colombia contrato horario salario lunes viernes sabado beneficios ofrecemos
conocimiento conocimientos manejo requisitos funciones responsabilidades
profesional profesionales carreras afines area areas nivel excelente actividades
realizar realice garantizar gestion gestionar apoyar apoyo parte diferentes
procesos proceso traves compania oportunidad cumplimiento acuerdo capacidad
experience work team role job years skills including ability
""".split())


def stems(text) -> set[str]:
    """Raices: consolidé, consolidar y consolidación son la misma."""
    out = set()
    for word in re.findall(r"[a-z+#]{3,}", flat(text)):
        if word not in _STOP:
            out.add(re.sub(r"[cz]", "s", word)[:6])
    return out
