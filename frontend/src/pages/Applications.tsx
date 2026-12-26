import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Send } from "lucide-react";
import { ApplicationPanel } from "../components/applications/ApplicationPanel";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../components/jobs/States";
import { Match, Page, Tabs } from "../components/ui";
import { useData } from "../hooks/useData";
import {
  fetchApplications,
  type Application,
} from "../services/applications";
import { sourceName } from "../services/offers";
import { plural, timeAgo } from "../utils/format";

type Tab = "send" | "sent" | "process" | "closed";
const TAB_OF: Record<string, Tab> = {
  por_enviar: "send",
  enviada: "sent",
  en_revision: "process",
  entrevista: "process",
  oferta: "process",
  rechazada: "closed",
  retirada: "closed",
};
const EMPTY: Record<Tab, string> = {
  send: "No tienes postulaciones por enviar",
  sent: "Ninguna postulación espera respuesta",
  process: "Ningún proceso en curso todavía",
  closed: "No hay procesos cerrados",
};

const tabOf = (a: Application): Tab => TAB_OF[a.stage] ?? "send";

export function Applications() {
  const list = useData("applications", fetchApplications);
  const [picked, setPicked] = useState<Tab | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const items = list.data?.items ?? [];
  const count = (tab: Tab) => items.filter((a) => tabOf(a) === tab).length;
  const tab =
    picked ??
    (["send", "sent", "process", "closed"] as Tab[]).find((t) => count(t)) ??
    "send";
  const open = items.find((a) => a.job_id === openId);

  return (
    <Page
      title="Postulaciones"
      subtitle="Prepara, envía y sigue cada proceso."
    >
      {list.error && <ErrorState message={list.error} onRetry={list.reload} />}
      {list.loading && <LoadingState />}
      {list.data && (
        <>
          <Tabs
            label="Etapa"
            value={tab}
            onChange={setPicked}
            options={[
              { id: "send", label: "Por enviar", count: count("send") },
              { id: "sent", label: "Enviadas", count: count("sent") },
              { id: "process", label: "En proceso", count: count("process") },
              { id: "closed", label: "Cerradas", count: count("closed") },
            ]}
          />
          {count(tab) === 0 && (
            <EmptyState
              icon={<Send />}
              title={EMPTY[tab]}
              hint={
                tab === "send"
                  ? "Desliza una oferta a la derecha y quedará lista aquí."
                  : undefined
              }
              action={
                tab === "send" && (
                  <Link className="btn btn-primary" to="/descubrir">
                    Ir a descubrir
                  </Link>
                )
              }
            />
          )}
          <div className="offer-list">
            {items
              .filter((a) => tabOf(a) === tab)
              .map((a) => (
                <button
                  className="app-row"
                  key={a.job_id}
                  onClick={() => setOpenId(a.job_id)}
                >
                  <Match score={a.match_score} size={44} />
                  <span className="app-row-main">
                    <strong>{a.title}</strong>
                    <span>
                      {[a.company, sourceName(a.source)]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <span className="app-row-state">
                    {tab === "send" ? (
                      <>
                        {a.closed && (
                          <span className="badge badge-discarded">
                            Quizá ya cerró
                          </span>
                        )}
                        <span className={`badge cv-${a.cv.status}`}>
                          {a.cv.status === "done"
                            ? "PDF listo"
                            : a.cv.status === "processing"
                              ? "Generando PDF"
                              : "Falta el PDF"}
                        </span>
                        {a.pending_questions > 0 && (
                          <span className="badge badge-opened">
                            {plural(
                              a.pending_questions,
                              "pregunta",
                              "preguntas",
                            )}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className={`badge stage-${a.stage}`}>
                        {a.stage_label}
                      </span>
                    )}
                    <small>
                      {a.sent_at
                        ? `Enviada ${timeAgo(a.sent_at)}`
                        : `Preparada ${timeAgo(a.created_at)}`}
                    </small>
                  </span>
                  <ChevronRight size={17} />
                </button>
              ))}
          </div>
        </>
      )}
      {open && list.data && (
        <ApplicationPanel
          key={open.job_id}
          application={open}
          onChange={(next) =>
            list.setData({
              ...list.data!,
              items: items.map((a) => (a.job_id === next.job_id ? next : a)),
            })
          }
          onClose={() => setOpenId(null)}
          onRemoved={() => {
            setOpenId(null);
            list.reload();
          }}
        />
      )}
    </Page>
  );
}
