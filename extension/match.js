// Qué respuesta va en cada campo. Sin nada del navegador más que el DOM.
// Si no hay certeza, el campo queda vacío para la persona.

const plain = (text) =>
  String(text ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9+#]+/g, " ")
    .trim();

const TOPICS = [
  ["salario", /(aspiracion|expectativa|pretension)\w* (salarial|economica)/],
  ["disponibilidad", /disponibilidad|cuando (puedes|podrias|puede)/],
  ["ingles", /\bingles\b|\benglish\b/],
  [
    "ciudad",
    /en que (ciudad|municipio)|ciudad de residencia|donde (vives|resides)/,
  ],
  ["traslado", /(viajar|trasladar)/],
];
const COMMON = new Set(
  (
    "a al con cual cuales cuanta cuantas cuanto cuantos de del el en es eres " +
    "esta este la las lo los o para por que se su sus te tiene tienes tu un " +
    "una usted y ya cuentas posees"
  ).split(" "),
);

const topicOf = (text) => TOPICS.find(([, re]) => re.test(text))?.[0] ?? null;
const words = (text) =>
  new Set(text.split(" ").filter((w) => w && !COMMON.has(w)));

/** La respuesta preparada para una pregunta del portal, o "". */
function answerFor(label, questions) {
  const text = plain(label);
  if (!text) return "";
  const ready = questions.filter((q) => q.answer?.trim());
  const same = ready.find((q) => plain(q.text) === text);
  if (same) return same.answer.trim();
  // La misma pregunta dicha de otra forma. Una sola palabra distinta
  // (Java o Python) ya puede cambiar la respuesta.
  const mine = words(text);
  const alike = ready.find((q) => {
    const theirs = words(plain(q.text));
    return (
      mine.size > 1 &&
      theirs.size === mine.size &&
      [...mine].every((w) => theirs.has(w))
    );
  });
  if (alike) return alike.answer.trim();
  const topic = topicOf(text);
  if (!topic || /experiencia/.test(text)) return "";
  return ready.find((q) => q.id === topic)?.answer.trim() ?? "";
}

/** La opción que dice lo mismo que la respuesta, o null. */
function optionFor(answer, labels) {
  const text = plain(answer);
  const list = labels.map(plain).map((l) => (l === "yes" ? "si" : l));
  const exact = list.indexOf(text);
  if (exact >= 0) return exact;
  const yesNo = text.match(/^(si|no)\b/)?.[1];
  const at = yesNo ? list.indexOf(yesNo) : -1;
  return at >= 0 ? at : null;
}

/**
 * Un campo numérico solo recibe cifras, y solo si la respuesta empieza por
 * una: "8 meses" no son 8 años, ni "Python 3" son 3.
 */
function asNumber(answer, label = "") {
  const [, digits, rest] =
    answer.trim().match(/^(?:\$|cop|usd)?\s*(\d[\d.,]*)\s*(.*)$/is) ?? [];
  if (!digits || /^(mes|a |o |y |-|–|mil)/i.test(rest)) return "";
  const found = digits.replace(/[.,]+$/, "");
  if (/^\d{1,3}([.,]\d{3})+$/.test(found)) return found.replace(/[.,]/g, "");
  const value = found.replace(",", ".");
  // Los años se piden enteros; se redondea hacia abajo.
  return /\b(anos|years)\b/.test(plain(label))
    ? String(Math.floor(Number(value)))
    : value;
}

if (typeof module !== "undefined")
  module.exports = { answerFor, optionFor, asNumber };
