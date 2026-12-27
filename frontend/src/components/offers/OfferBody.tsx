import { Banknote, Building2, Check, House, MapPin } from "lucide-react";
import { sourceName, type Offer } from "../../services/offers";
import { timeAgo } from "../../utils/format";

/** Los tres datos que deciden, en grande. Lo que falta también se dice. */
export function OfferKeys({ offer }: { offer: Offer }) {
  const keys = [
    [Banknote, "Salario", offer.salary || "No lo dice"],
    [MapPin, "Lugar", offer.location || "No lo dice"],
    [House, "Modalidad", offer.modality || "No la dice"],
  ] as const;
  return (
    <>
      <dl className="keys">
        {keys.map(([Icon, label, text]) => (
          <div key={label}>
            <dt>
              <Icon /> {label}
            </dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
      <p className="offer-when">
        {offer.published_at && `Publicada ${timeAgo(offer.published_at)} en `}
        {sourceName(offer.source)}
      </p>
    </>
  );
}

/** Lo mismo en una línea, para listas. */
export function OfferLine({ offer }: { offer: Offer }) {
  return (
    <>
      <p className="offer-line">
        {offer.salary && <strong>{offer.salary}</strong>}
        {offer.location && <span>{offer.location}</span>}
        {offer.modality && <span>{offer.modality}</span>}
      </p>
      <p className="offer-when">
        {[
          offer.published_at && `Publicada ${timeAgo(offer.published_at)}`,
          sourceName(offer.source),
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
    </>
  );
}

export function OfferCompany({ offer }: { offer: Offer }) {
  return (
    <p className="offer-company">
      <Building2 /> {offer.company || "Empresa sin nombre"}
    </p>
  );
}

const PARTS: Array<[string, string]> = [
  ["cargo", "Cargo"],
  ["habilidades", "Habilidades"],
  ["experiencia", "Experiencia"],
  ["ubicacion", "Ubicación"],
];

/** De dónde sale el porcentaje. */
export function MatchDetail({ offer }: { offer: Offer }) {
  if (offer.match_score === null) return null;
  const parts = PARTS.filter(([key]) => offer.match_parts[key] != null);
  return (
    <section className="match-detail">
      <h3>Por qué este porcentaje</h3>
      {parts.length > 0 && (
        <dl className="parts">
          {parts.map(([key, label]) => {
            const value = Math.round(offer.match_parts[key] ?? 0);
            return (
              <div key={key}>
                <dt>{label}</dt>
                <dd>
                  <span className="bar">
                    <span style={{ width: `${value}%` }} />
                  </span>
                  {value}%
                </dd>
              </div>
            );
          })}
        </dl>
      )}
      {offer.match_reasons.length > 0 && (
        <ul className="reasons">
          {offer.match_reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function OfferSkills({ offer }: { offer: Offer }) {
  if (!offer.matched_skills.length && !offer.missing_skills.length) return null;
  return (
    <div className="skill-groups">
      {offer.matched_skills.length > 0 && (
        <div>
          <h3>Pide y ya lo tienes</h3>
          <div className="skill-chips">
            {offer.matched_skills.map((s) => (
              <span className="chip" key={s}>
                <Check size={11} /> {s}
              </span>
            ))}
          </div>
        </div>
      )}
      {offer.missing_skills.length > 0 && (
        <div>
          <h3>Pide y no está en tu perfil</h3>
          <div className="skill-chips">
            {offer.missing_skills.map((s) => (
              <span className="chip chip-missing" key={s}>
                {s}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
