import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Ban,
  Bookmark,
  CheckCheck,
  ExternalLink,
  RotateCcw,
  Send,
  X,
} from "lucide-react";
import { ApplicationPanel } from "../components/applications/ApplicationPanel";
import { ErrorState, LoadingState } from "../components/jobs/States";
import {
  MatchDetail,
  OfferCompany,
  OfferKeys,
  OfferSkills,
} from "../components/offers/OfferBody";
import { Match, Page } from "../components/ui";
import { useData } from "../hooks/useData";
import { useOfferActions } from "../hooks/useOfferActions";
import { useToast } from "../hooks/useToast";
import { errorText } from "../services/api";
import { completeOffer, fetchOffer, sourceName } from "../services/offers";
import { blockTerm, canBlock } from "../services/searchConfig";

export function OfferDetail() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const {
    data: offer,
    error,
    reload,
    setData,
  } = useData(`offer:${id}`, () => fetchOffer(id));
  const act = useOfferActions(reload);
  const [failed, setFailed] = useState<string | null>(null);
  const missing = offer && !offer.has_description ? offer.id : null;

  useEffect(() => {
    if (!missing) return;
    let alive = true;
    completeOffer(missing).then(
      (full) => alive && setData(full),
      (e) => alive && setFailed(errorText(e)),
    );
    return () => {
      alive = false;
    };
  }, [missing, setData]);

  const back = (
    <button className="back-link" onClick={() => navigate(-1)}>
      <ArrowLeft size={15} /> Volver
    </button>
  );
  if (error)
    return (
      <Page title="Oferta">
        {back}
        <ErrorState message={error} onRetry={reload} />
      </Page>
    );
  if (!offer)
    return (
      <Page title="Oferta">
        <LoadingState label="Abriendo la oferta…" />
      </Page>
    );

  const busy = act.busy === offer.id;
  const block = async () => {
    try {
      await blockTerm("company", offer.company);
      reload();
      toast(`Ya no verás ofertas de ${offer.company}.`);
    } catch (e) {
      toast(errorText(e), { tone: "error" });
    }
  };

  return (
    <div className="content">
      <title>{`${offer.title} · Job Agent`}</title>
      {back}
      <div className="detail">
        <header className="card detail-head">
          <div className="swipe-top">
            <div>
              <h1>{offer.title}</h1>
              <OfferCompany offer={offer} />
            </div>
            <Match
              score={offer.match_score}
              size={72}
              estimated={offer.match_confidence === "baja"}
            />
          </div>
          <OfferKeys offer={offer} />
          {offer.blocked && (
            <p className="notice-pending">
              <span>
                Está oculta porque bloqueaste “{offer.blocked.term}”.{" "}
                <Link to="/busquedas?ver=filtros">Cambiar bloqueos</Link>
              </span>
            </p>
          )}
        </header>
        <article className="card detail-main">
          <h2>Descripción</h2>
          {offer.has_description ? (
            <div className="description">{offer.description}</div>
          ) : failed ? (
            <p className="muted">{failed}</p>
          ) : (
            <p className="cv-state">
              <span className="spinner" /> Trayendo la descripción de{" "}
              {sourceName(offer.source)}…
            </p>
          )}
          {offer.requirements.length > 0 && (
            <>
              <h2>Requisitos</h2>
              <ul>
                {offer.requirements.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </>
          )}
        </article>
        <aside className="card detail-side">
          {offer.match_score === null && (
            <p className="muted">
              Completa <Link to="/perfil">tu perfil</Link> para ver tu
              coincidencia.
            </p>
          )}
          <button
            className="btn btn-primary detail-apply"
            disabled={busy}
            onClick={() => void act.apply(offer)}
          >
            <Send />{" "}
            {offer.status === "applied" ? "Ver postulación" : "Postularme"}
          </button>
          {offer.status !== "applied" && (
            <button
              className="btn btn-ghost"
              disabled={busy}
              title="Ya te postulaste en la página del portal"
              onClick={() => void act.sent(offer)}
            >
              <CheckCheck /> Ya me postulé
            </button>
          )}
          <div className="row">
            {offer.status === "discarded" || offer.status === "kept" ? (
              <button
                className="btn btn-ghost btn-sm"
                disabled={busy}
                onClick={() => void act.restore(offer)}
              >
                <RotateCcw />{" "}
                {offer.status === "kept" ? "Quitar de guardadas" : "Recuperar"}
              </button>
            ) : (
              offer.status !== "applied" && (
                <>
                  <button
                    className="btn btn-ghost btn-sm"
                    disabled={busy}
                    onClick={() => void act.save(offer)}
                  >
                    <Bookmark /> Guardar
                  </button>
                  <button
                    className="btn btn-ghost btn-sm"
                    disabled={busy}
                    onClick={() => void act.discard(offer)}
                  >
                    <X /> Descartar
                  </button>
                </>
              )
            )}
          </div>
          <a
            className="btn btn-ghost btn-sm"
            href={offer.url}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink /> Ver en {sourceName(offer.source)}
          </a>
          <MatchDetail offer={offer} />
          <OfferSkills offer={offer} />
          {canBlock(offer.company) && !offer.blocked && (
            <button
              className="btn btn-danger-ghost btn-sm"
              onClick={() => void block()}
            >
              <Ban /> No ver más ofertas de esta empresa
            </button>
          )}
        </aside>
      </div>
      {act.panel && (
        <ApplicationPanel
          application={act.panel}
          onChange={act.setPanel}
          onClose={() => act.setPanel(null)}
          onRemoved={() => {
            act.setPanel(null);
            reload();
          }}
        />
      )}
    </div>
  );
}
