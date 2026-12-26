import type { ReactNode } from "react";
import type { OfferFilters } from "../../hooks/useOfferFilters";
import { useData } from "../../hooks/useData";
import { sourceName } from "../../services/offers";
import { fetchSearchProfiles } from "../../services/searchProfiles";

export function OfferFilterBar({
  filters,
  onChange,
  sources,
  children,
}: {
  filters: OfferFilters;
  onChange: (patch: Partial<OfferFilters>) => void;
  sources: string[];
  children?: ReactNode;
}) {
  const searches = useData("searches", fetchSearchProfiles);
  return (
    <div className="filters">
      {children}
      <select
        className="select"
        aria-label="De qué búsqueda viene"
        value={filters.search_id}
        onChange={(e) => onChange({ search_id: e.target.value })}
      >
        <option value="">Todas las búsquedas</option>
        <option value="auto">Solo las automáticas</option>
        <option value="manual">Solo las que busqué yo</option>
        {searches.data?.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      <select
        className="select"
        aria-label="Portal"
        value={filters.source}
        onChange={(e) => onChange({ source: e.target.value })}
      >
        <option value="">Todos los portales</option>
        {sources.map((s) => (
          <option key={s} value={s}>
            {sourceName(s)}
          </option>
        ))}
      </select>
      <select
        className="select"
        aria-label="Coincidencia mínima"
        value={filters.min_match}
        onChange={(e) => onChange({ min_match: Number(e.target.value) })}
      >
        <option value={0}>Cualquier coincidencia</option>
        {[50, 60, 70, 80].map((n) => (
          <option key={n} value={n}>
            {n} % o más
          </option>
        ))}
      </select>
      <select
        className="select"
        aria-label="Fecha de publicación"
        value={filters.max_age_days}
        onChange={(e) => onChange({ max_age_days: Number(e.target.value) })}
      >
        <option value={0}>Cualquier fecha</option>
        <option value={1}>Último día</option>
        <option value={3}>Últimos 3 días</option>
        <option value={7}>Última semana</option>
        <option value={30}>Último mes</option>
      </select>
    </div>
  );
}
