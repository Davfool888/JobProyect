import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Pencil, Play, Plus, Radar, Trash2 } from "lucide-react";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../components/jobs/States";
import { BlockFilters } from "../components/search/BlockFilters";
import { LiveSearch } from "../components/search/LiveSearch";
import { SearchForm } from "../components/search/SearchForm";
import { Confirm, Page, Switch, Tabs } from "../components/ui";
import { useAuth } from "../hooks/useAuth";
import { useData } from "../hooks/useData";
import { useToast } from "../hooks/useToast";
import { errorText } from "../services/api";
import { sourceName } from "../services/offers";
import {
  deleteSearchProfile,
  fetchSearchProfiles,
  runSearchProfile,
  saveSearchProfile,
} from "../services/searchProfiles";
import type { SearchProfile } from "../types/searchProfile";
import { everyText, plural, timeAgo, timeUntil } from "../utils/format";

type View = "auto" | "ahora" | "filtros";

function SearchCard({
  search,
  onEdit,
  onChanged,
}: {
  search: SearchProfile;
  onEdit: () => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const { user } = useAuth();
  const [running, setRunning] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const attempt = async (work: () => Promise<void>) => {
    try {
      await work();
    } catch (error) {
      toast(errorText(error), { tone: "error" });
    }
    onChanged();
  };
  const run = async () => {
    setRunning(true);
    await attempt(async () => {
      const result = await runSearchProfile(search.id);
      toast(
        result.new > 0
          ? `${plural(result.new, "oferta nueva", "ofertas nuevas")} de “${search.name}”.`
          : `Sin ofertas nuevas de “${search.name}”.`,
      );
    });
    setRunning(false);
  };

  return (
    <article className={`card search-card${search.active ? "" : " paused"}`}>
      <header>
        <div>
          <h2>{search.name}</h2>
          <p>
            {[
              search.name !== search.title && search.title,
              search.location || "Todo el país",
              search.modality,
              everyText(search.frequency_minutes),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <Switch
          checked={search.active}
          label={search.active ? "Activa" : "En pausa"}
          onChange={(active) =>
            void attempt(async () => {
              await saveSearchProfile(search.id, { active });
            })
          }
        />
      </header>
      {search.keywords.length > 0 && (
        <div className="skill-chips">
          {search.keywords.map((k) => (
            <span className="chip chip-neutral" key={k}>
              {k}
            </span>
          ))}
        </div>
      )}
      <p className="search-meta">
        {search.last_run_at
          ? `Buscó ${timeAgo(search.last_run_at)}: ${plural(search.last_found, "oferta", "ofertas")}, ${plural(search.last_new, "nueva", "nuevas")}.`
          : "Todavía no ha buscado."}
        {search.active &&
          search.next_run_at &&
          ` ${search.last_run_at ? "Vuelve a buscar" : "Empieza"} ${timeUntil(search.next_run_at)}.`}
        <br />
        En {search.sources.map(sourceName).join(", ")}
      </p>
      {search.last_error && (
        <p className="step-error">
          En la última búsqueda no respondió:{" "}
          {search.last_error.split(", ").map(sourceName).join(", ")}.
        </p>
      )}
      <div className="row">
        <button
          className="btn btn-primary btn-sm"
          disabled={running || user?.isGuest}
          title={user?.isGuest ? "No disponible en la demostración" : undefined}
          onClick={() => void run()}
        >
          {running ? <span className="spinner" /> : <Play />}
          {running ? "Buscando…" : "Buscar ya"}
        </button>
        <Link
          className="btn btn-ghost btn-sm"
          to={`/ofertas?origen=${search.id}`}
        >
          Ver ofertas
        </Link>
        <span className="spacer" />
        <button className="icon-btn" onClick={onEdit} aria-label={`Editar ${search.name}`}>
          <Pencil size={15} />
        </button>
        <button
          className="icon-btn"
          aria-label={`Eliminar ${search.name}`}
          onClick={() => setDeleting(true)}
        >
          <Trash2 size={15} />
        </button>
      </div>
      {deleting && (
        <Confirm
          danger
          title={`¿Eliminar “${search.name}”?`}
          text="Las ofertas que ya encontró se conservan."
          action="Eliminar"
          onConfirm={() => void attempt(() => deleteSearchProfile(search.id))}
          onClose={() => setDeleting(false)}
        />
      )}
    </article>
  );
}

export function Searches() {
  const [params, setParams] = useSearchParams();
  const view = (params.get("ver") as View | null) ?? "auto";
  const list = useData("searches", fetchSearchProfiles);
  const [editing, setEditing] = useState<SearchProfile | "new" | null>(null);

  return (
    <Page
      title="Búsqueda automática"
      subtitle="Elige qué buscar, cada cuánto y qué no quieres ver."
      actions={
        view === "auto" && (
          <button className="btn btn-primary" onClick={() => setEditing("new")}>
            <Plus /> Nueva búsqueda
          </button>
        )
      }
    >
      <Tabs
        label="Secciones de búsqueda"
        value={view}
        onChange={(ver) =>
          setParams(ver === "auto" ? {} : { ver }, { replace: true })
        }
        options={[
          { id: "auto", label: "Automáticas" },
          { id: "ahora", label: "Buscar ahora" },
          { id: "filtros", label: "Bloqueos y filtros" },
        ]}
      />
      {view === "ahora" && <LiveSearch />}
      {view === "filtros" && <BlockFilters />}
      {view === "auto" && (
        <>
          {list.error && (
            <ErrorState message={list.error} onRetry={list.reload} />
          )}
          {list.loading && <LoadingState />}
          {list.data?.length === 0 && (
            <EmptyState
              icon={<Radar />}
              title="Deja que la app busque por ti"
              hint="Crea una búsqueda con tu cargo y te iremos trayendo ofertas."
              action={
                <button
                  className="btn btn-primary"
                  onClick={() => setEditing("new")}
                >
                  Crear mi primera búsqueda
                </button>
              }
            />
          )}
          <div className="search-list">
            {list.data?.map((s) => (
              <SearchCard
                key={s.id}
                search={s}
                onEdit={() => setEditing(s)}
                onChanged={list.reload}
              />
            ))}
          </div>
        </>
      )}
      {editing && (
        <SearchForm
          search={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            list.reload();
          }}
        />
      )}
    </Page>
  );
}
