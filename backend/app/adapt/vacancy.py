"""Analisis de la vacante (deterministico, sin IA).

Separa la oferta en lo que exige, lo que haria la persona, lo deseable y
lo que ofrece la empresa, porque no pesa igual: "Excel" en requisitos
importa; "descuentos en gimnasio" no. Los portales aplanan el texto en
un solo parrafo, asi que las partes se reconocen por sus titulos.
"""
from __future__ import annotations

import re

from app.adapt import terms

WEIGHT = {"titulo": 3.0, "requisitos": 2.0, "funciones": 1.5,
          "general": 1.0, "deseable": 0.75, "beneficios": 0.0}

_HEADS = (
    ("beneficios", r"(?:que )?(?:te )?ofrecemos|beneficios|condiciones"
     r"(?: de la oferta| laborales| del cargo)?|tipo de contrato|contrato|"
     r"horarios?|salario(?: basico)?|lugar de trabajo|modalidad"
     r"(?: de trabajo)?|compensacion|que te ofrecemos|"
     r"what we offer|we offer|benefits|perks"),
    ("deseable", r"deseables?|valoramos|plus|seria un plus|"
     r"nice to have|preferred(?: qualifications| skills)?|opcional"),
    ("requisitos", r"requisitos?(?: del cargo| minimos)?|requerimientos?|"
     r"perfil(?: requerido| del candidato| buscado| del cargo)?|"
     r"que (?:perfil )?(?:buscamos|necesitas|esperamos)(?: de ti)?|"
     r"formacion(?: academica)?|nivel (?:academico|de educacion)|"
     r"experiencia(?: requerida| minima| laboral)?|"
     r"conocimientos?(?: tecnicos| especificos| requeridos)?|"
     r"competencias(?: tecnicas)?|habilidades(?: tecnicas)?|estudios|"
     r"requirements|(?:required |minimum )?qualifications|"
     r"required skills|skills|must have|what you.{0,4} (?:need|bring)|"
     r"indispensable"),
    ("funciones", r"(?:principales )?(?:responsabilidades|funciones)"
     r"(?: principales| del cargo| y responsabilidades)?|"
     r"que haras(?: en tu dia a dia)?|tu mision|mision del cargo|"
     r"proposito del cargo|objetivo del cargo|"
     r"cuales seran tus principales funciones|actividades"
     r"(?: principales)?|(?:key )?responsibilities|what you.{0,4} do|"
     r"your role|about the role"),
)
# Un titulo termina en ":" o "?" (o empieza linea). "Deseable" tambien
# aparece suelto en mitad de un parrafo y vale solo por esa oracion.
_HEAD_RE = re.compile("|".join(
    rf"(?P<{name}>(?<![a-z0-9])(?:{body})\s*[:?])" for name, body in _HEADS))
_NICE_RE = re.compile(
    r"(?<![a-z0-9])(?:deseables?|preferiblemente|seria un plus|"
    r"se valorara|sera un plus|nice to have|preferred)(?![a-z0-9])")

_SECTORS: list[tuple[str, tuple[str, ...]]] = [
    ("financiero", ("banco", "bancario", "financiera", "finanzas",
                    "credito", "seguros", "bolsa", "fintech")),
    ("retail", ("retail", "ventas", "comercial", "tienda", "ecommerce",
                "consumo masivo")),
    ("tecnologia", ("software", "tecnologia", "startup", "saas",
                    "desarrollo de software")),
    ("salud", ("salud", "hospital", "clinica", "farmaceutica")),
    ("logistica", ("logistica", "transporte", "cadena de suministro",
                   "almacen")),
    ("educacion", ("educacion", "universidad", "colegio", "academia")),
    ("gobierno", ("gobierno", "publico", "estado", "ministerio")),
    ("industria", ("industria", "manufactura", "planta", "fabrica")),
]

_ACRONYMS = {"BI", "IA", "AI", "SQL", "SAP", "AWS", "TI", "IT", "ETL", "QA",
             "UX", "UI", "ERP", "CRM", "SST", "SG-SST", "HSE", "PQRS",
             "RRHH", "RPA", "SEO", "NIIF", "I", "II", "III", "PHP"}

# Coletillas del titulo que no son el cargo.
_NOISE = re.compile(
    r"^(?:urgente|bogota|medellin|cali|barranquilla|bucaramanga|pereira|"
    r"cartagena|manizales|colombia|col|d\.?c\.?|remoto|hibrido|hibrida|"
    r"presencial|home office|teletrabajo|tiempo completo|medio tiempo|"
    r"termino (?:fijo|indefinido)|contrato.*|salario.*|vacante.*|"
    r"inmediat[oa]|contratacion inmediata|sin experiencia|"
    r"con experiencia|zona .*|norte|sur|\W*|[\d\s.,$mkMK]+)$")


def clean_title(title) -> str:
    """El cargo sin ciudad, urgencia ni salario: "Analista de datos -
    Bogotá (URGENTE)" -> "Analista de datos"."""
    text = re.sub(r"\s+", " ", str(title or "")).strip()

    def noise(piece: str) -> bool:
        words = [w for w in re.split(
            r"[,/]| y ", terms.flat(piece).strip()) if w.strip()]
        return all(_NOISE.match(w.strip()) for w in words)

    text = re.sub(r"\(([^)]*)\)",
                  lambda m: "" if noise(m.group(1)) else m.group(0), text)
    pieces = re.split(r"(\s+[-–|/]\s+|\s*\|\s*|,\s+)", text)
    while len(pieces) > 2 and noise(pieces[-1]):
        pieces = pieces[:-2]
    while len(pieces) > 2 and noise(pieces[0]):
        pieces = pieces[2:]
    out = re.sub(r"\s+", " ", "".join(pieces)).strip(" -–|,.")
    out = re.sub(r"[\s-]+\d{4,}$", "", out)  # codigo interno
    if len(out) > 80:
        cut = re.split(r"\s*[(,|/]\s*|\s+[-–]\s+|\s+con\s+", out)[0]
        out = cut if 8 <= len(cut) <= 80 else out[:80].rsplit(" ", 1)[0]
    if out.isupper() and len(out) > 12:
        words = [w if w.strip("().,") in _ACRONYMS else w.lower()
                 for w in out.split(" ")]
        out = " ".join(words)
        out = out[0].upper() + out[1:]
    return out


def split_parts(text) -> list[tuple[str, str]]:
    """[(parte, texto)] en orden de aparicion."""
    text = str(text or "")
    # "¿Qué harás?" cierra con "?": se conserva para reconocerlo.
    lowered = "".join(
        raw if raw in ":?" else char
        for raw, char in zip(text, terms.flat(text)))
    marks = [(m.start(), m.end(), m.lastgroup)
             for m in _HEAD_RE.finditer(lowered)]
    parts, cursor, name = [], 0, "general"
    for start, end, group in marks:
        parts.append((name, text[cursor:start]))
        cursor, name = end, group
    parts.append((name, text[cursor:]))
    out = []
    for name, chunk in parts:
        if name in ("deseable", "beneficios"):
            out.append((name, chunk))
            continue
        cursor = 0
        for hit in _NICE_RE.finditer(terms.flat(chunk)):
            if hit.start() < cursor:
                continue
            stop = re.search(r"[.;\n•]", chunk[hit.end():])
            end = hit.end() + stop.start() if stop else len(chunk)
            out.append((name, chunk[cursor:hit.start()]))
            out.append(("deseable", chunk[hit.start():end]))
            cursor = end
        out.append((name, chunk[cursor:]))
    return [(n, c) for n, c in out if re.search(r"\w", c)]


def is_english(text) -> bool:
    words = re.findall(r"[a-z]+", terms.flat(text))
    if len(words) < 40:
        return False
    en = sum(w in {"the", "and", "of", "to", "with", "you", "our", "for",
                   "we", "will"} for w in words)
    es = sum(w in {"de", "la", "el", "en", "y", "los", "para", "con", "que",
                   "las"} for w in words)
    return en > es


def _items(value) -> list[str]:
    if isinstance(value, list):
        return [str(v) for v in value if str(v or "").strip()]
    return [line for line in str(value or "").split("\n") if line.strip()]


def analyze_vacancy(offer: dict, own_skills=()) -> dict:
    """Terminos de la oferta con peso y con sus palabras exactas.

    `own_skills`: habilidades del perfil, para reconocer en la oferta las
    que el vocabulario no trae.
    """
    offer = offer or {}
    role = str(offer.get("title") or "").strip()
    extra = {}
    for skill in own_skills:
        name = terms.tidy(skill)
        if len(terms.key(name)) > 3 and terms.key(name) not in \
                terms._aliases():
            extra[re.sub(r" +", " ", terms.flat(name)).strip()] = name

    declared: dict[str, str] = {}  # campos estructurados: skills sueltas
    for field in ("skills", "technologies", "tags", "requirements"):
        for item in _items(offer.get(field)):
            for token in item.split(","):
                token = token.strip(" -•\t.")
                if 1 < len(token) < 40 and len(token.split()) <= 4 \
                        and ":" not in token:
                    declared.setdefault(terms.label_of(token), token)

    parts = [("titulo", role)]
    parts += [("requisitos", item) for item in _items(
        offer.get("requirements"))]
    parts += [("funciones", item) for item in _items(
        offer.get("responsibilities"))]
    parts += split_parts(offer.get("description"))

    found: dict[str, dict] = {}
    order = 0
    for part, chunk in parts:
        for label, words, _ in terms.find(chunk, extra):
            row = found.setdefault(label, {
                "term": label, "words": words, "part": part,
                "weight": 0.0, "count": 0, "order": order})
            order += 1
            if WEIGHT[part] > row["weight"]:
                row.update(weight=WEIGHT[part], part=part, words=words)
            row["count"] += WEIGHT[part] > 0
    for label, words in declared.items():
        row = found.setdefault(label, {
            "term": label, "words": words, "part": "requisitos",
            "weight": 0.0, "count": 1, "order": order})
        order += 1
        if row["weight"] < WEIGHT["requisitos"]:
            row.update(weight=WEIGHT["requisitos"], part="requisitos")
    # "transformación" sobra si ya esta "Transformación de datos".
    names_found = {terms.key(label) for label in found}
    for name in set(extra.values()) & set(found):
        if any(terms.key(name) != other
               and terms.key(name) in other.split() for other in names_found):
            del found[name]
    for label, row in found.items():
        if terms.soft_in(label):
            row["weight"] *= 0.5  # todos las piden y casi nadie filtra asi
    ranked = sorted((r for r in found.values() if r["weight"] > 0),
                    key=lambda r: (-r["weight"], r["order"]))
    for row in ranked:
        row["weight"] += 0.2 * min(row["count"] - 1, 3)

    vocabulary: dict[str, float] = {}
    for part, chunk in parts:
        for stem in terms.stems(chunk):
            vocabulary[stem] = max(vocabulary.get(stem, 0), WEIGHT[part])

    def names(*wanted) -> list[str]:
        return [r["term"] for r in ranked if r["part"] in wanted]

    body = " ".join(chunk for _, chunk in parts)
    blob = re.sub(r" +", " ", terms.flat(
        f"{role} {offer.get('description')} {offer.get('company')}"))
    sector = next((name for name, words in _SECTORS
                   if any(re.search(rf"\b{w}", blob) for w in words)), None)
    from app.analysis.fit import detect_seniority
    from app.analysis.fit import parse_experience_required

    high = names("titulo", "requisitos")
    medium, low = names("funciones"), names("general", "deseable")
    return {
        "role": role,
        "clean_role": clean_title(role),
        "terms": ranked,
        "soft": terms.soft_in(body),
        "vocabulary": {k: v for k, v in vocabulary.items() if v > 0},
        "years": parse_experience_required(body),
        "english": is_english(offer.get("description")),
        "requirements": list(declared),
        "keywords_high": high,
        "keywords_medium": medium,
        "keywords_low": low,
        "keywords_all": high + medium + low,
        "title_keywords": names("titulo"),
        "sector": sector,
        "seniority": detect_seniority(f"{role} {offer.get('description')}"),
    }
