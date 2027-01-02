import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Search, Square } from "lucide-react";
import { useData } from "../../hooks/useData";
import { errorText } from "../../services/api";
import { sourceName } from "../../services/offers";
import { fetchCatalogs, fetchProfile } from "../../services/profile";
import {
  fetchSearchProfiles,
  fetchSources,
} from "../../services/searchProfiles";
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

  const searches = useData("searches", fetchSearchProfiles);
  const profile = useData("profile-title", fetchProfile);
  // Para no empezar en blanco: tu cargo y lo que ya buscas en automático.
  const ideas = [
    ...new Map(
      [
        profile.data?.title,
        ...(profile.data?.target_roles ?? []),
        ...(searches.data ?? []).map((s) => s.title),
      ]
        .filter((t): t is string => !!t)
        .map((t) => [t.toLowerCase(), t] as const),
    ).values(),
  ].slice(0, 6);

  const run = async (text = q) => {
    const term = text.trim();
    if (term.length < 2) return setError("Escribe el cargo que buscas.");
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
            q: term,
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
        if (portals.length === 1)
          setError(errorText(e).replace(portal, sourceName(portal)));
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
        <div className="field">
          <span className="field-label">Cargo o palabra clave</span>
          <SuggestInput
            value={q}
            onChange={setQ}
            options={
              catalogs.data?.professional_titles.map((t) => t.label) ?? TITLES
            }
            title="Cargo o palabra clave"
            placeholder="Ej.: auxiliar contable"
          />
        </div>
        <div className="field">
          <span className="field-label">Ciudad</span>
          <SuggestInput
            value={city}
            onChange={setCity}
            options={
              catalogs.data?.cities.map((c) => c.label) ?? COLOMBIAN_CITIES
            }
            title="Ciudad"
            placeholder="Todo el país"
          />
        </div>
        <div className="field">
          <span className="field-label">Portal</span>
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
        </div>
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
      {state === "idle" && ideas.length > 0 && (
        <div className="ideas">
          <h2>Empieza con uno de estos</h2>
          <div className="chips-row">
            {ideas.map((idea) => (
              <button
                key={idea}
                type="button"
                className="pick"
                onClick={() => {
                  setQ(idea);
                  void run(idea);
                }}
              >
                <Search size={14} /> {idea}
              </button>
            ))}
          </div>
        </div>
      )}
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
