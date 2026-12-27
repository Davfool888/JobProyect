import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Check,
  Circle,
  GraduationCap,
  PartyPopper,
  Plus,
  Sparkles,
  Target,
  UserRound,
} from "lucide-react";
import {
  jobHints,
  reviewProfile,
  summaryHints,
  type Gap,
  type Hint,
} from "../../utils/profileReview";
import { skillsForRoles } from "../../utils/roleSkills";
import { SKILLS } from "../../utils/skills";
import type {
  LanguageEntry,
  Profile,
  ProfileEntry,
  RichProfile,
} from "../../types/profile";
import { SuggestInput } from "../forms/SuggestInput";
import { ChoiceChips, TermInput } from "../ui";
import { DateInput, EntryCard } from "./fields";
import { ProfileGuide } from "./ProfileGuide";

type RichPart = Pick<
  RichProfile,
  "technical_skills" | "years_experience" | "professional_summary"
>;

interface Props {
  step: number;
  onStep: (step: number) => void;
  current: Profile;
  set: (patch: Partial<Profile>) => void;
  rich: RichPart;
  setRich: (patch: Partial<RichPart>) => void;
  /** Guarda y dice si salió bien. */
  submit: () => Promise<boolean>;
  saveError: string | null;
  saving: boolean;
  dirty: boolean;
  titleOptions: string[];
  cityOptions: string[];
  experiences: ProfileEntry[];
  setExperiences: (next: ProfileEntry[]) => void;
  education: ProfileEntry[];
  setEducation: (next: ProfileEntry[]) => void;
  languages: LanguageEntry[];
  setLanguages: (next: LanguageEntry[]) => void;
}

const LANGUAGES = ["Inglés", "Portugués", "Francés", "Alemán", "Italiano"];
const LEVELS: Array<[string, string]> = [
  ["A1", "A1 · Principiante"],
  ["A2", "A2 · Básico"],
  ["B1", "B1 · Intermedio"],
  ["B2", "B2 · Intermedio alto"],
  ["C1", "C1 · Avanzado"],
  ["C2", "C2 · Experto"],
  ["native", "Nativo"],
];
const YEARS: Array<[number, string]> = [
  [0, "Ninguno"],
  [0.5, "6 meses"],
  [1, "1 año"],
  [2, "2 años"],
  [3, "3 años"],
  [5, "5 años"],
  [10, "10 años"],
];

const STUDY_STATUS: Array<[string, string]> = [
  ["finished", "Terminado"],
  ["in_progress", "En curso"],
  ["abandoned", "Sin terminar"],
];

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
const blank = () => ({
  id: newId(),
  start_date: null,
  end_date: null,
  description: "",
  perspectives: [],
});

const change = <T,>(items: T[], index: number, patch: Partial<T>): T[] =>
  items.map((item, i) => (i === index ? { ...item, ...patch } : item));

/** 3200000 → 3.200.000; lo que no sea un número queda como está. */
const money = (value: string | number | null | undefined) => {
  const text = String(value ?? "");
  return /^\d+$/.test(text) ? Number(text).toLocaleString("es-CO") : text;
};

const STEPS = [
  { label: "Qué buscas", icon: Target },
  { label: "Sobre ti", icon: UserRound },
  { label: "Experiencia", icon: Briefcase },
  { label: "Estudios", icon: GraduationCap },
  { label: "Toque final", icon: Sparkles },
];

function Heading({ title, hint }: { title: string; hint: string }) {
  return (
    <header className="wizard-head">
      <h2>{title}</h2>
      <p>{hint}</p>
    </header>
  );
}

/** Qué le suma al texto, marcado mientras se escribe. */
function Hints({ items }: { items: Hint[] }) {
  return (
    <ul className="hints">
      {items.map(({ label, ok }) => (
        <li key={label} className={ok ? "ok" : ""}>
          {ok ? <Check size={13} /> : <Circle size={11} />}
          <span>{label[0].toUpperCase() + label.slice(1)}</span>
          {ok && <span className="sr-only">(listo)</span>}
        </li>
      ))}
    </ul>
  );
}

function AddButton({
  onClick,
  children,
}: {
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" className="add-tile" onClick={onClick}>
      <Plus size={18} /> {children}
    </button>
  );
}

/** El perfil en cinco pasos cortos: se ve uno a la vez. */
export function ProfileSteps(props: Props) {
  const { step, onStep, current, set, rich, setRich, submit, saving, dirty } =
    props;
  const { experiences, setExperiences, education, setEducation } = props;
  const { languages, setLanguages, titleOptions, cityOptions } = props;
  const top = useRef<HTMLFormElement>(null);
  const [back, setBack] = useState(false);

  // Campo al que llevó la cinta; `n` permite volver al mismo.
  const [aim, setAim] = useState<{ at: string; entry?: string; n: number }>();

  const { percent, gaps } = reviewProfile(current, {
    ...rich,
    experience: experiences,
    education,
    languages,
  });
  const lacks = (at: number) =>
    gaps.filter((g) => g.step === at && g.kind === "missing").length;
  const complete = !gaps.some((g) => g.kind === "missing");
  const pendingIn = (id: string | undefined) => {
    const count = gaps.filter((g) => g.entry && g.entry === id).length;
    return count ? "Por completar" : undefined;
  };
  const last = step === STEPS.length - 1;

  const go = (next: number) => {
    setBack(next < step);
    onStep(next);
    top.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  const addJob = () => {
    const entry = { ...blank(), title: "", company: "", is_current: false };
    setExperiences([...experiences, entry]);
    return entry.id;
  };
  const addStudy = () => {
    const entry = { ...blank(), degree: "", institution: "" };
    setEducation([...education, entry]);
    return entry.id;
  };

  const goTo = ({ step: to, at, entry }: Gap) => {
    if (to !== step) {
      setBack(to < step);
      onStep(to);
    }
    const next =
      at === "job-new"
        ? { at: "title", entry: addJob() }
        : at === "study-new"
          ? { at: "degree", entry: addStudy() }
          : { at, entry };
    setAim((last) => ({ ...next, n: (last?.n ?? 0) + 1 }));
  };
  useEffect(() => {
    if (!aim) return;
    const box = aim.entry
      ? top.current?.querySelector(`[data-entry="${CSS.escape(aim.entry)}"]`)
      : top.current;
    const field = box?.querySelector<HTMLElement>(`[data-at="${aim.at}"]`);
    if (!field) return;
    const more = field.closest("details");
    if (more) more.open = true;
    field.scrollIntoView({ block: "center", behavior: "smooth" });
    field
      .querySelector<HTMLElement>("input, textarea, button.pick")
      ?.focus({ preventScroll: true });
    field.classList.add("aimed");
    const timer = setTimeout(() => field.classList.remove("aimed"), 1800);
    return () => {
      clearTimeout(timer);
      field.classList.remove("aimed");
    };
  }, [aim]);
  /** La tarjeta a la que se llega se vuelve a montar, ya abierta. */
  const cardKey = (id: string | undefined) =>
    aim?.entry && aim.entry === id ? `${id}-${aim.n}` : id;
  const aimed = (id: string | undefined) => !!id && aim?.entry === id;

  const advance = async () => {
    if (dirty && !(await submit())) return;
    if (!last) go(step + 1);
  };

  const panels = [
    <>
      <Heading
        title="¿Qué trabajo buscas?"
        hint="Con esto calculamos tu coincidencia con cada oferta."
      />
      <div className="field" data-at="roles">
        <label>Cargos que te interesan</label>
        <TermInput
          label="Agregar cargo"
          values={current.target_roles ?? []}
          onChange={(target_roles) => set({ target_roles })}
          suggestions={titleOptions}
          placeholder="Escribe un cargo y presiona Enter"
        />
      </div>
      <div className="field" data-at="skills">
        <label>Tus habilidades</label>
        <TermInput
          label="Agregar habilidad"
          values={rich.technical_skills}
          onChange={(technical_skills) => setRich({ technical_skills })}
          suggestions={SKILLS}
          quick={skillsForRoles([
            ...(current.target_roles ?? []),
            current.title ?? "",
          ])}
          placeholder="Escribe otra o toca una de abajo"
        />
      </div>
      <div className="field" data-at="years">
        <label>Años de experiencia</label>
        <ChoiceChips
          label="Años de experiencia"
          value={rich.years_experience}
          options={YEARS}
          onChange={(years_experience) => setRich({ years_experience })}
        >
          <input
            className="input chip-input"
            type="number"
            min={0}
            max={60}
            step={0.5}
            aria-label="Otra cantidad de años"
            placeholder="Otro"
            value={
              YEARS.some(([n]) => n === rich.years_experience)
                ? ""
                : (rich.years_experience ?? "")
            }
            onChange={(e) =>
              setRich({
                years_experience:
                  e.target.value === "" ? null : Number(e.target.value),
              })
            }
          />
        </ChoiceChips>
      </div>
      <label className="field-short" data-at="salary">
        ¿Cuánto quieres ganar al mes? <small>(opcional)</small>
        <input
          className="input"
          inputMode="numeric"
          value={money(current.min_salary)}
          onChange={(e) =>
            set({ min_salary: money(e.target.value.replace(/\D/g, "")) })
          }
          placeholder="3.000.000"
        />
      </label>
    </>,
    <>
      <Heading
        title="Cuéntanos quién eres"
        hint="Va en la parte de arriba de tu hoja de vida."
      />
      <div className="form-grid">
        <label data-at="full_name">
          Nombre completo
          <input
            className="input"
            autoComplete="name"
            value={current.full_name}
            onChange={(e) => set({ full_name: e.target.value })}
          />
        </label>
        <label data-at="title">
          Título profesional
          <SuggestInput
            value={current.title}
            onChange={(title) => set({ title })}
            options={titleOptions}
            placeholder="Analista de datos"
          />
        </label>
        <label data-at="email">
          Correo
          <input
            className="input"
            type="email"
            autoComplete="email"
            value={current.email ?? ""}
            onChange={(e) => set({ email: e.target.value })}
            placeholder="usuario@ejemplo.com"
          />
        </label>
        <label data-at="phone">
          Celular
          <input
            className="input"
            type="tel"
            autoComplete="tel"
            value={current.phone ?? ""}
            onChange={(e) => set({ phone: e.target.value })}
            placeholder="+57 3XX XXX XXXX"
          />
        </label>
        <label data-at="location">
          Ciudad
          <SuggestInput
            value={current.location ?? ""}
            onChange={(location) => set({ location })}
            options={cityOptions}
            placeholder="Bogotá"
          />
        </label>
      </div>
      <details className="more">
        <summary>Agregar otro correo o celular</summary>
        <div className="form-grid">
          <label>
            Correo secundario
            <input
              className="input"
              type="email"
              value={current.secondary_email ?? ""}
              onChange={(e) => set({ secondary_email: e.target.value })}
            />
          </label>
          <label>
            Celular de respaldo
            <input
              className="input"
              type="tel"
              value={current.secondary_phone ?? ""}
              onChange={(e) => set({ secondary_phone: e.target.value })}
            />
          </label>
        </div>
      </details>
    </>,
    <>
      <Heading
        title="¿Dónde has trabajado?"
        hint="Empieza por lo más reciente. Con las fechas, tu hoja de vida gana fuerza."
      />
      {experiences.map((exp, i) => {
        const edit = (patch: Partial<ProfileEntry>) =>
          setExperiences(change(experiences, i, patch));
        return (
          <EntryCard
            key={cardKey(exp.id)}
            id={exp.id}
            badge={pendingIn(exp.id)}
            title={exp.title || `Trabajo ${i + 1}`}
            subtitle={exp.company}
            onRemove={() =>
              setExperiences(experiences.filter((_, at) => at !== i))
            }
            defaultOpen={!exp.title || aimed(exp.id)}
          >
            <div className="form-grid">
              <label data-at="title">
                Cargo
                <SuggestInput
                  value={exp.title ?? ""}
                  onChange={(title) => edit({ title })}
                  options={titleOptions}
                  placeholder="Auxiliar de nómina"
                />
              </label>
              <label data-at="company">
                Empresa
                <input
                  className="input"
                  value={exp.company ?? ""}
                  onChange={(e) => edit({ company: e.target.value })}
                />
              </label>
              <div className="field" data-at="start">
                <label>Desde</label>
                <DateInput
                  month
                  value={exp.start_date ?? null}
                  onChange={(start_date) => edit({ start_date })}
                />
              </div>
              <div className="field" data-at="end">
                <label>Hasta</label>
                {exp.is_current ? (
                  <p className="now-pill">Actualidad</p>
                ) : (
                  <DateInput
                    month
                    value={exp.end_date ?? null}
                    onChange={(end_date) => edit({ end_date })}
                  />
                )}
                <label className="check-line">
                  <input
                    type="checkbox"
                    checked={!!exp.is_current}
                    onChange={(e) =>
                      edit({
                        is_current: e.target.checked,
                        ...(e.target.checked ? { end_date: null } : {}),
                      })
                    }
                  />
                  Trabajo aquí ahora
                </label>
              </div>
              <label className="span-2" data-at="description">
                ¿Qué hacías?
                <textarea
                  className="textarea"
                  rows={3}
                  value={exp.description ?? ""}
                  onChange={(e) => edit({ description: e.target.value })}
                  placeholder="Tus tareas y logros. Los números ayudan: «atendí 40 clientes al día»."
                />
                <Hints items={jobHints(exp, rich.technical_skills)} />
              </label>
            </div>
          </EntryCard>
        );
      })}
      <AddButton onClick={addJob}>Agregar un trabajo</AddButton>
    </>,
    <>
      <Heading
        title="¿Qué has estudiado?"
        hint="Desde el bachillerato hasta lo más reciente."
      />
      {education.map((edu, i) => {
        const edit = (patch: Partial<ProfileEntry>) =>
          setEducation(change(education, i, patch));
        return (
          <EntryCard
            key={cardKey(edu.id)}
            id={edu.id}
            badge={pendingIn(edu.id)}
            title={edu.degree || `Estudio ${i + 1}`}
            subtitle={edu.institution}
            onRemove={() => setEducation(education.filter((_, at) => at !== i))}
            defaultOpen={!edu.degree || aimed(edu.id)}
          >
            <div className="form-grid">
              <label data-at="degree">
                Título o programa
                <input
                  className="input"
                  value={edu.degree ?? ""}
                  onChange={(e) => edit({ degree: e.target.value })}
                  placeholder="Técnico en sistemas"
                />
              </label>
              <label data-at="institution">
                Institución
                <input
                  className="input"
                  value={edu.institution ?? ""}
                  onChange={(e) => edit({ institution: e.target.value })}
                  placeholder="SENA, universidad, colegio…"
                />
              </label>
              <div className="field span-2" data-at="status">
                <label>¿Ya lo terminaste?</label>
                <ChoiceChips
                  label={`Estado de ${edu.degree || "este estudio"}`}
                  value={edu.status ?? null}
                  options={STUDY_STATUS}
                  onChange={(status) => edit({ status })}
                />
              </div>
              <div className="field" data-at="start">
                <label>Desde</label>
                <DateInput
                  month
                  value={edu.start_date ?? null}
                  onChange={(start_date) => edit({ start_date })}
                />
              </div>
              <div className="field" data-at="end">
                <label>Hasta</label>
                <DateInput
                  month
                  value={edu.end_date ?? null}
                  onChange={(end_date) => edit({ end_date })}
                />
              </div>
              <label className="span-2">
                Detalles <small>(opcional)</small>
                <textarea
                  className="textarea"
                  rows={2}
                  value={edu.description ?? ""}
                  onChange={(e) => edit({ description: e.target.value })}
                />
              </label>
            </div>
          </EntryCard>
        );
      })}
      <AddButton onClick={addStudy}>Agregar un estudio</AddButton>
    </>,
    <>
      <Heading
        title="El toque final"
        hint="Un buen resumen es lo primero que leen de ti."
      />
      <label data-at="summary">
        Resumen profesional
        <textarea
          className="textarea"
          rows={4}
          value={rich.professional_summary}
          onChange={(e) => setRich({ professional_summary: e.target.value })}
          placeholder="Quién eres y qué sabes hacer, en tres o cuatro frases."
        />
        <Hints
          items={summaryHints(
            rich.professional_summary,
            rich.technical_skills,
            rich.years_experience,
          )}
        />
      </label>
      <h3 className="wizard-sub">Idiomas</h3>
      {languages.map((lang, i) => {
        const edit = (patch: Partial<LanguageEntry>) =>
          setLanguages(change(languages, i, patch));
        const name = lang.language_label || lang.language || `Idioma ${i + 1}`;
        return (
          <EntryCard
            key={cardKey(lang.id)}
            id={lang.id}
            title={name}
            subtitle={LEVELS.find(([id]) => id === lang.level)?.[1]}
            onRemove={() => setLanguages(languages.filter((_, at) => at !== i))}
            defaultOpen={!lang.level || aimed(lang.id)}
          >
            <div className="field" data-at="level">
              <label>¿Qué nivel tienes de verdad?</label>
              <ChoiceChips
                label={`Nivel de ${name}`}
                value={lang.level ?? null}
                options={LEVELS}
                onChange={(level) => edit({ level })}
              />
            </div>
            <label className="field-short">
              Dónde lo aprendiste <small>(opcional)</small>
              <input
                className="input"
                value={lang.academy ?? ""}
                onChange={(e) => edit({ academy: e.target.value })}
              />
            </label>
          </EntryCard>
        );
      })}
      <div className="chips-row" data-at="languages">
        {LANGUAGES.filter(
          (l) => !languages.some((x) => x.language_label === l),
        ).map((label) => (
          <button
            key={label}
            type="button"
            className="pick pick-add"
            onClick={() =>
              setLanguages([
                ...languages,
                {
                  id: newId(),
                  language: label.toLowerCase(),
                  language_label: label,
                  academy: "",
                  level: null,
                  listening: null,
                  reading: null,
                  writing: null,
                  speaking: null,
                },
              ])
            }
          >
            <Plus size={14} /> {label}
          </button>
        ))}
      </div>
      <details className="more">
        <summary>Agregar LinkedIn, GitHub o portafolio</summary>
        <div className="form-grid">
          {(
            [
              ["linkedin", "LinkedIn", "https://linkedin.com/in/usuario"],
              ["github", "GitHub", "https://github.com/usuario"],
              ["portfolio", "Portafolio", "https://miportafolio.com"],
            ] as const
          ).map(([key, label, placeholder]) => (
            <label key={key} data-at={key}>
              {label}
              <input
                className="input"
                value={current[key] ?? ""}
                onChange={(e) => set({ [key]: e.target.value })}
                placeholder={placeholder}
              />
            </label>
          ))}
        </div>
      </details>
    </>,
  ];

  return (
    <div className="profile-grid">
      <form
        ref={top}
        className="card wizard"
        onSubmit={(e) => {
          e.preventDefault();
          void advance();
        }}
      >
        <ol className="wizard-steps">
          {STEPS.map(({ label, icon: Icon }, i) => {
            const ready = lacks(i) === 0;
            return (
              <li key={label}>
                <button
                  type="button"
                  className={ready ? "ready" : ""}
                  aria-current={i === step ? "step" : undefined}
                  onClick={() => go(i)}
                >
                  <span className="wizard-dot">
                    {ready && i !== step ? (
                      <Check size={17} />
                    ) : (
                      <Icon size={17} />
                    )}
                  </span>
                  <span className="wizard-label">{label}</span>
                </button>
              </li>
            );
          })}
        </ol>

        <div key={step} className={`wizard-panel${back ? " from-left" : ""}`}>
          {panels[step]}
          {last && complete && !dirty && (
            <div className="wizard-done">
              <PartyPopper />
              <div>
                <strong>Tu perfil está completo</strong>
                <p>Ya puedes generar una hoja de vida para cada oferta.</p>
              </div>
              <Link className="btn btn-success" to="/descubrir">
                Ver ofertas <ArrowRight />
              </Link>
            </div>
          )}
        </div>

        {props.saveError && (
          <p className="alert-error" role="alert">
            {props.saveError}
          </p>
        )}
        <footer className="wizard-foot">
          {step > 0 && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => go(step - 1)}
            >
              <ArrowLeft /> Atrás
            </button>
          )}
          <span className="wizard-missing">
            {lacks(step) > 0 &&
              (lacks(step) === 1
                ? "Falta 1 cosa en este paso."
                : `Faltan ${lacks(step)} cosas en este paso.`)}
          </span>
          <button
            className="btn btn-primary"
            disabled={saving || (last && !dirty)}
          >
            {saving
              ? "Guardando…"
              : last
                ? dirty
                  ? "Guardar"
                  : "Guardado"
                : dirty
                  ? "Guardar y seguir"
                  : "Seguir"}
            {!saving && !last && <ArrowRight />}
          </button>
        </footer>
      </form>
      <ProfileGuide percent={percent} gaps={gaps} onPick={goTo} />
    </div>
  );
}
