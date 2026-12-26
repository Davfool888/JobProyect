import { DateInput, EntryCard } from "../../components/profile/fields";
import { SuggestInput } from "../../components/forms/SuggestInput";
import { TermInput } from "../ui";
import { SKILLS } from "../../utils/skills";
import type {
  LanguageEntry,
  Profile,
  ProfileEntry,
  RichProfile,
} from "../../types/profile";

interface Props {
  current: Profile;
  set: (patch: Partial<Profile>) => void;
  rich: Pick<
    RichProfile,
    "technical_skills" | "years_experience" | "professional_summary"
  >;
  setRich: (patch: Partial<Props["rich"]>) => void;
  submit: () => void;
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

const genId = () =>
  `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

export function SimpleProfileTab({
  current,
  set,
  rich,
  setRich,
  submit,
  saveError,
  saving,
  dirty,
  titleOptions,
  cityOptions,
  experiences,
  setExperiences,
  education,
  setEducation,
  languages,
  setLanguages,
}: Props) {
  return (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <h3 className="card-title">Qué buscas</h3>
      <p className="card-sub">
        Con esto calculamos tu coincidencia con cada oferta.
      </p>
      <div className="form-grid">
        <div className="field">
          <label>Cargos que te interesan</label>
          <TermInput
            label="Agregar cargo"
            values={current.target_roles ?? []}
            onChange={(target_roles) => set({ target_roles })}
            suggestions={titleOptions}
            placeholder="Analista de datos"
          />
        </div>
        <div className="field span-2">
          <label>Tus habilidades</label>
          <TermInput
            label="Agregar habilidad"
            values={rich.technical_skills}
            onChange={(technical_skills) => setRich({ technical_skills })}
            suggestions={SKILLS}
            placeholder="Excel, SQL, atención al cliente…"
          />
        </div>
        <label>
          Años de experiencia
          <input
            className="input"
            type="number"
            min={0}
            max={60}
            step={0.5}
            value={rich.years_experience ?? ""}
            onChange={(e) =>
              setRich({
                years_experience:
                  e.target.value === "" ? null : Number(e.target.value),
              })
            }
          />
        </label>
        <label>
          Aspiración salarial mensual
          <input
            className="input"
            inputMode="numeric"
            value={current.min_salary ?? ""}
            onChange={(e) => set({ min_salary: e.target.value })}
            placeholder="3.000.000"
          />
        </label>
        <label className="span-2">
          Resumen profesional
          <textarea
            className="textarea"
            rows={4}
            value={rich.professional_summary}
            onChange={(e) => setRich({ professional_summary: e.target.value })}
            placeholder="Quién eres y qué sabes hacer, en tres o cuatro frases."
          />
        </label>
      </div>

      {/* INFORMACIÓN PERSONAL BÁSICA */}
      <h3 className="card-title">Información personal</h3>
      <div className="form-grid">
        <div className="field">
          <label>Nombre completo</label>
          <input className="input" value={current.full_name} onChange={(e) => set({ full_name: e.target.value })} />
        </div>
        <div className="field">
          <label>Título profesional</label>
          <SuggestInput
            value={current.title}
            onChange={(v) => set({ title: v })}
            options={titleOptions}
            placeholder="Analista de Datos"
          />
        </div>
        <div className="field">
          <label>Ubicación</label>
          <SuggestInput
            value={current.location ?? ""}
            onChange={(location) => set({ location })}
            options={cityOptions}
            placeholder="Bogotá"
          />
        </div>
      </div>

      {/* INFORMACIÓN DE CONTACTO */}
      <h3 className="card-title">
        Información de contacto
      </h3>
      <div className="form-grid">
        <div className="field">
          <label>Correo principal</label>
          <input className="input" type="email" value={current.email ?? ""} onChange={(e) => set({ email: e.target.value })} placeholder="usuario@ejemplo.com" />
        </div>
        <div className="field">
          <label>Correo secundario</label>
          <input className="input" type="email" value={current.secondary_email ?? ""} onChange={(e) => set({ secondary_email: e.target.value })} placeholder="opcional@ejemplo.com" />
        </div>
        <div className="field">
          <label>Celular principal</label>
          <input className="input" type="tel" value={current.phone ?? ""} onChange={(e) => set({ phone: e.target.value })} placeholder="+57 3XX XXX XXXX" />
        </div>
        <div className="field">
          <label>Celular de respaldo</label>
          <input className="input" type="tel" value={current.secondary_phone ?? ""} onChange={(e) => set({ secondary_phone: e.target.value })} placeholder="+57 3XX XXX XXXX" />
        </div>
        <div className="field">
          <label>LinkedIn</label>
          <input className="input" value={current.linkedin ?? ""} onChange={(e) => set({ linkedin: e.target.value })} placeholder="https://linkedin.com/in/usuario" />
        </div>
        <div className="field">
          <label>GitHub</label>
          <input className="input" value={current.github ?? ""} onChange={(e) => set({ github: e.target.value })} placeholder="https://github.com/usuario" />
        </div>
        <div className="field">
          <label>Portafolio</label>
          <input className="input" value={current.portfolio ?? ""} onChange={(e) => set({ portfolio: e.target.value })} placeholder="https://portafolio.com" />
        </div>
      </div>

      {/* EXPERIENCIA LABORAL - Solo descripción general */}
      <h3 className="card-title">
        Experiencia laboral
      </h3>
      <p className="card-sub">Pon las fechas: sin ellas la hoja de vida pierde fuerza y no se calcula tu experiencia.</p>
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setExperiences([...experiences, { id: genId(), title: "", company: "", start_date: null, end_date: null, is_current: false, description: "", perspectives: [] }])}>
          + Agregar experiencia
        </button>
      </div>
      {experiences.map((exp, idx) => (
        <EntryCard
          key={exp.id}
          title={exp.title || `Experiencia ${idx + 1}`}
          subtitle={exp.company}
          onRemove={() => setExperiences(experiences.filter((_, i) => i !== idx))}
          defaultOpen={!exp.title}
        >
          <div className="form-grid">
            <div className="field">
              <label>Empresa</label>
              <input className="input" value={exp.company ?? ""} onChange={(evt) => setExperiences(experiences.map((item, i) => i === idx ? { ...item, company: evt.target.value } : item))} placeholder="Nombre de la empresa" />
            </div>
            <div className="field">
              <label>Cargo</label>
              <SuggestInput
                value={exp.title ?? ""}
                onChange={(v) => setExperiences(experiences.map((item, i) => i === idx ? { ...item, title: v } : item))}
                options={titleOptions}
                placeholder="Analista de Datos"
              />
            </div>
            <div className="field">
              <label>Fecha de inicio</label>
              <DateInput month value={exp.start_date ?? null} onChange={(v) => setExperiences(experiences.map((item, i) => i === idx ? { ...item, start_date: v } : item))} />
            </div>
            <div className="field">
              <label>Fecha de finalización</label>
              <DateInput month value={exp.is_current ? null : (exp.end_date ?? null)} onChange={(v) => setExperiences(experiences.map((item, i) => i === idx ? { ...item, end_date: v } : item))} />
            </div>
            <div className="field">
              <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <input
                  type="checkbox"
                  checked={!!exp.is_current}
                  onChange={(evt) => setExperiences(experiences.map((item, i) => i === idx ? { ...item, is_current: evt.target.checked, end_date: evt.target.checked ? null : item.end_date } : item))}
                />
                Actualmente trabajo aquí
              </label>
            </div>
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label>Descripción general</label>
              <textarea
                className="textarea"
                rows={3}
                value={exp.description ?? ""}
                onChange={(evt) => setExperiences(experiences.map((item, i) => i === idx ? { ...item, description: evt.target.value } : item))}
                placeholder="Describe tus responsabilidades y logros principales..."
              />
            </div>
          </div>
        </EntryCard>
      ))}

      {/* EDUCACIÓN - Solo descripción general */}
      <h3 className="card-title">
        Educación
      </h3>
      <p className="card-sub">Tu formación académica.</p>
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setEducation([...education, { id: genId(), degree: "", institution: "", start_date: null, end_date: null, description: "", perspectives: [] }])}>
          + Agregar educación
        </button>
      </div>
      {education.map((edu, idx) => (
        <EntryCard
          key={edu.id}
          title={edu.degree || `Educación ${idx + 1}`}
          subtitle={edu.institution}
          onRemove={() => setEducation(education.filter((_, i) => i !== idx))}
          defaultOpen={!edu.degree}
        >
          <div className="form-grid">
            <div className="field">
              <label>Institución</label>
              <input className="input" value={edu.institution ?? ""} onChange={(evt) => setEducation(education.map((item, i) => i === idx ? { ...item, institution: evt.target.value } : item))} placeholder="Universidad, instituto, etc." />
            </div>
            <div className="field">
              <label>Título / Programa</label>
              <input className="input" value={edu.degree ?? ""} onChange={(evt) => setEducation(education.map((item, i) => i === idx ? { ...item, degree: evt.target.value } : item))} placeholder="Ej: Ingeniería de Sistemas, Maestría en Data Science" />
            </div>
            <div className="field">
              <label>Fecha de inicio</label>
              <DateInput month value={edu.start_date ?? null} onChange={(v) => setEducation(education.map((item, i) => i === idx ? { ...item, start_date: v } : item))} />
            </div>
            <div className="field">
              <label>Fecha de finalización</label>
              <DateInput month value={edu.end_date ?? null} onChange={(v) => setEducation(education.map((item, i) => i === idx ? { ...item, end_date: v } : item))} />
            </div>
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label>Descripción</label>
              <textarea
                className="textarea"
                rows={3}
                value={edu.description ?? ""}
                onChange={(evt) => setEducation(education.map((item, i) => i === idx ? { ...item, description: evt.target.value } : item))}
                placeholder="Materias relevantes, tesis, proyectos, honores..."
              />
            </div>
          </div>
        </EntryCard>
      ))}

      {/* IDIOMAS */}
      <h3 className="card-title">
        Idiomas
      </h3>
      <p className="card-sub">Con tu nivel real: en la entrevista lo van a preguntar.</p>
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setLanguages([...languages, { id: genId(), language: null, language_label: "", academy: "", level: null, listening: null, reading: null, writing: null, speaking: null }])}>
          + Agregar idioma
        </button>
      </div>
      {languages.map((lang, idx) => (
        <EntryCard
          key={lang.id}
          title={lang.language_label || lang.language || `Idioma ${idx + 1}`}
          subtitle={lang.academy}
          onRemove={() => setLanguages(languages.filter((_, i) => i !== idx))}
          defaultOpen={!lang.language_label}
        >
          <div className="form-grid">
            <div className="field">
              <label>Idioma</label>
              <SuggestInput
                value={lang.language_label ?? ""}
                onChange={(v) => setLanguages(languages.map((l, i) => i === idx ? { ...l, language_label: v, language: v.toLowerCase() } : l))}
                options={["Español", "Inglés", "Portugués", "Francés", "Alemán", "Italiano", "Chino", "Japonés", "Otro"]}
                placeholder="Ej: Inglés"
              />
            </div>
            <div className="field">
              <label>Academia / Institución</label>
              <input className="input" value={lang.academy ?? ""} onChange={(e) => setLanguages(languages.map((l, i) => i === idx ? { ...l, academy: e.target.value } : l))} placeholder="Ej: British Council, Alianza Francesa, autodidacta" />
            </div>
            <div className="field">
              <label>Nivel general</label>
              <select className="select" value={lang.level ?? ""} onChange={(e) => setLanguages(languages.map((l, i) => i === idx ? { ...l, level: e.target.value || null } : l))}>
                <option value="">—</option>
                <option value="A1">A1 - Principiante</option>
                <option value="A2">A2 - Básico</option>
                <option value="B1">B1 - Intermedio</option>
                <option value="B2">B2 - Intermedio Alto</option>
                <option value="C1">C1 - Avanzado</option>
                <option value="C2">C2 - Experto</option>
                <option value="native">Nativo</option>
              </select>
            </div>
          </div>
        </EntryCard>
      ))}

      {saveError && (
        <p className="alert-error" role="alert">
          {saveError}
        </p>
      )}
      <div className="save-bar">
        <button className="btn btn-primary" disabled={saving || !dirty}>
          {saving ? "Guardando…" : "Guardar perfil"}
        </button>
        {dirty && <span className="muted">Tienes cambios sin guardar.</span>}
      </div>
    </form>
  );
}
