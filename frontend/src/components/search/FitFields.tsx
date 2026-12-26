import type { FitConfig, FitOptions } from "../../services/searchConfig";

const num = (value: string) => (value === "" ? null : Number(value));

/** Nivel, experiencia, salario y contrato. Solo descartan ofertas que
 * digan algo distinto; las que no traen el dato pasan. */
export function FitFields({
  value,
  options,
  onChange,
  emptyLabel = "Sin filtro",
}: {
  value: FitConfig;
  options: FitOptions | null;
  onChange: (patch: Partial<FitConfig>) => void;
  emptyLabel?: string;
}) {
  const contracts = value.contract_types ?? [];
  return (
    <div className="form-grid">
      <label>
        Nivel del cargo
        <select
          className="select"
          value={value.seniority ?? ""}
          onChange={(e) => onChange({ seniority: e.target.value || null })}
        >
          <option value="">{emptyLabel}</option>
          {options?.seniority_levels.map((l) => (
            <option key={l.id} value={l.id}>
              {l.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Tu experiencia
        <select
          className="select"
          value={value.experience_years ?? ""}
          onChange={(e) => onChange({ experience_years: num(e.target.value) })}
        >
          <option value="">{emptyLabel}</option>
          {options?.experience_buckets.map((b) => (
            <option key={b.years} value={b.years}>
              {b.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Salario mínimo
        <select
          className="select"
          value={value.salary_min_cop ?? ""}
          onChange={(e) => onChange({ salary_min_cop: num(e.target.value) })}
        >
          <option value="">{emptyLabel}</option>
          {options?.salary_min_options.map((b) => (
            <option key={b.min_cop} value={b.min_cop}>
              {b.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Salario máximo
        <select
          className="select"
          value={value.salary_max_cop ?? ""}
          onChange={(e) => onChange({ salary_max_cop: num(e.target.value) })}
        >
          <option value="">{emptyLabel}</option>
          {options?.salary_max_options.map((b) => (
            <option key={b.max_cop} value={b.max_cop}>
              {b.label}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="checks span-2">
        <legend>Contratos que aceptas (ninguno marcado = todos)</legend>
        {options?.contract_types.map((c) => (
          <label key={c.id}>
            <input
              type="checkbox"
              checked={contracts.includes(c.id)}
              onChange={() =>
                onChange({
                  contract_types: contracts.includes(c.id)
                    ? contracts.filter((x) => x !== c.id)
                    : [...contracts, c.id],
                })
              }
            />
            {c.label}
          </label>
        ))}
      </fieldset>
    </div>
  );
}
