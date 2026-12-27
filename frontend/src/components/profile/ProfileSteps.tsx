import { useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Check,
  GraduationCap,
  PartyPopper,
  Plus,
  Sparkles,
  Target,
  UserRound,
} from "lucide-react";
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

const COMMON_SKILLS = [
  "Excel",
  "Atención al cliente",
  "Ventas",
  "Trabajo en equipo",
  "Word",
  "SAP",
  "Power BI",
  "SQL",
];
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

/** Lo que falta en cada paso para una buena hoja de vida. */
function missingBySteps(p: Props): string[][] {
  const { current: c, rich, experiences, education } = p;
  const need = (ok: unknown, text: string) => (ok ? [] : [text]);
  const noExperience = rich.years_experience === 0 && !experiences.length;
  return [
    [
      ...need(c.target_roles?.length, "un cargo"),
      ...need(rich.technical_skills.length >= 3, "tres habilidades"),
      ...need(rich.years_experience !== null, "tus años de experiencia"),
    ],
    [
      ...need(c.full_name?.trim(), "tu nombre"),
      ...need(c.title?.trim(), "tu título profesional"),
      ...need(c.email?.trim(), "tu correo"),
      ...need(c.phone?.trim(), "tu celular"),
    ],
    noExperience
      ? []
      : [
          ...need(experiences.length, "tu último trabajo"),
          ...need(
            experiences.every((e) => e.company?.trim()),
            "la empresa",
          ),
          ...need(
            experiences.every((e) => e.start_date),
            "las fechas",
          ),
        ],
    [
      ...need(education.length, "un estudio"),
      ...need(
        education.every((e) => e.institution?.trim()),
        "la institución",
      ),
    ],
    need(rich.professional_summary.trim(), "tu resumen"),
  ];
}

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

  const missing = missingBySteps(props);
  const done = missing.filter((m) => m.length === 0).length;
  const percent = Math.round((100 * done) / STEPS.length);
  const last = step === STEPS.length - 1;

  const go = (next: number) => {
    setBack(next < step);
    onStep(next);
    top.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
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
      <div className="field">
        <label>Cargos que te interesan</label>
        <TermInput
          label="Agregar cargo"
          values={current.target_roles ?? []}
          onChange={(target_roles) => set({ target_roles })}
          suggestions={titleOptions}
          placeholder="Escribe un cargo y presiona Enter"
        />
      </div>
      <div className="field">
        <label>Tus habilidades</label>
        <TermInput
          label="Agregar habilidad"
          values={rich.technical_skills}
          onChange={(technical_skills) => setRich({ technical_skills })}
          suggestions={SKILLS}
          quick={COMMON_SKILLS}
          placeholder="Escribe otra o toca una de abajo"
        />
      </div>
      <div className="field">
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
      <label className="field-short">
        ¿Cuánto quieres ganar al mes? <small>(opcional)</small>
        <input
          className="input"
          inputMode="numeric"
          value={current.min_salary ?? ""}
          onChange={(e) => set({ min_salary: e.target.value })}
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
        <label>
          Nombre completo
          <input
            className="input"
            autoComplete="name"
            value={current.full_name}
            onChange={(e) => set({ full_name: e.target.value })}
          />
        </label>
        <label>
          Título profesional
          <SuggestInput
            value={current.title}
            onChange={(title) => set({ title })}
            options={titleOptions}
            placeholder="Analista de datos"
          />
        </label>
        <label>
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
        <label>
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
        <label>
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
            key={exp.id}
            title={exp.title || `Trabajo ${i + 1}`}
            subtitle={exp.company}
            onRemove={() =>
              setExperiences(experiences.filter((_, at) => at !== i))
            }
            defaultOpen={!exp.title}
          >
            <div className="form-grid">
              <label>
                Cargo
                <SuggestInput
                  value={exp.title ?? ""}
                  onChange={(title) => edit({ title })}
                  options={titleOptions}
                  placeholder="Auxiliar de nómina"
                />
              </label>
              <label>
                Empresa
                <input
                  className="input"
                  value={exp.company ?? ""}
                  onChange={(e) => edit({ company: e.target.value })}
                />
              </label>
              <div className="field">
                <label>Desde</label>
                <DateInput
                  month
                  value={exp.start_date ?? null}
                  onChange={(start_date) => edit({ start_date })}
                />
              </div>
              <div className="field">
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
              <label className="span-2">
                ¿Qué hacías?
                <textarea
                  className="textarea"
                  rows={3}
                  value={exp.description ?? ""}
                  onChange={(e) => edit({ description: e.target.value })}
                  placeholder="Tus tareas y logros. Los números ayudan: «atendí 40 clientes al día»."
                />
              </label>
            </div>
          </EntryCard>
        );
      })}
      <AddButton
        onClick={() =>
          setExperiences([
            ...experiences,
            { ...blank(), title: "", company: "", is_current: false },
          ])
        }
      >
        Agregar un trabajo
      </AddButton>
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
            key={edu.id}
            title={edu.degree || `Estudio ${i + 1}`}
            subtitle={edu.institution}
            onRemove={() => setEducation(education.filter((_, at) => at !== i))}
            defaultOpen={!edu.degree}
          >
            <div className="form-grid">
              <label>
                Título o programa
                <input
                  className="input"
                  value={edu.degree ?? ""}
                  onChange={(e) => edit({ degree: e.target.value })}
                  placeholder="Técnico en sistemas"
                />
              </label>
              <label>
                Institución
                <input
                  className="input"
                  value={edu.institution ?? ""}
                  onChange={(e) => edit({ institution: e.target.value })}
                  placeholder="SENA, universidad, colegio…"
                />
              </label>
              <div className="field">
                <label>Desde</label>
                <DateInput
                  month
                  value={edu.start_date ?? null}
                  onChange={(start_date) => edit({ start_date })}
                />
              </div>
              <div className="field">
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
      <AddButton
        onClick={() =>
          setEducation([
            ...education,
            { ...blank(), degree: "", institution: "" },
          ])
        }
      >
        Agregar un estudio
      </AddButton>
    </>,
    <>
      <Heading
        title="El toque final"
        hint="Un buen resumen es lo primero que leen de ti."
      />
      <label>
        Resumen profesional
        <textarea
          className="textarea"
          rows={4}
          value={rich.professional_summary}
          onChange={(e) => setRich({ professional_summary: e.target.value })}
          placeholder="Quién eres y qué sabes hacer, en tres o cuatro frases."
        />
      </label>
      <h3 className="wizard-sub">Idiomas</h3>
      {languages.map((lang, i) => {
        const edit = (patch: Partial<LanguageEntry>) =>
          setLanguages(change(languages, i, patch));
        const name = lang.language_label || lang.language || `Idioma ${i + 1}`;
        return (
          <EntryCard
            key={lang.id}
            title={name}
            subtitle={LEVELS.find(([id]) => id === lang.level)?.[1]}
            onRemove={() => setLanguages(languages.filter((_, at) => at !== i))}
            defaultOpen={!lang.level}
          >
            <div className="field">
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
      <div className="chips-row">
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
            <label key={key}>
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
    <form
      ref={top}
      className="card wizard"
      onSubmit={(e) => {
        e.preventDefault();
        void advance();
      }}
    >
      <div className="wizard-progress">
        <div
          className="wizard-bar"
          role="progressbar"
          aria-label="Perfil completo"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <span style={{ transform: `scaleX(${percent / 100})` }} />
        </div>
        <strong>{percent} %</strong>
      </div>
      <ol className="wizard-steps">
        {STEPS.map(({ label, icon: Icon }, i) => {
          const ready = missing[i].length === 0;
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
        {last && done === STEPS.length && !dirty && (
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
          {missing[step].length > 0 && `Falta ${missing[step].join(", ")}.`}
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
  );
}
