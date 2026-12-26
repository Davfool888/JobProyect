import { ErrorState, LoadingState } from "../jobs/States";
import { Switch, TermInput } from "../ui";
import { useData } from "../../hooks/useData";
import { useToast } from "../../hooks/useToast";
import { errorText } from "../../services/api";
import {
  fetchSearchConfig,
  fetchSearchOptions,
  updateSearchConfig,
  type SearchConfig,
} from "../../services/searchConfig";
import { FitFields } from "./FitFields";

/** Lo que no debe aparecer en ninguna búsqueda. Se guarda al instante. */
export function BlockFilters() {
  const toast = useToast();
  const config = useData("search-config", fetchSearchConfig);
  const options = useData("fit-options", fetchSearchOptions);
  if (config.error)
    return <ErrorState message={config.error} onRetry={config.reload} />;
  if (!config.data) return <LoadingState />;
  const value = config.data;

  const save = async (patch: Partial<SearchConfig>) => {
    config.setData({ ...value, ...patch });
    try {
      config.setData(await updateSearchConfig(patch));
      toast("Filtros guardados.");
    } catch (error) {
      config.setData(value);
      toast(errorText(error), { tone: "error" });
    }
  };

  return (
    <>
      <section className="card">
        <h2 className="card-title">No quiero ver</h2>
        <p className="card-sub">
          Se aplica a todas tus búsquedas y también a lo que ya se encontró.
        </p>
        <div className="grid-2">
          <div className="field">
            <label>Empresas bloqueadas</label>
            <TermInput
              label="Bloquear una empresa"
              placeholder="Nombre de la empresa"
              values={value.blocked_companies}
              onChange={(blocked_companies) => void save({ blocked_companies })}
            />
          </div>
          <div className="field">
            <label>Palabras bloqueadas</label>
            <TermInput
              label="Bloquear una palabra"
              placeholder="call center, comisiones…"
              values={value.blocked_keywords}
              onChange={(blocked_keywords) => void save({ blocked_keywords })}
            />
          </div>
        </div>
        <Switch
          checked={value.blocked_in_description}
          onChange={(blocked_in_description) =>
            void save({ blocked_in_description })
          }
          label="Buscar esas palabras también dentro de la descripción"
        />
      </section>
      <section className="card">
        <h2 className="card-title">Filtro general</h2>
        <p className="card-sub">
          Descarta al buscar las ofertas que digan algo distinto. Si la oferta
          no trae el dato, igual te la mostramos.
        </p>
        <FitFields
          value={value}
          options={options.data}
          onChange={(patch) => void save(patch)}
        />
      </section>
    </>
  );
}
