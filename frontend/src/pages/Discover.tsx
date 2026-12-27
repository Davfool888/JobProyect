import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { Link } from "react-router-dom";
import {
  Ban,
  Bookmark,
  CheckCheck,
  Layers,
  RotateCcw,
  Send,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { ApplicationPanel } from "../components/applications/ApplicationPanel";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../components/jobs/States";
import {
  MatchDetail,
  OfferCompany,
  OfferKeys,
  OfferSkills,
} from "../components/offers/OfferBody";
import { OfferFilterBar } from "../components/offers/OfferFilterBar";
import { Confirm, Match, Page } from "../components/ui";
import { useData } from "../hooks/useData";
import { useOfferFilters } from "../hooks/useOfferFilters";
import { useToast } from "../hooks/useToast";
import { errorText } from "../services/api";
import {
  deleteApplication,
  recordSent,
  startApplication,
  type Application,
} from "../services/applications";
import {
  completeOffer,
  fetchOffers,
  setOfferStatus,
  type Offer,
} from "../services/offers";
import { blockTerm, canBlock } from "../services/searchConfig";
import { plural } from "../utils/format";

type Move = "apply" | "discard" | "save" | "sent";
const THRESHOLD = 110;

function Card({ offer }: { offer: Offer }) {
  return (
    <>
      <div className="swipe-top">
        <div>
          <h2>{offer.title}</h2>
          <OfferCompany offer={offer} />
        </div>
        <Match
          score={offer.match_score}
          size={72}
          estimated={offer.match_confidence === "baja"}
        />
      </div>
      <OfferKeys offer={offer} />
      <div className="swipe-cols">
        <div className="swipe-side">
          <OfferSkills offer={offer} />
          <MatchDetail offer={offer} />
        </div>
        <div>
          {offer.has_description ? (
            <p className="swipe-text">
              {offer.description}
              {offer.description.length >= 700 && "…"}
            </p>
          ) : (
            <p className="swipe-text muted">
              El portal aún no nos dio la descripción de esta oferta.
            </p>
          )}
          <Link className="swipe-more" to={`/ofertas/${offer.id}`}>
            Ver la oferta completa
          </Link>
        </div>
      </div>
    </>
  );
}

export default function Discover() {
  const { filters, setFilters, active } = useOfferFilters();
  const [showFilters, setShowFilters] = useState(false);
  const toast = useToast();
  const page = useData(`deck:${JSON.stringify(filters)}`, () =>
    fetchOffers({ ...filters, view: "deck", page_size: 40 }),
  );
  // Lo ya decidido se quita aquí mismo, sin esperar al servidor.
  const [gone, setGone] = useState<Record<string, Move>>({});
  const [details, setDetails] = useState<Record<string, Offer>>({});
  const [last, setLast] = useState<{ offer: Offer; move: Move } | null>(null);
  const [panel, setPanel] = useState<Application | null>(null);
  const [drag, setDrag] = useState({ x: 0, y: 0, on: false });
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const [leaving, setLeaving] = useState<Move | null>(null);
  const [blocking, setBlocking] = useState<Offer | null>(null);
  const [now, setNow] = useState<{ offer: Offer; move: Move } | null>(null);

  const deck = useMemo(
    () =>
      (page.data?.items ?? [])
        .filter((o) => !gone[o.id])
        .map((o) => details[o.id] ?? o),
    [page.data, gone, details],
  );
  const top = deck[0];
  const left = Math.max(
    0,
    (page.data?.total ?? 0) -
      (page.data?.items.filter((o) => gone[o.id]).length ?? 0),
  );

  // Trae la descripción de la carta visible si hace falta.
  const needs = top && !top.has_description ? top.id : null;
  useEffect(() => {
    if (!needs) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      completeOffer(needs).then(
        (full) => alive && setDetails((d) => ({ ...d, [needs]: full })),
        () => undefined,
      );
    }, 600);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [needs]);

  const { reload } = page;
  const restore = useCallback((id: string) => {
    setGone((g) => {
      const next = { ...g };
      delete next[id];
      return next;
    });
  }, []);

  const commit = async (offer: Offer, move: Move) => {
    setGone((g) => ({ ...g, [offer.id]: move }));
    setLast({ offer, move });
    setNow(null);
    setLeaving(null);
    setDrag({ x: 0, y: 0, on: false });
    try {
      if (move === "apply") setPanel(await startApplication(offer.id));
      else if (move === "sent") {
        await recordSent(offer.id);
        toast("Quedó en tus postulaciones enviadas.");
      } else
        await setOfferStatus(offer.id, move === "save" ? "kept" : "discarded");
      if (deck.length <= 5 && left > deck.length) reload();
    } catch (error) {
      restore(offer.id);
      setLast(null);
      toast(errorText(error), { tone: "error" });
    }
  };

  const decide = (move: Move) => {
    if (!top || leaving) return;
    setLeaving(move);
    setNow({ offer: top, move });
  };
  // La carta sale volando y al terminar se guarda la decisión.
  const finish = useEffectEvent(() => {
    if (now) void commit(now.offer, now.move);
  });
  useEffect(() => {
    if (!now) return;
    const timer = window.setTimeout(finish, 220);
    return () => window.clearTimeout(timer);
  }, [now]);

  const undo = async () => {
    if (!last) return;
    const { offer, move } = last;
    setLast(null);
    try {
      if (move === "apply" || move === "sent")
        await deleteApplication(offer.id);
      else await setOfferStatus(offer.id, "new");
      restore(offer.id);
    } catch (error) {
      toast(errorText(error), { tone: "error" });
    }
  };

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (
      panel ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      (e.target as HTMLElement).closest("input,select,textarea,dialog")
    )
      return;
    const move = { ArrowLeft: "discard", ArrowRight: "apply", ArrowUp: "save" }[
      e.key
    ] as Move | undefined;
    if (move) {
      e.preventDefault();
      decide(move);
    } else if (e.key === "z") void undo();
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey(e);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const down = (e: PointerEvent<HTMLElement>) => {
    if (leaving || e.button !== 0 || (e.target as HTMLElement).closest("a"))
      return;
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const moving = (e: PointerEvent<HTMLElement>) => {
    const from = start.current;
    if (!from || from.id !== e.pointerId) return;
    const x = e.clientX - from.x;
    const y = e.clientY - from.y;
    if (!drag.on) {
      if (Math.abs(x) < 8 || Math.abs(x) < Math.abs(y)) return;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    setDrag({ x, y: y / 4, on: true });
  };
  const up = () => {
    start.current = null;
    if (!drag.on) return;
    if (drag.x > THRESHOLD) decide("apply");
    else if (drag.x < -THRESHOLD) decide("discard");
    else setDrag({ x: 0, y: 0, on: false });
  };
  const cancel = () => {
    start.current = null;
    if (!leaving) setDrag({ x: 0, y: 0, on: false });
  };

  const block = async ({ company, id }: Offer) => {
    try {
      await blockTerm("company", company);
      setGone((g) => ({ ...g, [id]: "discard" }));
      setLast(null);
      reload();
      toast(`Ya no verás ofertas de ${company}.`);
    } catch (error) {
      toast(errorText(error), { tone: "error" });
    }
  };

  const pull = Math.min(1, Math.abs(drag.x) / THRESHOLD);
  const cardStyle =
    drag.on && !leaving
      ? {
          transform: `translate(${drag.x}px, ${drag.y}px) rotate(${drag.x / 22}deg)`,
          transition: "none",
        }
      : undefined;

  return (
    <Page
      deck
      title="Descubrir"
      subtitle={
        page.data
          ? plural(left, "oferta por revisar", "ofertas por revisar")
          : ""
      }
      actions={
        <button
          className="btn btn-ghost btn-sm"
          aria-expanded={showFilters}
          onClick={() => setShowFilters((v) => !v)}
        >
          <SlidersHorizontal /> Filtros{active > 0 && ` (${active})`}
        </button>
      }
    >
      {showFilters && (
        <OfferFilterBar
          filters={filters}
          onChange={setFilters}
          sources={page.data?.sources ?? []}
        />
      )}
      {page.data && !page.data.has_profile && (
        <p className="notice-pending">
          <span>
            Completa <Link to="/perfil">tu perfil</Link> para ver el porcentaje
            de coincidencia y generar tu hoja de vida.
          </span>
        </p>
      )}
      {page.error && <ErrorState message={page.error} onRetry={reload} />}
      {page.loading && <LoadingState label="Barajando tus ofertas…" />}
      {page.data && !top && (
        <EmptyState
          icon={<Layers />}
          title={
            active ? "Nada con esos filtros" : "Ya revisaste todas las ofertas"
          }
          hint={
            active
              ? "Prueba con filtros más amplios."
              : "Las búsquedas automáticas irán trayendo más."
          }
          action={
            active ? (
              <button
                className="btn btn-primary"
                onClick={() =>
                  setFilters({
                    source: "",
                    search_id: "",
                    min_match: 0,
                    max_age_days: 0,
                  })
                }
              >
                Quitar filtros
              </button>
            ) : (
              <Link className="btn btn-primary" to="/busquedas">
                Buscar más ofertas
              </Link>
            )
          }
        />
      )}
      {top && (
        <>
          <div className="deck">
            {deck[1] && (
              <div className="swipe-card swipe-behind" aria-hidden="true" inert>
                <Card offer={deck[1]} />
              </div>
            )}
            <article
              key={top.id}
              className={`swipe-card${leaving ? ` leave-${leaving}` : ""}`}
              style={cardStyle}
              onPointerDown={down}
              onPointerMove={moving}
              onPointerUp={up}
              onPointerCancel={cancel}
            >
              <span
                className="stamp stamp-apply"
                style={{ opacity: drag.x > 0 ? pull : undefined }}
                aria-hidden="true"
              >
                Postularme
              </span>
              <span
                className="stamp stamp-discard"
                style={{ opacity: drag.x < 0 ? pull : undefined }}
                aria-hidden="true"
              >
                No me interesa
              </span>
              <Card offer={top} />
            </article>
          </div>
          <div className="deck-actions" role="group" aria-label="Decidir">
            <button
              className="deck-btn deck-sm"
              disabled={!last}
              onClick={() => void undo()}
              title="Deshacer (Z)"
              aria-label="Deshacer la última decisión"
            >
              <RotateCcw />
              <span>Deshacer</span>
            </button>
            <button
              className="deck-btn deck-no"
              onClick={() => decide("discard")}
              title="No me interesa (←)"
              aria-label="No me interesa"
            >
              <X />
              <span>Descartar</span>
            </button>
            <button
              className="deck-btn deck-sm deck-save"
              onClick={() => decide("save")}
              title="Guardar para después (↑)"
              aria-label="Guardar para después"
            >
              <Bookmark />
              <span>Guardar</span>
            </button>
            <button
              className="deck-btn deck-yes"
              onClick={() => decide("apply")}
              title="Postularme (→)"
              aria-label="Postularme"
            >
              <Send />
              <span>Postularme</span>
            </button>
            <button
              className="deck-btn deck-sm"
              disabled={!canBlock(top.company)}
              onClick={() => setBlocking(top)}
              title="Bloquear esta empresa"
              aria-label="Bloquear esta empresa"
            >
              <Ban />
              <span>Ocultar</span>
            </button>
          </div>
          <button className="link-btn deck-sent" onClick={() => decide("sent")}>
            <CheckCheck size={15} /> Ya me postulé en el portal
          </button>
        </>
      )}
      {blocking && (
        <Confirm
          danger
          title={`¿Ocultar todo lo de ${blocking.company}?`}
          text="No verás más ofertas de esta empresa. Puedes quitar el bloqueo en Búsqueda automática."
          action="Ocultar"
          onConfirm={() => void block(blocking)}
          onClose={() => setBlocking(null)}
        />
      )}
      {panel && (
        <ApplicationPanel
          application={panel}
          onChange={setPanel}
          onClose={() => setPanel(null)}
          onRemoved={() => {
            restore(panel.job_id);
            setLast(null);
            setPanel(null);
          }}
        />
      )}
    </Page>
  );
}
