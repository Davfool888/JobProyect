import { Link } from "react-router-dom";
import { ChartColumn } from "lucide-react";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../components/jobs/States";
import { Page } from "../components/ui";
import { useData } from "../hooks/useData";
import { fetchAnalysis } from "../services/applications";
import { sourceName } from "../services/offers";
import { plural, shortDate } from "../utils/format";

function Tile({
  value,
  label,
  hint,
}: {
  value: string | number;
  label: string;
  hint?: string;
}) {
  return (
    <div className="card tile">
      <strong>{value}</strong>
      <span>{label}</span>
      {hint && <small>{hint}</small>}
    </div>
  );
}

function RateTable({
  title,
  rows,
}: {
  title: string;
  rows: Array<{
    label: string;
    sent: number;
    answered: number;
    interviews: number;
  }>;
}) {
  if (!rows.length) return null;
  return (
    <section className="card">
      <h2 className="card-title">{title}</h2>
      <table className="table">
        <thead>
          <tr>
            <th scope="col">&nbsp;</th>
            <th scope="col">Enviadas</th>
            <th scope="col">Con respuesta</th>
            <th scope="col">Entrevistas</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <th scope="row">{r.label}</th>
              <td>{r.sent}</td>
              <td>
                {r.answered}{" "}
                <small>({Math.round((100 * r.answered) / r.sent)} %)</small>
              </td>
              <td>{r.interviews}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function Analysis() {
  const { data, error, reload } = useData("analysis", fetchAnalysis);
  const peak = Math.max(1, ...(data?.per_week.map((w) => w.count) ?? []));
  const funnel = data
    ? [
        { label: "Preparadas", count: data.total },
        { label: "Enviadas", count: data.sent },
        { label: "Con respuesta", count: data.answered },
        { label: "Entrevista", count: data.interviews },
        { label: "Oferta recibida", count: data.offers },
      ]
    : [];
  const percent = (n: number | null) => (n === null ? "Sin datos" : `${n} %`);

  return (
    <Page
      title="Análisis de postulaciones"
      subtitle="Qué está funcionando y a qué hacerle seguimiento."
    >
      {error && <ErrorState message={error} onRetry={reload} />}
      {!data && !error && <LoadingState />}
      {data && data.total === 0 && (
        <EmptyState
          icon={<ChartColumn />}
          title="Aún no hay qué analizar"
          hint="Cuando envíes postulaciones verás aquí tus respuestas y entrevistas."
          action={
            <Link className="btn btn-primary" to="/descubrir">
              Empezar a postularme
            </Link>
          }
        />
      )}
      {data && data.total > 0 && (
        <>
          <div className="tiles">
            <Tile
              value={data.sent}
              label="enviadas"
              hint={`${data.sent_this_week} esta semana`}
            />
            <Tile
              value={percent(data.response_rate)}
              label="de respuesta"
              hint={plural(data.answered, "respuesta", "respuestas")}
            />
            <Tile
              value={data.interviews}
              label={data.interviews === 1 ? "entrevista" : "entrevistas"}
              hint={
                data.interview_rate === null
                  ? undefined
                  : `${data.interview_rate} % de las enviadas`
              }
            />
            <Tile
              value={
                data.avg_days_to_answer === null
                  ? "Sin datos"
                  : data.avg_days_to_answer < 1
                    ? "< 1 día"
                    : plural(data.avg_days_to_answer, "día", "días")
              }
              label="tardan en responder"
            />
          </div>
          {data.sent > 0 && data.sent < 10 && (
            <p className="muted">
              Con menos de 10 postulaciones enviadas, los porcentajes todavía
              cambian mucho.
            </p>
          )}
          <div className="grid-2">
            <section className="card">
              <h2 className="card-title">Hasta dónde llegan</h2>
              <ul className="funnel">
                {funnel.map((f) => (
                  <li key={f.label}>
                    <span>{f.label}</span>
                    <span className="bar">
                      <span
                        style={{ width: `${(100 * f.count) / data.total}%` }}
                      />
                    </span>
                    <b>{f.count}</b>
                  </li>
                ))}
              </ul>
            </section>
            <section className="card">
              <h2 className="card-title">Enviadas por semana</h2>
              <ol className="columns">
                {data.per_week.map((w) => {
                  const day = shortDate(`${w.week}T12:00:00`).replace(
                    " de ",
                    " ",
                  );
                  const text = `Semana del ${day}: ${plural(w.count, "enviada", "enviadas")}`;
                  return (
                    <li key={w.week} title={text}>
                      <span className="column-n">{w.count || ""}</span>
                      <span
                        className={w.count ? "column" : "column column-empty"}
                        style={{ height: `${(100 * w.count) / peak}px` }}
                      />
                      <small>{day}</small>
                      <span className="sr-only">{text}</span>
                    </li>
                  );
                })}
              </ol>
            </section>
          </div>
          <div className="grid-2">
            <RateTable
              title="Según la coincidencia con tu perfil"
              rows={data.by_match}
            />
            <RateTable
              title="Según el portal"
              rows={data.by_source.map((r) => ({
                ...r,
                label: sourceName(r.label),
              }))}
            />
          </div>
          {data.without_answer.length > 0 && (
            <section className="card">
              <h2 className="card-title">Dos semanas o más sin respuesta</h2>
              <p className="card-sub">
                Buen momento para escribir preguntando por el proceso.
              </p>
              <ul className="quiet">
                {data.without_answer.map((a) => (
                  <li key={a.job_id}>
                    <Link to={`/ofertas/${a.job_id}`}>{a.title}</Link>
                    <span>{a.company}</span>
                    <small>hace {a.days} días</small>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </Page>
  );
}
