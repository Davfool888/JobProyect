// Revisa el perfil y dice qué falta, qué conviene precisar y cuánto
// suma cada cosa. No guarda nada: se calcula con lo que hay en pantalla.
import type { Profile, ProfileEntry, RichProfile } from "../types/profile";
import { normText } from "./profileOptions";

export type GapKind = "missing" | "precise" | "extra";

export interface Gap {
  id: string;
  kind: GapKind;
  /** Paso del perfil donde se llena. */
  step: number;
  /** Campo al que lleva (data-at) y, si aplica, su tarjeta. */
  at: string;
  entry?: string;
  title: string;
  why: string;
  /** Un dato que parece mal escrito: va de primero. */
  wrong?: boolean;
  /** Puntos de porcentaje que suma al completarlo. */
  gain: number;
}

export interface Hint {
  label: string;
  ok: boolean;
}

export type ReviewedRich = Pick<
  RichProfile,
  | "technical_skills"
  | "years_experience"
  | "professional_summary"
  | "experience"
  | "education"
  | "languages"
>;

/** Cargos que solos no dicen de qué es el trabajo. */
const VAGUE_ROLES = new Set([
  "analista",
  "asesor",
  "asistente",
  "auxiliar",
  "coordinador",
  "coordinadora",
  "director",
  "directora",
  "especialista",
  "gerente",
  "ingeniero",
  "ingeniera",
  "jefe",
  "lider",
  "operario",
  "operaria",
  "practicante",
  "profesional",
  "supervisor",
  "supervisora",
  "tecnico",
  "tecnica",
  "tecnologo",
  "tecnologa",
  "cualquiera",
  "cualquier cargo",
  "lo que sea",
  "varios",
]);

const list = (items: string[]) =>
  new Intl.ListFormat("es", { type: "conjunction" }).format(items);

const words = (text: string) =>
  ` ${normText(text)
    .replace(/[^a-z0-9+#]+/g, " ")
    .trim()} `;

const mentions = (text: string, skills: string[]) => {
  const inside = words(text);
  return skills.filter((s) => words(s).trim() && inside.includes(words(s)))
    .length;
};

/** La descripción puede estar repartida en los enfoques del trabajo. */
const entryText = (e: ProfileEntry) =>
  [e.description, ...(e.perspectives ?? []).map((p) => p.description)]
    .filter(Boolean)
    .join(" ")
    .trim();

/** Una cifra que no sea un año suelto. */
const hasFigure = (text: string) =>
  /\d/.test(text.replace(/\b(19|20)\d{2}\b/g, ""));

export function jobHints(entry: ProfileEntry, skills: string[]): Hint[] {
  const text = entryText(entry);
  return [
    { label: "tus tareas principales", ok: text.length >= 60 },
    { label: "una cifra", ok: hasFigure(text) },
    {
      label: "una habilidad de tu lista",
      ok: !!entry.technical_skills?.length || mentions(text, skills) > 0,
    },
  ];
}

export function summaryHints(
  text: string,
  skills: string[],
  years: number | null,
): Hint[] {
  return [
    { label: "dos o tres frases", ok: text.trim().length >= 120 },
    ...(years
      ? [
          {
            label: "tus años de experiencia",
            ok: /\d|\b(un|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez) (años?|meses)/i.test(
              text,
            ),
          },
        ]
      : []),
    { label: "dos habilidades de tu lista", ok: mentions(text, skills) >= 2 },
  ];
}

const pending = (hints: Hint[]) =>
  hints.filter((h) => !h.ok).map((h) => h.label);

const monthIndex = (iso: string | null | undefined) => {
  const m = /^(\d{4})-(\d{2})/.exec(iso ?? "");
  return m ? Number(m[1]) * 12 + Number(m[2]) - 1 : null;
};

const thisMonth = () => {
  const now = new Date();
  return now.getFullYear() * 12 + now.getMonth();
};

/** Años que suman los trabajos con fechas, sin contar dos veces. */
function workedYears(jobs: ProfileEntry[]): number {
  const months = new Set<number>();
  for (const job of jobs) {
    const start = monthIndex(job.start_date);
    const end = job.is_current ? thisMonth() : monthIndex(job.end_date);
    if (start === null || end === null) continue;
    for (let m = start; m <= Math.min(end, thisMonth()); m++) months.add(m);
  }
  return months.size / 12;
}

const datesClash = (e: ProfileEntry) => {
  const start = monthIndex(e.start_date);
  const end = e.is_current ? null : monthIndex(e.end_date);
  return (
    start !== null && (start > thisMonth() || (end !== null && end < start))
  );
};

const validEmail = (text: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text);

/** Celular colombiano de 10 dígitos, o un número de otro país con +. */
function validPhone(text: string): boolean {
  const digits = text.replace(/\D/g, "");
  if (text.trim().startsWith("+") && !digits.startsWith("57"))
    return digits.length >= 8;
  return /^(57)?[36]\d{9}$/.test(digits);
}

export function reviewProfile(flat: Profile, rich: ReviewedRich) {
  const found: Array<Omit<Gap, "gain"> & { lost: number }> = [];
  let total = 0;
  let lost = 0;

  /** Un dato con su peso; `have` es la parte que ya está (0 a 1). */
  const check = (
    weight: number,
    have: number | boolean,
    gap: Omit<Gap, "gain">,
  ) => {
    const short = weight * (1 - Number(have));
    total += weight;
    lost += short;
    if (Number(have) < 1) found.push({ ...gap, lost: short });
  };
  const extra = (skip: unknown, gap: Omit<Gap, "gain" | "kind">) => {
    if (!skip) found.push({ ...gap, kind: "extra", lost: 0 });
  };

  const skills = rich.technical_skills ?? [];
  const jobs = rich.experience ?? [];
  const studies = rich.education ?? [];
  const years = rich.years_experience;

  // --- Qué buscas
  const roles = flat.target_roles ?? [];
  const vague = roles.find((r) => VAGUE_ROLES.has(normText(r)));
  if (vague)
    check(10, 0.5, {
      id: "roles",
      kind: "precise",
      step: 0,
      at: "roles",
      title: `Precisa el cargo «${vague}»`,
      why: "Di de qué área es para encontrar ofertas más parecidas a lo que buscas.",
    });
  else
    check(10, roles.length > 0, {
      id: "roles",
      kind: "missing",
      step: 0,
      at: "roles",
      title: "El cargo que buscas",
      why: "Es la base de tu coincidencia con cada oferta.",
    });
  check(12, Math.min(1, skills.length / 5), {
    id: "skills",
    kind: skills.length < 3 ? "missing" : "precise",
    step: 0,
    at: "skills",
    title: skills.length
      ? `${5 - skills.length === 1 ? "Una habilidad" : `${5 - skills.length} habilidades`} más`
      : "Tus habilidades",
    why: "Las ofertas se comparan con esta lista. Pon al menos cinco.",
  });
  const worked = workedYears(jobs);
  const workedText = worked.toLocaleString("es-CO", {
    maximumFractionDigits: 1,
  });
  if (years !== null && years > 0 && worked - years > 1)
    check(6, 0.5, {
      id: "years",
      kind: "precise",
      step: 0,
      at: "years",
      title: "Revisa tus años de experiencia",
      why: `Pusiste ${years.toLocaleString("es-CO")}, pero las fechas de tus trabajos suman ${workedText}.`,
    });
  else
    check(6, years !== null, {
      id: "years",
      kind: "missing",
      step: 0,
      at: "years",
      title: "Tus años de experiencia",
      why:
        worked >= 1
          ? `Las fechas de tus trabajos suman ${workedText}.`
          : "Casi todas las ofertas piden un mínimo.",
    });
  extra(String(flat.min_salary ?? "").trim(), {
    id: "salary",
    step: 0,
    at: "salary",
    title: "Tu aspiración salarial",
    why: "Así se responde sola esa pregunta al postularte.",
  });

  // --- Sobre ti
  const basics = [
    ["full_name", "Tu nombre completo", "Encabeza tu hoja de vida.", 6],
    ["title", "Tu título profesional", "Va justo debajo de tu nombre.", 6],
    ["email", "Tu correo", "Para que te puedan responder.", 6],
    ["phone", "Tu celular", "Por ahí suelen llamar a entrevista.", 6],
    ["location", "Tu ciudad", "Muestra primero lo que te queda cerca.", 4],
  ] as const;
  for (const [key, title, why, weight] of basics) {
    const value = (flat[key] ?? "").trim();
    const wrong =
      !!value &&
      ((key === "email" && !validEmail(value)) ||
        (key === "phone" && !validPhone(value)));
    check(weight, value ? (wrong ? 0.5 : 1) : 0, {
      id: key,
      kind: wrong ? "precise" : "missing",
      wrong,
      step: 1,
      at: key,
      title: wrong
        ? key === "email"
          ? "Revisa tu correo"
          : "Revisa tu celular"
        : title,
      why: wrong
        ? key === "email"
          ? "Parece incompleto."
          : "Debería tener 10 dígitos."
        : why,
    });
  }

  // --- Experiencia
  const JOB = 39;
  if (!jobs.length && years === 0)
    extra(false, {
      id: "practice",
      step: 2,
      at: "job-new",
      title: "Prácticas o voluntariados",
      why: "Si no has tenido empleo, también cuentan.",
    });
  else if (!jobs.length)
    check(JOB, false, {
      id: "jobs",
      kind: "missing",
      step: 2,
      at: "job-new",
      title: "Tu último trabajo",
      why: "Es lo que más mejora tu hoja de vida.",
    });
  jobs.forEach((job, i) => {
    const name = job.title?.trim() || `Trabajo ${i + 1}`;
    const share = JOB / jobs.length;
    const text = entryText(job);
    const parts: Array<[ok: unknown, at: string, label: string, w: number]> = [
      [job.title?.trim(), "title", "el cargo", 4],
      [job.company?.trim(), "company", "la empresa", 10],
      [job.start_date, "start", "cuándo empezaste", 6],
      [job.is_current || job.end_date, "end", "cuándo terminaste", 4],
      [text, "description", "qué hacías", 5],
    ];
    const absent = parts.filter(([ok]) => !ok);
    const short = absent.reduce((sum, [, , , w]) => sum + w, 0);
    check((share * 29) / JOB, 1 - short / 29, {
      id: `job-${job.id}`,
      kind: "missing",
      step: 2,
      at: absent[0]?.[1] ?? "title",
      entry: job.id,
      title: `Completa «${name}»`,
      why: `Falta ${list(absent.map(([, , label]) => label))}.`,
    });
    const hints = jobHints(job, skills);
    const toAdd = pending(hints);
    const clash = datesClash(job);
    if (clash)
      check(0, false, {
        id: `job-dates-${job.id}`,
        kind: "precise",
        step: 2,
        at: "start",
        entry: job.id,
        title: `Revisa las fechas de «${name}»`,
        wrong: true,
        why: "No concuerdan: mira el inicio y el final.",
      });
    // Sin descripción ya se pide arriba; aquí solo se afina.
    if (text)
      check((share * 10) / JOB, 1 - toAdd.length / hints.length, {
        id: `job-text-${job.id}`,
        kind: "precise",
        step: 2,
        at: "description",
        entry: job.id,
        title: `Detalla «${name}»`,
        why: `Suma ${list(toAdd)}.`,
      });
    else {
      total += (share * 10) / JOB;
      lost += (share * 10) / JOB;
      const same = found.find((g) => g.id === `job-${job.id}`);
      if (same) same.lost += (share * 10) / JOB;
    }
  });

  // --- Estudios
  if (!studies.length)
    check(12, false, {
      id: "studies",
      kind: "missing",
      step: 3,
      at: "study-new",
      title: "Tu último estudio",
      why: "Muchas ofertas lo exigen, aunque sea el bachillerato.",
    });
  studies.forEach((study, i) => {
    const name = study.degree?.trim() || `Estudio ${i + 1}`;
    const parts: Array<[ok: unknown, at: string, label: string, w: number]> = [
      [study.degree?.trim(), "degree", "el título", 4],
      [study.institution?.trim(), "institution", "la institución", 5],
      [
        study.end_date || (study.status && study.status !== "finished"),
        study.status ? "end" : "status",
        study.status ? "cuándo terminaste" : "si ya lo terminaste",
        3,
      ],
    ];
    const absent = parts.filter(([ok]) => !ok);
    const short = absent.reduce((sum, [, , , w]) => sum + w, 0);
    check(12 / studies.length, 1 - short / 12, {
      id: `study-${study.id}`,
      kind: "missing",
      step: 3,
      at: absent[0]?.[1] ?? "degree",
      entry: study.id,
      title: `Completa «${name}»`,
      why: `Falta ${list(absent.map(([, , label]) => label))}.`,
    });
    if (datesClash({ ...study, is_current: false }))
      check(0, false, {
        id: `study-dates-${study.id}`,
        kind: "precise",
        step: 3,
        at: "start",
        entry: study.id,
        title: `Revisa las fechas de «${name}»`,
        wrong: true,
        why: "No concuerdan: mira el inicio y el final.",
      });
  });

  // --- Toque final
  const summary = rich.professional_summary ?? "";
  const tips = summaryHints(summary, skills, years);
  const missingTips = pending(tips);
  check(
    12,
    summary.trim() ? 0.6 + 0.4 * (1 - missingTips.length / tips.length) : 0,
    {
      id: "summary",
      kind: summary.trim() ? "precise" : "missing",
      step: 4,
      at: "summary",
      title: summary.trim() ? "Afina tu resumen" : "Tu resumen profesional",
      why: summary.trim()
        ? `Suma ${list(missingTips)}.`
        : "Es lo primero que leen de ti.",
    },
  );
  const languages = rich.languages ?? [];
  for (const lang of languages)
    if (!lang.level)
      check(3 / languages.length, false, {
        id: `lang-${lang.id}`,
        kind: "precise",
        step: 4,
        at: "level",
        entry: lang.id,
        title: `Tu nivel de ${(lang.language_label || lang.language || "idioma").toLowerCase()}`,
        why: "Sin nivel, el idioma dice poco.",
      });
  extra(languages.length, {
    id: "languages",
    step: 4,
    at: "languages",
    title: "Otro idioma",
    why: "Aunque sea básico, dilo con tu nivel real.",
  });
  extra(flat.linkedin?.trim(), {
    id: "linkedin",
    step: 4,
    at: "linkedin",
    title: "Tu LinkedIn",
    why: "Va con tus datos de contacto.",
  });

  const gaps: Gap[] = found
    .sort((a, b) => Number(!!b.wrong) - Number(!!a.wrong) || b.lost - a.lost)
    .map(({ lost: points, ...gap }) => ({
      ...gap,
      gain: points ? Math.max(1, Math.round((100 * points) / total)) : 0,
    }));
  // Solo llega a 100 cuando de verdad no queda nada pendiente.
  const percent = gaps.some((g) => g.kind !== "extra")
    ? Math.min(99, Math.round(100 * (1 - lost / total)))
    : 100;
  return { percent, gaps };
}
