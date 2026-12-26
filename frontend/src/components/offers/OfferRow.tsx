import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Match } from "../ui";
import type { Offer } from "../../services/offers";
import { OfferCompany, OfferFacts } from "./OfferBody";

const STATUS: Partial<Record<Offer["status"], string>> = {
  kept: "Guardada",
  applied: "En postulaciones",
  discarded: "Descartada",
};

export function OfferRow({
  offer,
  actions,
}: {
  offer: Offer;
  actions?: ReactNode;
}) {
  return (
    <article className="offer-row">
      <Match
        score={offer.match_score}
        estimated={offer.match_confidence === "baja"}
      />
      <div className="offer-row-main">
        <h3>
          <Link to={`/ofertas/${offer.id}`}>{offer.title}</Link>
          {STATUS[offer.status] && (
            <span className={`badge badge-${offer.status}`}>
              {STATUS[offer.status]}
            </span>
          )}
          {offer.blocked && (
            <span className="badge badge-discarded">
              Oculta por “{offer.blocked.term}”
            </span>
          )}
        </h3>
        <OfferCompany offer={offer} />
        <OfferFacts offer={offer} />
      </div>
      {actions && <div className="offer-row-actions">{actions}</div>}
    </article>
  );
}
