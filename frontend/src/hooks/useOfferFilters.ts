import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";

export interface OfferFilters {
  q: string;
  source: string;
  search_id: string;
  min_match: number;
  max_age_days: number;
  sort: "match" | "recent";
}

/** Filtros en la dirección: sobreviven a recargar y a volver atrás. */
export function useOfferFilters() {
  const [params, setParams] = useSearchParams();
  const filters = useMemo<OfferFilters>(
    () => ({
      q: params.get("q") ?? "",
      source: params.get("portal") ?? "",
      search_id: params.get("origen") ?? "",
      min_match: Number(params.get("min")) || 0,
      max_age_days: Number(params.get("dias")) || 0,
      sort: params.get("orden") === "recientes" ? "recent" : "match",
    }),
    [params],
  );
  const setFilters = useCallback(
    (patch: Partial<OfferFilters>) => {
      setParams(
        (old) => {
          const next = new URLSearchParams(old);
          const put = (key: string, value: unknown) =>
            value ? next.set(key, String(value)) : next.delete(key);
          if (patch.q !== undefined) put("q", patch.q);
          if (patch.source !== undefined) put("portal", patch.source);
          if (patch.search_id !== undefined) put("origen", patch.search_id);
          if (patch.min_match !== undefined) put("min", patch.min_match);
          if (patch.max_age_days !== undefined)
            put("dias", patch.max_age_days);
          if (patch.sort)
            put("orden", patch.sort === "recent" ? "recientes" : "");
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );
  const active =
    Number(!!filters.source) +
    Number(!!filters.search_id) +
    Number(filters.min_match > 0) +
    Number(filters.max_age_days > 0);
  return { filters, setFilters, active };
}
