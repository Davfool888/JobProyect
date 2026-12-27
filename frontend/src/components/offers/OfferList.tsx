import { useState } from "react";
import { Bookmark, CheckCheck, RotateCcw, Send, X } from "lucide-react";
import { ApplicationPanel } from "../applications/ApplicationPanel";
import { ErrorState, LoadingState } from "../jobs/States";
import { useData } from "../../hooks/useData";
import { useOfferActions } from "../../hooks/useOfferActions";
import {
  fetchOffers,
  type Offer,
  type OfferPage,
  type OfferQuery,
} from "../../services/offers";
import { OfferRow } from "./OfferRow";

const STEP = 30;

/** Lista de ofertas con sus acciones y "ver más". */
export function OfferList({
  query,
  empty,
  onPage,
}: {
  query: OfferQuery;
  empty: React.ReactNode;
  onPage?: (page: OfferPage) => void;
}) {
  const key = JSON.stringify(query);
  const [shown, setShown] = useState({ key, size: STEP });
  const size = shown.key === key ? shown.size : STEP;
  const page = useData(`offers:${key}:${size}`, async () => {
    const data = await fetchOffers({
      ...query,
      page_size: Math.min(size, 100),
    });
    for (let n = 2; (n - 1) * 100 < size && data.items.length < data.total; n++)
      data.items.push(
        ...(await fetchOffers({ ...query, page_size: 100, page: n })).items,
      );
    onPage?.(data);
    return data;
  });
  const act = useOfferActions(page.reload);

  const buttons = (offer: Offer) => {
    const busy = act.busy === offer.id;
    if (offer.status === "discarded")
      return (
        <button
          className="btn btn-ghost btn-sm"
          disabled={busy}
          onClick={() => void act.restore(offer)}
        >
          <RotateCcw /> Recuperar
        </button>
      );
    return (
      <>
        <button
          className="btn btn-primary btn-sm"
          disabled={busy}
          onClick={() => void act.apply(offer)}
        >
          <Send />{" "}
          {offer.status === "applied" ? "Ver postulación" : "Postularme"}
        </button>
        {offer.status !== "applied" && (
          <>
            <button
              className="btn btn-ghost btn-sm"
              disabled={busy}
              title="Ya te postulaste en la página del portal"
              onClick={() => void act.sent(offer)}
            >
              <CheckCheck /> Ya me postulé
            </button>
            {offer.status !== "kept" && (
              <button
                className="icon-btn"
                disabled={busy}
                title="Guardar"
                aria-label={`Guardar ${offer.title}`}
                onClick={() => void act.save(offer)}
              >
                <Bookmark size={16} />
              </button>
            )}
            <button
              className="icon-btn"
              disabled={busy}
              title={
                offer.status === "kept" ? "Quitar de guardadas" : "Descartar"
              }
              aria-label={
                offer.status === "kept"
                  ? `Quitar ${offer.title} de guardadas`
                  : `Descartar ${offer.title}`
              }
              onClick={() =>
                void (offer.status === "kept"
                  ? act.restore(offer)
                  : act.discard(offer))
              }
            >
              <X size={16} />
            </button>
          </>
        )}
      </>
    );
  };

  if (page.error)
    return <ErrorState message={page.error} onRetry={page.reload} />;
  if (!page.data) return <LoadingState label="Cargando ofertas…" />;
  const { items, total } = page.data;
  return (
    <>
      {items.length === 0 && empty}
      <div className="offer-list">
        {items.map((offer) => (
          <OfferRow key={offer.id} offer={offer} actions={buttons(offer)} />
        ))}
      </div>
      {items.length < total && (
        <button
          className="btn btn-ghost more-btn"
          onClick={() => setShown({ key, size: size + STEP })}
        >
          Ver más ({(total - items.length).toLocaleString("es-CO")})
        </button>
      )}
      {act.panel && (
        <ApplicationPanel
          application={act.panel}
          onChange={act.setPanel}
          onClose={() => act.setPanel(null)}
          onRemoved={() => {
            act.setPanel(null);
            page.reload();
          }}
        />
      )}
    </>
  );
}
