import { Link } from "react-router-dom";
import { ArrowRight, Check, Layers, Radar } from "lucide-react";
import { ErrorState, LoadingState } from "../components/jobs/States";
import { OfferRow } from "../components/offers/OfferRow";
import { CountUp, Match, Page } from "../components/ui";
import { useAuth } from "../hooks/useAuth";
import { useData } from "../hooks/useData";
import { fetchSummary } from "../services/offers";
import { fetchSearchProfiles } from "../services/searchProfiles";
import { plural, timeAgo, timeUntil } from "../utils/format";

export function Home() {
  const { name } = useAuth();
  const { data, error, reload } = useData("summary", fetchSummary);
  const searches = useData("searches", fetchSearchProfiles);
  const active = searches.data?.filter((s) => s.active) ?? [];
  const next = active
    .filter((s) => s.next_run_at)
    .sort((a, b) => (a.next_run_at! < b.next_run_at! ? -1 : 1))[0];
  const lastRun = searches.data
    ?.map((s) => s.last_run_at)
    .filter(Boolean)
    .sort()
    .at(-1);
  const first = name.split(" ")[0];

  if (error)
    return (
      <Page title="Inicio">
        <ErrorState message={error} onRetry={reload} />
      </Page>
    );
  if (!data)
    return (
      <Page title="Inicio">
        <LoadingState label="Preparando tu resumen…" />
      </Page>
    );

  const started = data.applications_sent + data.applications_to_send > 0;
  const steps = [
    {
      done: data.has_profile,
      to: "/perfil",
      title: "Completa tu perfil",
      hint: "Súbelo desde tu hoja de vida en PDF.",
    },
    {
      done: !!searches.data?.length,
      to: "/busquedas",
      title: "Crea una búsqueda automática",
      hint: "Elige cargo, palabras clave y cada cuánto buscar.",
    },
    {
      done: started,
      to: "/descubrir",
      title: "Desliza tus primeras ofertas",
      hint: "A la derecha te postulas, a la izquierda descartas.",
    },
  ];
  const best = data.top[0];
  const setup = searches.data !== null && steps.some((s) => !s.done);

  return (
    <Page title={first ? `Hola, ${first}` : "Inicio"}>
      {setup && (
        <ol className="setup">
          {steps.map((step, i) => (
            <li key={step.to} className={step.done ? "done" : ""}>
              <Link to={step.to}>
                <span className="setup-n">
                  {step.done ? <Check size={15} /> : i + 1}
                </span>
                <span>
                  <strong>{step.title}</strong>
                  <small>{step.hint}</small>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}

      <section className="hero">
        {data.deck_total > 0 ? (
          <>
            <div className="hero-text">
              <p className="hero-n">
                <CountUp value={data.deck_total} />
              </p>
              <p>
                {data.deck_total === 1
                  ? "oferta del último mes por revisar"
                  : "ofertas del último mes por revisar"}
              </p>
              <Link className="btn btn-hero" to="/descubrir?dias=30">
                <Layers /> Empezar a deslizar
              </Link>
            </div>
            {best && (
              <Link className="hero-deck" to={`/ofertas/${best.id}`}>
                <span className="hero-card">
                  <Match score={best.match_score} size={54} />
                  <strong>{best.title}</strong>
                  <small>
                    {[best.company, best.location].filter(Boolean).join(" · ")}
                  </small>
                  <span className="skill-chips">
                    {best.matched_skills.slice(0, 3).map((s) => (
                      <span className="chip" key={s}>
                        <Check size={11} /> {s}
                      </span>
                    ))}
                  </span>
                </span>
              </Link>
            )}
          </>
        ) : (
          <>
            <div>
              <h2>No tienes ofertas recientes por revisar</h2>
              <p>
                Busca ahora, o{" "}
                <Link to="/descubrir">revisa las anteriores</Link>.
              </p>
            </div>
            <Link className="btn btn-hero" to="/busquedas?ver=ahora">
              <Radar /> Buscar ofertas
            </Link>
          </>
        )}
      </section>

      <div className="stats">
        <Link
          to="/postulaciones"
          className={data.applications_to_send > 0 ? "todo" : undefined}
        >
          <strong>
            <CountUp value={data.applications_to_send} />
          </strong>
          <span>por enviar</span>
        </Link>
        <Link to="/postulaciones">
          <strong>
            <CountUp value={data.applications_sent} />
          </strong>
          <span>enviadas</span>
        </Link>
        <Link to="/guardadas">
          <strong>
            <CountUp value={data.saved} />
          </strong>
          <span>guardadas</span>
        </Link>
        <Link to="/ofertas?orden=recientes&dias=7">
          <strong>
            <CountUp value={data.found_this_week} />
          </strong>
          <span>encontradas esta semana</span>
        </Link>
      </div>

      <p className="search-strip">
        <Radar size={16} />
        <span>
          {active.length === 0
            ? "No hay búsquedas automáticas activas."
            : `${plural(active.length, "búsqueda automática activa", "búsquedas automáticas activas")}.${
                lastRun ? ` Última: ${timeAgo(lastRun)}.` : ""
              }${next ? ` La próxima, ${timeUntil(next.next_run_at)}.` : ""}`}
        </span>
        <Link to="/busquedas">Administrar</Link>
      </p>

      {data.top.length > 0 && (
        <section>
          <div className="section-head">
            <h2>Las que más van contigo</h2>
            <Link to="/ofertas">
              Ver todas <ArrowRight size={14} />
            </Link>
          </div>
          <div className="offer-list">
            {data.top.map((offer) => (
              <OfferRow key={offer.id} offer={offer} />
            ))}
          </div>
        </section>
      )}
    </Page>
  );
}
