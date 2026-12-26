import { useState } from "react";
import { Link } from "react-router-dom";
import { Search } from "lucide-react";
import { EmptyState } from "../components/jobs/States";
import { OfferFilterBar } from "../components/offers/OfferFilterBar";
import { OfferList } from "../components/offers/OfferList";
import { Page, Tabs } from "../components/ui";
import { useOfferFilters } from "../hooks/useOfferFilters";
import type { OfferPage, OfferView } from "../services/offers";
import { plural } from "../utils/format";

const EMPTY: Record<string, [string, string]> = {
  all: [
    "Todavía no hay ofertas aquí",
    "Aquí se reúne todo lo que encuentran tus búsquedas.",
  ],
  discarded: ["No has descartado ofertas", "Las que descartes quedan aquí."],
  blocked: [
    "No hay ofertas ocultas",
    "Las que coincidan con tus empresas y palabras bloqueadas quedan aquí.",
  ],
};

export function Offers() {
  const { filters, setFilters, active } = useOfferFilters();
  const [view, setView] = useState<OfferView>("all");
  const [page, setPage] = useState<OfferPage | null>(null);
  const [text, setText] = useState(filters.q);
  const filtered = active > 0 || !!filters.q;

  return (
    <Page
      title="Ofertas encontradas"
      subtitle={page ? plural(page.total, "oferta", "ofertas") : ""}
      actions={
        <select
          className="select"
          aria-label="Ordenar"
          value={filters.sort}
          onChange={(e) =>
            setFilters({ sort: e.target.value as "match" | "recent" })
          }
        >
          <option value="match">Mayor coincidencia</option>
          <option value="recent">Más recientes</option>
        </select>
      }
    >
      <Tabs
        label="Qué ofertas ver"
        value={view}
        onChange={setView}
        options={[
          { id: "all", label: "Todas" },
          {
            id: "discarded",
            label: "Descartadas",
            count: page?.counts.discarded ?? 0,
          },
          { id: "blocked", label: "Ocultas", count: page?.counts.blocked ?? 0 },
        ]}
      />
      <OfferFilterBar
        filters={filters}
        onChange={setFilters}
        sources={page?.sources ?? []}
      >
        <form
          className="search-box"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            setFilters({ q: text.trim() });
          }}
        >
          <Search />
          <input
            className="input"
            type="search"
            aria-label="Buscar en tus ofertas"
            placeholder="Cargo, empresa o palabra"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (!e.target.value) setFilters({ q: "" });
            }}
            onBlur={() => setFilters({ q: text.trim() })}
          />
        </form>
      </OfferFilterBar>
      <OfferList
        query={{ ...filters, view }}
        onPage={setPage}
        empty={
          filtered ? (
            <EmptyState
              title="Nada con esos filtros"
              hint="Prueba con otra palabra o con filtros más amplios."
            />
          ) : (
            <EmptyState
              title={EMPTY[view][0]}
              hint={EMPTY[view][1]}
              action={
                view === "all" && (
                  <Link className="btn btn-primary" to="/busquedas">
                    Crear una búsqueda
                  </Link>
                )
              }
            />
          )
        }
      />
    </Page>
  );
}
