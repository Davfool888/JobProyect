import { useState } from "react";
import { ErrorState, LoadingState } from "../../components/jobs/States";
import {
  Autocomplete,
  DateInput,
  EntryCard,
  TagInput,
} from "../../components/profile/fields";
import { useData } from "../../hooks/useData";
import { useToast } from "../../hooks/useToast";
import { errorText } from "../../services/api";
import {
  fetchCatalogs,
  fetchFullProfile,
  saveFullProfile,
} from "../../services/profile";
import { SKILLS } from "../../utils/skills";
import {
  DOMAIN_SUGGESTIONS,
  ENTRY_STATUS_FALLBACK,
  MODALITY_FALLBACK,
  SOFT_SKILLS_FALLBACK,
  TITLE_CATEGORY_SUGGESTIONS,
  resolveOptionId,
} from "../../utils/profileOptions";
import type {
  CatalogItem,
  Catalogs,
  CityRef,
  LanguageEntry,
  ProfileEntry,
  RichProfile,
} from "../../types/profile";

type SectionKey = "experience" | "education" | "projects" | "certifications";

const SECTIONS: Array<{ key: SectionKey; label: string }> = [
  { key: "experience", label: "Experiencia" },
  { key: "education", label: "Educación" },
  { key: "projects", label: "Proyectos" },
  { key: "certifications", label: "Cursos y certificados" },
];

/** Todo el detalle que alimenta la hoja de vida adaptada. */
export function StructuredProfileManager({ onSaved }: { onSaved: () => void }) {
  const catalogs = useData("catalogs", fetchCatalogs).data;
  const full = useData("profile-full", fetchFullProfile);
  const [draft, setDraft] = useState<RichProfile | null>(null);
  const [section, setSection] = useState<SectionKey>("experience");
  const [saving, setSaving] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);
  const toast = useToast();
  const rich = draft ?? full.data;

  const update = (next: RichProfile) => setDraft(next);

  const entries = (rich?.[section] ?? []) as ProfileEntry[];
  const setEntries = (next: ProfileEntry[]) => {
    if (!rich) return;
    update({ ...rich, [section]: next });
  };
  const patchEntry = (i: number, patch: Partial<ProfileEntry>) =>
    setEntries(entries.map((e, j) => (j === i ? { ...e, ...patch } : e)));

  const submit = async () => {
    if (!rich) return;
    setSaving(true);
    setSaveError(null);
    try {
      const out = await saveFullProfile(rich);
      full.setData(out.profile);
      setDraft(null);
      setWarnings(out.warnings);
      toast("Perfil guardado.");
      onSaved();
    } catch (e) {
      setSaveError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card">
      {full.loading && <LoadingState label="Cargando tu perfil…" />}
      {full.error && <ErrorState message={full.error} onRetry={full.reload} />}
      {rich && (
        <>
          {warnings.length > 0 && (
            <div className="notice-pending">
              <ul className="plain">
                {warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          <h4 style={{ margin: "12px 0 8px" }}>Ubicación preferida</h4>
          <div className="form-grid">
            <div className="field">
              <label>Ciudad / País</label>
              {catalogs ? (
                <Autocomplete
                  value={rich.personal.preferred_city_id ?? ""}
                  onChange={(id) =>
                    update({
                      ...rich,
                      personal: { ...rich.personal, preferred_city_id: id },
                    })
                  }
                  options={(catalogs.cities ?? []).map((c) => ({
                    id: c.id,
                    label: c.label,
                    hint: c.country,
                  }))}
                  placeholder="Ej: Bogotá"
                />
              ) : (
                <input
                  className="input"
                  value={rich.personal.preferred_location ?? ""}
                  disabled
                  placeholder="Cargando catálogos…"
                  title="Espera a que carguen los catálogos para elegir sin errores"
                />
              )}
            </div>
            <div className="field">
              <label>Modalidad preferida</label>
              <select
                className="select"
                value={rich.personal.preferred_modality ?? ""}
                onChange={(e) =>
                  update({
                    ...rich,
                    personal: {
                      ...rich.personal,
                      preferred_modality: e.target.value,
                    },
                  })
                }
              >
                <option value="">—</option>
                {((catalogs?.modalities ?? []) as CatalogItem[]).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <h4 style={{ margin: "12px 0 8px" }}>Habilidades blandas</h4>
          <div className="form-grid">
            <div className="field">
              <label>Cómo trabajas</label>
              <TagInput
                value={rich.soft_skills ?? []}
                onChange={(next) => update({ ...rich, soft_skills: next })}
                suggestions={SOFT_SKILLS_FALLBACK}
                placeholder="Escribe y presiona Enter"
              />
            </div>
          </div>

          <h4 style={{ margin: "12px 0 8px" }}>Idiomas</h4>
          <LanguageManager
            languages={rich.languages ?? []}
            catalogs={catalogs}
            onChange={(languages) => update({ ...rich, languages })}
          />

          <h4 style={{ margin: "12px 0 8px" }}>Experiencia, educación, proyectos y certificaciones</h4>
          <p className="card-sub" style={{ marginBottom: 12 }}>
            Cada experiencia puede tener varios enfoques: la misma información
            real contada según el tipo de cargo.
          </p>
          <div className="toolbar-row" style={{ marginBottom: 12 }}>
            {SECTIONS.map((s) => (
              <button
                key={s.key}
                type="button"
                className={`btn btn-sm ${section === s.key ? "btn-primary" : "btn-ghost"}`}
                onClick={() => setSection(s.key)}
              >
                {s.label} ({((rich[s.key] ?? []) as ProfileEntry[]).length})
              </button>
            ))}
          </div>
          <EntrySection
            entries={entries}
            section={section}
            catalogs={catalogs}
            onPatch={patchEntry}
            onAdd={() => {
              const base = { perspectives: [] } as ProfileEntry;
              if (section === "experience") {
                setEntries([...entries, { ...base, title: "", company: "" }]);
              } else if (section === "education") {
                setEntries([...entries, { ...base, degree: "", institution: "" }]);
              } else if (section === "projects") {
                setEntries([...entries, { ...base, name: "" }]);
              } else {
                setEntries([...entries, { ...base, name: "" }]);
              }
            }}
            onRemove={(i) => setEntries(entries.filter((_, j) => j !== i))}
          />

          <div style={{ display: "flex", gap: 8, marginTop: 12, alignItems: "center" }}>
            <button
              className="btn btn-primary"
              disabled={saving || !draft}
              onClick={submit}
            >
              {saving ? "Guardando…" : "Guardar cambios"}
            </button>
          </div>
          {saveError && (
            <div className="alert-error" style={{ marginTop: 8 }}>
              {saveError}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function LanguageManager({
  languages,
  catalogs,
  onChange,
}: {
  languages: LanguageEntry[];
  catalogs: Catalogs | null;
  onChange: (next: LanguageEntry[]) => void;
}) {
  const patch = (i: number, p: Partial<LanguageEntry>) =>
    onChange(languages.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const levels = catalogs?.language_levels ?? [];
  return (
    <div>
      {languages.map((lang, i) => (
        <div
          key={lang.id || i}
          style={{
            border: "1px solid var(--border)",
            borderRadius: 8,
            padding: 10,
            marginBottom: 8,
          }}
        >
          <div className="form-grid">
            <div className="field">
              <label>Idioma</label>
              {catalogs ? (
                <select
                  className="select"
                  value={lang.language ?? ""}
                  onChange={(e) =>
                    patch(i, {
                      language: e.target.value || null,
                      language_label:
                        catalogs.languages.find((l) => l.id === e.target.value)
                          ?.label ?? "",
                    })
                  }
                >
                  <option value="">—</option>
                  {catalogs.languages.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label}
                    </option>
                  ))}
                </select>
              ) : (
                <select className="select" disabled title="Cargando catálogos…">
                  <option>Cargando catálogos…</option>
                </select>
              )}
            </div>
            <div className="field">
              <label>Academia / institución</label>
              <input
                className="input"
                value={lang.academy ?? ""}
                onChange={(e) => patch(i, { academy: e.target.value })}
              />
            </div>
          </div>
          <div className="form-grid">
            {(
              [
                ["level", "Nivel general"],
                ["listening", "Listening"],
                ["reading", "Reading"],
                ["writing", "Writing"],
                ["speaking", "Speaking"],
              ] as Array<[keyof LanguageEntry, string]>
            ).map(([key, label]) => (
              <div className="field" key={key}>
                <label>{label}</label>
                <select
                  className="select"
                  value={(lang[key] as string | null) ?? ""}
                  onChange={(e) =>
                    patch(i, { [key]: e.target.value || null } as Partial<LanguageEntry>)
                  }
                >
                  <option value="">—</option>
                  {levels.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
            ))}
            <div className="field">
              <label>&nbsp;</label>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => onChange(languages.filter((_, j) => j !== i))}
              >
                Quitar idioma
              </button>
            </div>
          </div>
        </div>
      ))}
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        onClick={() =>
          onChange([
            ...languages,
            {
              id: `lang-${Date.now()}`,
              language: null,
              language_label: "",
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
        + Agregar idioma
      </button>
    </div>
  );
}

function CityAutocomplete({
  value,
  catalogs,
  onChange,
}: {
  value: CityRef | null | undefined;
  catalogs: Catalogs | null;
  onChange: (next: CityRef | null) => void;
}) {
  if (!catalogs) {
    return (
      <input
        className="input"
        value={value?.label ?? ""}
        disabled
        placeholder="Cargando catálogos…"
        title="Espera a que carguen los catálogos para elegir sin errores"
      />
    );
  }
  const options = (catalogs.cities ?? []).map((c) => ({
    id: c.id,
    label: c.label,
    hint: c.country,
  }));
  return (
    <Autocomplete
      value={value?.id ?? ""}
      onChange={(id) => {
        const found = catalogs.cities.find((c) => c.id === id);
        onChange(
          found
            ? { id: found.id, label: found.label, country: found.country }
            : null,
        );
      }}
      options={options}
      placeholder="Escribe para buscar ciudad…"
    />
  );
}

function ExperienceFields({
  entry,
  catalogs,
  onPatch,
  readOnly = false,
}: {
  entry: ProfileEntry;
  catalogs: Catalogs | null;
  onPatch: (p: Partial<ProfileEntry>) => void;
  readOnly?: boolean;
}) {
  const titleItem = catalogs
    ? resolveOptionId(entry.title, catalogs.professional_titles)
    : null;
  return (
    <div className="form-grid">
      <div className="field">
        <label>Empresa {readOnly && "(desde Perfil Simple)"}</label>
        <input
          className="input"
          value={entry.company ?? ""}
          onChange={(e) => !readOnly && onPatch({ company: e.target.value })}
          disabled={readOnly}
        />
      </div>
      <div className="field">
        <label>Cargo {readOnly && "(desde Perfil Simple)"}</label>
        {catalogs ? (
          <Autocomplete
            value={titleItem ?? ""}
            onChange={(id) =>
              !readOnly &&
              onPatch({
                title:
                  catalogs.professional_titles.find((t) => t.id === id)
                    ?.label ?? entry.title,
              })
            }
            options={catalogs.professional_titles.map((t) => ({
              id: t.id,
              label: t.label,
            }))}
            allowCustom
            customLabel="Otro (texto libre)"
            placeholder="Escribe para buscar cargo…"
            disabled={readOnly}
          />
        ) : (
          <input
            className="input"
            value={entry.title ?? ""}
            disabled
            placeholder="Cargando catálogos…"
          />
        )}
      </div>
      <div className="field">
        <label>Fecha de inicio {readOnly && "(desde Perfil Simple)"}</label>
        <DateInput
          month
          value={entry.start_date ?? null}
          onChange={(v) => !readOnly && onPatch({ start_date: v })}
          disabled={readOnly}
        />
      </div>
      <div className="field">
        <label>Fecha de finalización {readOnly && "(desde Perfil Simple)"}</label>
        <DateInput
          month
          value={entry.is_current ? null : (entry.end_date ?? null)}
          onChange={(v) => !readOnly && onPatch({ end_date: v })}
          disabled={readOnly}
        />
      </div>
      <div className="field">
        <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <input
            type="checkbox"
            checked={!!entry.is_current}
            onChange={(e) =>
              !readOnly &&
              onPatch({
                is_current: e.target.checked,
                end_date: e.target.checked ? null : entry.end_date,
              })
            }
            disabled={readOnly}
          />
          Actualmente trabajo aquí
        </label>
      </div>
      {readOnly ? (
        <>
          <div className="field">
            <label>Modalidad (desde Perfil Simple)</label>
            <input className="input" value={entry.modality ? (catalogs?.modalities?.find(m => m.id === entry.modality)?.label || entry.modality) : "—"} disabled />
          </div>
          <div className="field">
            <label>Ciudad (desde Perfil Simple)</label>
            <input className="input" value={entry.city?.label || "—"} disabled />
          </div>
          <div className="field">
            <label>Tipo de contrato (desde Perfil Simple)</label>
            <input className="input" value={entry.contract_type || "—"} disabled />
          </div>
          <div className="field" style={{ gridColumn: "1 / -1" }}>
            <label>Descripción general (desde Perfil Simple)</label>
            <textarea className="textarea" value={entry.description ?? ""} disabled rows={3} />
          </div>
        </>
      ) : (
        <>
          <div className="field">
            <label>Modalidad</label>
            <select
              className="select"
              value={entry.modality ?? ""}
              onChange={(e) => onPatch({ modality: e.target.value || null })}
            >
              <option value="">—</option>
              {(catalogs?.modalities ?? MODALITY_FALLBACK).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Ciudad</label>
            <CityAutocomplete value={entry.city} catalogs={catalogs} onChange={(city) => onPatch({ city })} />
          </div>
          <div className="field">
            <label>Tipo de contrato</label>
            <select
              className="select"
              value={entry.contract_type ?? ""}
              onChange={(e) => onPatch({ contract_type: e.target.value || null })}
            >
              <option value="">—</option>
              {(catalogs?.contract_types ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field" style={{ gridColumn: "1 / -1" }}>
            <label>Descripción general</label>
            <textarea
              className="textarea"
              value={entry.description ?? ""}
              onChange={(e) => onPatch({ description: e.target.value })}
            />
          </div>
        </>
      )}
    </div>
  );
}

function EducationFields({
  entry,
  catalogs,
  onPatch,
  readOnly = false,
}: {
  entry: ProfileEntry;
  catalogs: Catalogs | null;
  onPatch: (p: Partial<ProfileEntry>) => void;
  readOnly?: boolean;
}) {
  return (
    <div className="form-grid">
      {readOnly ? (
        <>
          <div className="field">
            <label>Institución (desde Perfil Simple)</label>
            <input className="input" value={entry.institution ?? entry.company ?? ""} disabled />
          </div>
          <div className="field">
            <label>Título / programa (desde Perfil Simple)</label>
            <input className="input" value={entry.degree ?? entry.title ?? ""} disabled />
          </div>
          <div className="field">
            <label>Nivel educativo (desde Perfil Simple)</label>
            <input className="input" value={entry.level ? (catalogs?.education_levels?.find(l => l.id === entry.level)?.label || entry.level) : "—"} disabled />
          </div>
          <div className="field">
            <label>Estado (desde Perfil Simple)</label>
            <input className="input" value={entry.status ? (catalogs?.entry_status?.find(s => s.id === entry.status)?.label || entry.status) : "—"} disabled />
          </div>
          <div className="field">
            <label>Fecha de inicio (desde Perfil Simple)</label>
            <input className="input" value={entry.start_date ? entry.start_date.slice(0, 7) : "—"} disabled />
          </div>
          <div className="field">
            <label>Fecha de finalización (desde Perfil Simple)</label>
            <input className="input" value={entry.end_date ? entry.end_date.slice(0, 7) : "—"} disabled />
          </div>
          <div className="field" style={{ gridColumn: "1 / -1" }}>
            <label>Descripción (desde Perfil Simple)</label>
            <textarea className="textarea" value={entry.description ?? ""} disabled rows={3} />
          </div>
        </>
      ) : (
        <>
          <div className="field">
            <label>Institución</label>
            <input
              className="input"
              value={entry.institution ?? entry.company ?? ""}
              onChange={(e) => onPatch({ institution: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Título / programa</label>
            <input
              className="input"
              value={entry.degree ?? entry.title ?? ""}
              onChange={(e) => onPatch({ degree: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Nivel educativo</label>
            <select
              className="select"
              value={entry.level ?? ""}
              onChange={(e) => onPatch({ level: e.target.value || null })}
            >
              <option value="">—</option>
              {((catalogs?.education_levels ?? ENTRY_STATUS_FALLBACK) as CatalogItem[]).map(
                (l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ),
              )}
            </select>
          </div>
          <div className="field">
            <label>Estado</label>
            <select
              className="select"
              value={entry.status ?? ""}
              onChange={(e) => onPatch({ status: e.target.value || null })}
            >
              <option value="">—</option>
              {(catalogs?.entry_status ?? ENTRY_STATUS_FALLBACK).map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Fecha de inicio</label>
            <DateInput
              month
              value={entry.start_date ?? null}
              onChange={(v) => onPatch({ start_date: v })}
            />
          </div>
          <div className="field">
            <label>Fecha de finalización</label>
            <DateInput
              month
              value={entry.end_date ?? null}
              onChange={(v) => onPatch({ end_date: v })}
            />
          </div>
          <div className="field" style={{ gridColumn: "1 / -1" }}>
            <label>Descripción</label>
            <textarea
              className="textarea"
              value={entry.description ?? ""}
              onChange={(e) => onPatch({ description: e.target.value })}
            />
          </div>
        </>
      )}
    </div>
  );
}

function ProjectFields({
  entry,
  onPatch,
}: {
  entry: ProfileEntry;
  onPatch: (p: Partial<ProfileEntry>) => void;
}) {
  return (
    <div className="form-grid">
      <div className="field">
        <label>Nombre</label>
        <input
          className="input"
          value={entry.name ?? entry.title ?? ""}
          onChange={(e) => onPatch({ name: e.target.value })}
        />
      </div>
      <div className="field">
        <label>URL</label>
        <input
          className="input"
          value={entry.url ?? ""}
          onChange={(e) => onPatch({ url: e.target.value })}
          placeholder="https://…"
        />
      </div>
      <div className="field">
        <label>Repositorio</label>
        <input
          className="input"
          value={entry.repo ?? ""}
          onChange={(e) => onPatch({ repo: e.target.value })}
          placeholder="https://github.com/…"
        />
      </div>
      <div className="field">
        <label>Tecnologías</label>
        <TagInput
          value={entry.technologies ?? []}
          onChange={(next) => onPatch({ technologies: next })}
          suggestions={SKILLS}
          placeholder="Escribe y presiona Enter"
        />
      </div>
      <div className="field">
        <label>Fecha de inicio</label>
        <DateInput
          month
          value={entry.start_date ?? null}
          onChange={(v) => onPatch({ start_date: v })}
        />
      </div>
      <div className="field">
        <label>Fecha de finalización</label>
        <DateInput
          month
          value={entry.end_date ?? null}
          onChange={(v) => onPatch({ end_date: v })}
        />
      </div>
      <div className="field" style={{ gridColumn: "1 / -1" }}>
        <label>Descripción</label>
        <textarea
          className="textarea"
          value={entry.description ?? ""}
          onChange={(e) => onPatch({ description: e.target.value })}
        />
      </div>
    </div>
  );
}

function CertificationFields({
  entry,
  onPatch,
}: {
  entry: ProfileEntry;
  onPatch: (p: Partial<ProfileEntry>) => void;
}) {
  return (
    <div className="form-grid">
      <div className="field">
        <label>Nombre</label>
        <input
          className="input"
          value={entry.name ?? entry.title ?? ""}
          onChange={(e) => onPatch({ name: e.target.value })}
        />
      </div>
      <div className="field">
        <label>Institución</label>
        <input
          className="input"
          value={entry.institution ?? ""}
          onChange={(e) => onPatch({ institution: e.target.value })}
        />
      </div>
      <div className="field">
        <label>Fecha de obtención</label>
        <DateInput
          value={entry.issued_date ?? null}
          onChange={(v) => onPatch({ issued_date: v })}
        />
      </div>
      <div className="field">
        <label>Fecha de vencimiento (opcional)</label>
        <DateInput
          value={entry.expiry_date ?? null}
          onChange={(e) => onPatch({ expiry_date: e })}
        />
      </div>
      <div className="field">
        <label>ID / credencial (opcional)</label>
        <input
          className="input"
          value={entry.credential_id ?? ""}
          onChange={(e) => onPatch({ credential_id: e.target.value })}
        />
      </div>
      <div className="field">
        <label>URL de credencial (opcional)</label>
        <input
          className="input"
          value={entry.credential_url ?? ""}
          onChange={(e) => onPatch({ credential_url: e.target.value })}
          placeholder="https://…"
        />
      </div>
      <div className="field" style={{ gridColumn: "1 / -1" }}>
        <label>Descripción</label>
        <textarea
          className="textarea"
          value={entry.description ?? ""}
          onChange={(e) => onPatch({ description: e.target.value })}
        />
      </div>
    </div>
  );
}

function EntrySkills({
  entry,
  onPatch,
}: {
  entry: ProfileEntry;
  onPatch: (p: Partial<ProfileEntry>) => void;
}) {
  return (
    <div className="form-grid" style={{ marginTop: 8 }}>
      <div className="field">
        <label>Skills técnicas</label>
        <TagInput
          value={entry.technical_skills ?? []}
          onChange={(next) => onPatch({ technical_skills: next })}
          suggestions={SKILLS}
          placeholder="Escribe y presiona Enter"
        />
      </div>
      <div className="field">
        <label>Skills blandas</label>
        <TagInput
          value={entry.soft_skills ?? []}
          onChange={(next) => onPatch({ soft_skills: next })}
          suggestions={SOFT_SKILLS_FALLBACK}
          placeholder="Escribe y presiona Enter"
        />
      </div>
    </div>
  );
}

function EntryPerspectives({
  entry,
  onPatch,
}: {
  entry: ProfileEntry;
  onPatch: (p: Partial<ProfileEntry>) => void;
}) {
  const perspectives = entry.perspectives ?? [];
  const patchOne = (
    k: number,
    p: Partial<import("../../types/profile").Perspective>,
  ) =>
    onPatch({
      perspectives: perspectives.map((prev, j) =>
        j === k ? { ...prev, ...p } : prev,
      ),
    });
  return (
    <div style={{ marginTop: 8 }}>
      <h4 style={{ margin: "8px 0" }}>
        Enfoques ({perspectives.length})
      </h4>
      <p className="card-sub">
        Distintas formas de presentar estos mismos hechos según la vacante.
        Solo se selecciona y reorganiza; nunca se inventa.
      </p>
      {perspectives.map((p, k) => (
        <div
          key={k}
          style={{
            background: "var(--surface-2)",
            borderRadius: 8,
            padding: 10,
            marginBottom: 8,
          }}
        >
          <div className="form-grid">
            <div className="field">
              <label>Nombre del enfoque</label>
              <input
                className="input"
                value={p.label}
                onChange={(e) => patchOne(k, { label: e.target.value })}
                placeholder="Data Analytics"
              />
            </div>
            <div className="field">
              <label>Roles afines</label>
              <TagInput
                value={p.roles ?? []}
                onChange={(next) => patchOne(k, { roles: next })}
                suggestions={TITLE_CATEGORY_SUGGESTIONS}
                placeholder="Escribe y presiona Enter"
              />
            </div>
          </div>
          <div className="field">
            <label>Descripción (solo hechos reales)</label>
            <textarea
              className="textarea"
              value={p.description}
              onChange={(e) => patchOne(k, { description: e.target.value })}
            />
          </div>
          <div className="form-grid">
            <div className="field">
              <label>Habilidades</label>
              <TagInput
                value={p.skills ?? []}
                onChange={(next) => patchOne(k, { skills: next })}
                suggestions={SKILLS}
                placeholder="Escribe y presiona Enter"
              />
            </div>
            <div className="field">
              <label>Herramientas</label>
              <TagInput
                value={p.tools ?? []}
                onChange={(next) => patchOne(k, { tools: next })}
                suggestions={SKILLS}
                placeholder="Escribe y presiona Enter"
              />
            </div>
            <div className="field">
              <label>Sectores</label>
              <TagInput
                value={p.domains ?? []}
                onChange={(next) => patchOne(k, { domains: next })}
                suggestions={DOMAIN_SUGGESTIONS}
                placeholder="Escribe y presiona Enter"
              />
            </div>
            <div className="field">
              <label>&nbsp;</label>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() =>
                  onPatch({
                    perspectives: perspectives.filter((_, j) => j !== k),
                  })
                }
              >
                Quitar enfoque
              </button>
            </div>
          </div>
        </div>
      ))}
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        onClick={() =>
          onPatch({
            perspectives: [
              ...perspectives,
              {
                id: "",
                label: "",
                description: "",
                skills: [],
                tools: [],
                domains: [],
                roles: [],
              },
            ],
          })
        }
      >
        + Agregar enfoque
      </button>
    </div>
  );
}

function EntrySection({
  entries,
  section,
  catalogs,
  onPatch,
  onAdd,
  onRemove,
}: {
  entries: ProfileEntry[];
  section: "experience" | "education" | "projects" | "certifications";
  catalogs: Catalogs | null;
  onPatch: (i: number, patch: Partial<ProfileEntry>) => void;
  onAdd: () => void;
  onRemove: (i: number) => void;
}) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div>
      {entries.length === 0 && (
        <p className="card-sub">
          Sin entradas en esta sección.
        </p>
      )}
      {entries.map((entry, i) => {
        const title =
          entry.title || entry.name || entry.degree || `Entrada ${i + 1}`;
        const org = entry.company || entry.institution || "";
        const dates = [entry.start_date, entry.end_date]
          .filter(Boolean)
          .join(" a ");
        return (
          <EntryCard
            key={i}
            title={title}
            subtitle={[org, dates || (entry.period ?? "").replace(/\s*--\s*/, " a ")].filter(Boolean).join(" · ")}
            badge={`${(entry.perspectives ?? []).length} enfoques`}
            onRemove={() => onRemove(i)}
            defaultOpen={open === i}
          >
            <div onClick={() => setOpen(i)}>
              {section === "experience" && (
                <ExperienceFields
                  entry={entry}
                  catalogs={catalogs}
                  onPatch={(p) => onPatch(i, p)}
                />
              )}
              {section === "education" && (
                <EducationFields
                  entry={entry}
                  catalogs={catalogs}
                  onPatch={(p) => onPatch(i, p)}
                />
              )}
              {section === "projects" && (
                <ProjectFields entry={entry} onPatch={(p) => onPatch(i, p)} />
              )}
              {section === "certifications" && (
                <CertificationFields
                  entry={entry}
                  onPatch={(p) => onPatch(i, p)}
                />
              )}
              <EntrySkills
                entry={entry}
                onPatch={(p) => onPatch(i, p)}
              />
              <EntryPerspectives
                entry={entry}
                onPatch={(p) => onPatch(i, p)}
              />
            </div>
          </EntryCard>
        );
      })}
      <button type="button" className="btn btn-ghost btn-sm" onClick={onAdd}>
        + Agregar entrada
      </button>
    </div>
  );
}