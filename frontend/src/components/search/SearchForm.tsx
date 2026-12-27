import { useState } from "react";
import { SuggestInput } from "../forms/SuggestInput";
import { ChoiceChips, Sheet, Switch, TermInput } from "../ui";
import { useData } from "../../hooks/useData";
import { useToast } from "../../hooks/useToast";
import { errorText } from "../../services/api";
import { sourceName } from "../../services/offers";
import { fetchCatalogs } from "../../services/profile";
import { fetchSearchOptions } from "../../services/searchConfig";
import { fetchSources, saveSearchProfile } from "../../services/searchProfiles";
import type { SearchProfile } from "../../types/searchProfile";
import { COLOMBIAN_CITIES } from "../../utils/cities";
import { SKILLS } from "../../utils/skills";
import { TITLES } from "../../utils/titles";
import { FitFields } from "./FitFields";

const UNITS = [
  { minutes: 1, label: "minutos" },
  { minutes: 60, label: "horas" },
  { minutes: 1440, label: "días" },
];

const PREPARE: Array<[number, string]> = [
  [0, "No"],
  [60, "Desde 60 %"],
  [70, "Desde 70 %"],
  [80, "Desde 80 %"],
];

const MODALITIES: Array<[string, string]> = [
  ["", "Cualquiera"],
  ["Presencial", "Presencial"],
  ["Híbrido", "Híbrido"],
  ["Remoto", "Remoto"],
];

const NEW: Partial<SearchProfile> = {
  name: "",
  title: "",
  location: "",
  modality: "",
  keywords: [],
  sources: [],
  active: true,
  frequency_minutes: 360,
  max_age_days: 7,
  auto_prepare: 0,
  seniority: null,
  experience_years: null,
  salary_min_cop: null,
  salary_max_cop: null,
  contract_types: [],
  blocked_companies: [],
  blocked_keywords: [],
};

export function SearchForm({
  search,
  onClose,
  onSaved,
}: {
  search: SearchProfile | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState<Partial<SearchProfile>>(search ?? NEW);
  const minutes = form.frequency_minutes ?? 360;
  const [unit, setUnit] = useState(
    minutes % 1440 === 0 ? 1440 : minutes % 60 === 0 ? 60 : 1,
  );
  const [every, setEvery] = useState(String(minutes / unit));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sources = useData("sources", fetchSources);
  const options = useData("fit-options", fetchSearchOptions);
  const catalogs = useData("catalogs", fetchCatalogs);
  const set = (patch: Partial<SearchProfile>) =>
    setForm((f) => ({ ...f, ...patch }));

  const cities = catalogs.data?.cities.map((c) => c.label) ?? COLOMBIAN_CITIES;
  const chosen = form.sources ?? [];

  const submit = async () => {
    const title = form.title?.trim() ?? "";
    const frequency = Math.round(Number(every) * unit);
    if (!title) return setError("Escribe el cargo que buscas.");
    if (!(frequency >= 5 && frequency <= 10080))
      return setError("Elige un intervalo entre 5 minutos y 7 días.");
    setBusy(true);
    setError(null);
    try {
      await saveSearchProfile(search?.id ?? null, {
        name: form.name?.trim() || title,
        title,
        location: form.location?.trim() || null,
        modality: form.modality || null,
        keywords: form.keywords,
        sources: form.sources,
        active: form.active,
        frequency_minutes: frequency,
        max_age_days: form.max_age_days,
        auto_prepare: form.auto_prepare,
        seniority: form.seniority,
        experience_years: form.experience_years,
        salary_min_cop: form.salary_min_cop,
        salary_max_cop: form.salary_max_cop,
        contract_types: form.contract_types,
        blocked_companies: form.blocked_companies,
        blocked_keywords: form.blocked_keywords,
      });
      toast(search ? "Búsqueda actualizada." : "Búsqueda creada.");
      onSaved();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <Sheet
      title={search ? "Editar búsqueda" : "Nueva búsqueda automática"}
      onClose={onClose}
      footer={
        <button
          className="btn btn-primary"
          disabled={busy}
          onClick={() => void submit()}
        >
          {busy ? "Guardando…" : search ? "Guardar cambios" : "Crear búsqueda"}
        </button>
      }
    >
      {error && (
        <p className="alert-error" role="alert">
          {error}
        </p>
      )}
      <div className="field">
        <label>Cargo que buscas</label>
        <SuggestInput
          value={form.title ?? ""}
          onChange={(title) => set({ title })}
          options={
            catalogs.data?.professional_titles.map((t) => t.label) ?? TITLES
          }
          title="Cargo que buscas"
          placeholder="Analista de datos"
        />
      </div>
      <div className="field">
        <label>Ciudad</label>
        <SuggestInput
          value={form.location ?? ""}
          onChange={(location) => set({ location })}
          options={cities}
          title="Ciudad"
          placeholder="Todo el país"
        />
      </div>
      <div className="field">
        <label>Modalidad</label>
        <ChoiceChips
          label="Modalidad"
          value={form.modality ?? ""}
          options={MODALITIES}
          onChange={(modality) => set({ modality: modality ?? "" })}
        />
      </div>
      <div className="field">
        <label>Palabras clave</label>
        <TermInput
          label="Agregar palabra clave"
          values={form.keywords ?? []}
          onChange={(keywords) => set({ keywords })}
          suggestions={SKILLS}
          placeholder="Python, Power BI…"
        />
        <small className="muted">
          Se buscan junto al cargo. Enter o coma para agregar otra.
        </small>
      </div>
      <div className="field">
        <label htmlFor="every">Buscar cada</label>
        <div className="row">
          <input
            id="every"
            className="input every"
            type="number"
            min={1}
            value={every}
            onChange={(e) => setEvery(e.target.value)}
          />
          <select
            className="select"
            aria-label="Unidad de tiempo"
            value={unit}
            onChange={(e) => setUnit(Number(e.target.value))}
          >
            {UNITS.map((u) => (
              <option key={u.minutes} value={u.minutes}>
                {u.label}
              </option>
            ))}
          </select>
          <Switch
            checked={form.active ?? true}
            onChange={(active) => set({ active })}
            label="Activa"
          />
        </div>
      </div>
      <div className="field">
        <label>Preparar solas las mejores ofertas</label>
        <ChoiceChips
          label="Preparar solas las mejores ofertas"
          value={form.auto_prepare ?? 0}
          options={PREPARE}
          onChange={(auto_prepare) => set({ auto_prepare: auto_prepare ?? 0 })}
        />
        <small className="muted">
          Hasta 5 por búsqueda quedan en «Por enviar» con su PDF y sus
          respuestas. No se envía nada sin ti.
        </small>
      </div>
      <details className="more">
        <summary>Portales, fecha de publicación y nombre</summary>
        <div className="form-grid">
          <label>
            Publicadas en
            <select
              className="select"
              value={form.max_age_days ?? 0}
              onChange={(e) => set({ max_age_days: Number(e.target.value) })}
            >
              <option value={1}>el último día</option>
              <option value={3}>los últimos 3 días</option>
              <option value={7}>la última semana</option>
              <option value={14}>las últimas 2 semanas</option>
              <option value={30}>el último mes</option>
              <option value={0}>cualquier fecha</option>
            </select>
          </label>
          <label>
            Nombre de la búsqueda
            <input
              className="input"
              value={form.name ?? ""}
              onChange={(e) => set({ name: e.target.value })}
              placeholder={form.title || "Opcional"}
            />
          </label>
        </div>
        <fieldset className="checks">
          <legend>Portales (ninguno marcado = los recomendados)</legend>
          {sources.data?.map((s) => (
            <label key={s}>
              <input
                type="checkbox"
                checked={chosen.includes(s)}
                onChange={() =>
                  set({
                    sources: chosen.includes(s)
                      ? chosen.filter((x) => x !== s)
                      : [...chosen, s],
                  })
                }
              />
              {sourceName(s)}
            </label>
          ))}
        </fieldset>
      </details>
      <details className="more">
        <summary>Omitir empresas o palabras solo en esta búsqueda</summary>
        <div className="field">
          <label>Empresas</label>
          <TermInput
            label="Agregar empresa bloqueada"
            values={form.blocked_companies ?? []}
            onChange={(blocked_companies) => set({ blocked_companies })}
          />
        </div>
        <div className="field">
          <label>Palabras</label>
          <TermInput
            label="Agregar palabra bloqueada"
            values={form.blocked_keywords ?? []}
            onChange={(blocked_keywords) => set({ blocked_keywords })}
          />
        </div>
      </details>
      <details className="more">
        <summary>Nivel, experiencia, salario y contrato</summary>
        <FitFields
          value={form as SearchProfile}
          options={options.data}
          onChange={set}
          emptyLabel="Usar el filtro general"
        />
      </details>
    </Sheet>
  );
}
