import { useState } from "react";
import { ChevronDown, ChevronRight, CircleCheckBig } from "lucide-react";
import type { Gap, GapKind } from "../../utils/profileReview";

const GROUPS: Array<{ kind: GapKind; title: string }> = [
  { kind: "missing", title: "Falta por llenar" },
  { kind: "precise", title: "Por precisar" },
  { kind: "extra", title: "Opcional" },
];
const SHOWN = 4;

function Group({
  title,
  kind,
  gaps,
  onPick,
}: {
  title: string;
  kind: GapKind;
  gaps: Gap[];
  onPick: (gap: Gap) => void;
}) {
  const [all, setAll] = useState(false);
  if (!gaps.length) return null;
  return (
    <section className={`guide-group guide-${kind}`}>
      <h3>
        {title} <span>{gaps.length}</span>
      </h3>
      <ul>
        {(all ? gaps : gaps.slice(0, SHOWN)).map((gap) => (
          <li key={gap.id}>
            <button type="button" onClick={() => onPick(gap)}>
              <span className="guide-text">
                <strong>{gap.title}</strong>
                <small>{gap.why}</small>
              </span>
              {gap.gain > 0 && (
                <span className="guide-gain">+{gap.gain} %</span>
              )}
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {gaps.length > SHOWN && (
        <button
          type="button"
          className="link-btn"
          onClick={() => setAll((v) => !v)}
        >
          {all ? "Ver menos" : `Ver ${gaps.length - SHOWN} más`}
        </button>
      )}
    </section>
  );
}

/** La cinta de la derecha: qué falta, qué precisar y cuánto suma. */
export function ProfileGuide({
  percent,
  gaps,
  onPick,
}: {
  percent: number;
  gaps: Gap[];
  onPick: (gap: Gap) => void;
}) {
  // En pantallas angostas va arriba y se despliega.
  const [open, setOpen] = useState(false);
  const count = gaps.filter((g) => g.kind !== "extra").length;
  const status =
    count === 0
      ? "No te falta nada importante"
      : `${count === 1 ? "Queda 1 cosa" : `Quedan ${count} cosas`} por completar`;
  return (
    <aside
      className={`card guide${open ? " open" : ""}`}
      aria-label="Lo que falta en tu perfil"
    >
      <button
        type="button"
        className="guide-head"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="guide-top">
          <strong>Perfil al {percent} %</strong>
          <ChevronDown size={18} aria-hidden="true" />
        </span>
        <span className="wizard-bar" aria-hidden="true">
          <span style={{ transform: `scaleX(${percent / 100})` }} />
        </span>
        <span className="guide-status">{status}</span>
      </button>
      <div className="guide-body">
        {count === 0 && (
          <p className="guide-ready">
            <CircleCheckBig size={18} /> Tu hoja de vida tiene lo necesario para
            adaptarse a cada oferta.
          </p>
        )}
        {GROUPS.map(({ kind, title }) => (
          <Group
            key={kind}
            kind={kind}
            title={title}
            gaps={gaps.filter((g) => g.kind === kind)}
            onPick={(gap) => {
              setOpen(false);
              onPick(gap);
            }}
          />
        ))}
      </div>
    </aside>
  );
}
