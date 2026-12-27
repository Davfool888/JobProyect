import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Search, Square } from "lucide-react";
import { useData } from "../../hooks/useData";
import { errorText } from "../../services/api";
import { sourceName } from "../../services/offers";
import { fetchCatalogs } from "../../services/profile";
import { fetchSources } from "../../services/searchProfiles";
import { searchLive, type LiveOffer } from "../../services/searchStream";
import { COLOMBIAN_CITIES } from "../../utils/cities";
import { TITLES } from "../../utils/titles";
import { plural } from "../../utils/format";
import { SuggestInput } from "../forms/SuggestInput";
import { ErrorState } from "../jobs/States";

/** Una búsqueda puntual, mostrando lo que va apareciendo. */
export function LiveSearch() {
  const sources = useData("sources", fetchSources);
  const catalogs = useData("catalogs", fetchCatalogs);
  const [q, setQ] = useState("");
  const [city, setCity] = useState("");
  const [source, setSource] = useState("");
  const [offers, setOffers] = useState<LiveOffer[]>([]);
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const control = useRef<AbortController | null>(null);
  useEffect(() => () => control.current?.abort(), []);

  const run = async () => {
    if (q.trim().length < 2) return setError("Escribe el cargo que buscas.");
    const abort = new AbortController();
    control.current = abort;
    setOffers([]);
    setError(null);
    setState("busy");
    const portals = source
      ? [source]
      : (sources.data ?? ["computrabajo"]).filter((s) => s !== "indeed");
    const failed: string[] = [];
    // Uno tras otro: así no se satura ningún portal ni el servidor.
    for (const portal of portals) {
      try {
        await searchLive(
          {
            q: q.trim(),
            source: portal,
            pages: "2",
            ...(city.trim() ? { location: city.trim() } : {}),
          },
          (event) => {
            if (event.type === "jobs")
              setOffers((old) => {
                const seen = new Set(old.map((o) => o.id));
                return [...old, ...event.jobs.filter((j) => !seen.has(j.id))];
              });
            else if (event.type === "error") throw new Error(event.message);
          },
          abort.signal,
        );
      } catch (e) {
        if (abort.signal.aborted) break;
        failed.push(sourceName(portal));
        if (portals.length === 1) setError(errorText(e));
      }
    }
    if (failed.length && portals.length > 1)
      setError(`No respondió: ${failed.join(", ")}.`);
    setState("done");
  };

  return (
    <>
      <form
        className="card live-form"
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <SuggestInput
          value={q}
          onChange={setQ}
          options={
            catalogs.data?.professional_titles.map((t) => t.label) ?? TITLES
          }
          title="Cargo o palabra clave"
          placeholder="Cargo o palabra clave"
        />
        <SuggestInput
          value={city}
          onChange={setCity}
          options={
            catalogs.data?.cities.map((c) => c.label) ?? COLOMBIAN_CITIES
          }
          title="Ciudad"
          placeholder="Todo el país"
        />
        <select
          className="select"
          aria-label="Portal"
          value={source}
          onChange={(e) => setSource(e.target.value)}
        >
          <option value="">Todos los portales</option>
          {sources.data?.map((s) => (
            <option key={s} value={s}>
              {sourceName(s)}
            </option>
          ))}
        </select>
        {state === "busy" ? (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => control.current?.abort()}
          >
            <Square /> Detener
          </button>
        ) : (
          <button className="btn btn-primary">
            <Search /> Buscar
          </button>
        )}
      </form>
      {error && <ErrorState message={error} />}
      {state !== "idle" && (
        <p className="live-count" role="status">
          {state === "busy" && <span className="spinner" />}
          {offers.length === 0 && state === "done"
            ? "No aparecieron ofertas. Prueba con otra palabra."
            : plural(offers.length, "oferta encontrada", "ofertas encontradas")}
          {state === "done" && offers.length > 0 && (
            <Link className="btn btn-primary btn-sm" to="/descubrir">
              Deslizarlas
            </Link>
          )}
        </p>
      )}
      <ul className="live-list">
        {offers.map((o) => (
          <li key={o.id}>
            <Link to={`/ofertas/${o.id}`}>{o.title}</Link>
            <span>
              {[o.company, o.location, sourceName(o.source)]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
