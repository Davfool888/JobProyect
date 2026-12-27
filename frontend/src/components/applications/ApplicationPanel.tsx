import { useEffect, useEffectEvent, useState } from "react";
import { Link } from "react-router-dom";
import {
  Check,
  Copy,
  ExternalLink,
  FileText,
  Mail,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useToast } from "../../hooks/useToast";
import { errorText } from "../../services/api";
import {
  addQuestion,
  autoAnswer,
  cvPath,
  deleteApplication,
  fetchApplication,
  rebuildCv,
  removeQuestion,
  saveAnswers,
  updateApplication,
  type Application,
  type Question,
} from "../../services/applications";
import { canFill, handOver, takesPdf } from "../../services/extension";
import { sourceName } from "../../services/offers";
import { shortDate } from "../../utils/format";
import { PdfViewer } from "../PdfViewer";
import { CvReportView } from "./CvReportView";
import { Match, Sheet } from "../ui";

const STAGES = [
  ["por_enviar", "Por enviar"],
  ["enviada", "Enviada"],
  ["en_revision", "En revisión"],
  ["entrevista", "Entrevista"],
  ["oferta", "Oferta recibida"],
  ["rechazada", "No seleccionada"],
  ["retirada", "Retirada"],
] as const;

const stageLabel = (id?: string) => STAGES.find(([key]) => key === id)?.[1];

function QuestionField({
  question,
  onSave,
  onRemove,
}: {
  question: Question;
  onSave: (answer: string) => void;
  onRemove: () => void;
}) {
  const [text, setText] = useState(question.answer);
  const [copied, setCopied] = useState(false);
  const inputId = `q-${question.id}`;
  const commit = (value: string) => {
    if (value.trim() !== question.answer) onSave(value.trim());
  };
  return (
    <div className="question">
      <div className="question-head">
        <label htmlFor={inputId}>{question.text}</label>
        <button
          className="icon-btn"
          aria-label={`Quitar la pregunta: ${question.text}`}
          title="No me la preguntaron"
          onClick={onRemove}
        >
          <X size={14} />
        </button>
      </div>
      {question.auto && (
        <p className="auto-note">
          <Sparkles size={13} /> La respondimos con tu perfil. Revísala.
        </p>
      )}
      <div className="question-answer">
        {question.kind === "choice" ? (
          <select
            id={inputId}
            className="select"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              commit(e.target.value);
            }}
          >
            <option value="">Elige una respuesta</option>
            {(text && !question.options.includes(text)
              ? [text, ...question.options]
              : question.options
            ).map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        ) : (
          <textarea
            id={inputId}
            className="textarea"
            rows={question.source === "empresa" ? 3 : 1}
            value={text}
            placeholder={question.hint || "Escribe tu respuesta"}
            onChange={(e) => setText(e.target.value)}
            onBlur={() => commit(text)}
          />
        )}
        {question.auto && (
          <button
            type="button"
            className="icon-btn"
            aria-label="La respuesta está bien"
            title="Está bien así"
            onClick={() => onSave(text.trim())}
          >
            <Check size={14} />
          </button>
        )}
        <button
          className="icon-btn"
          disabled={!text.trim()}
          aria-label="Copiar respuesta"
          title="Copiar respuesta"
          onClick={() => {
            navigator.clipboard.writeText(text).then(
              () => {
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1500);
              },
              () => undefined,
            );
          }}
        >
          {copied ? <Check size={15} /> : <Copy size={15} />}
        </button>
      </div>
    </div>
  );
}

/** Todo lo que hace falta para enviar una postulación y seguirla. */
export function ApplicationPanel({
  application,
  onChange,
  onRemoved,
  onClose,
}: {
  application: Application;
  onChange: (application: Application) => void;
  onRemoved: () => void;
  onClose: () => void;
}) {
  const app = application;
  const id = app.job_id;
  const toast = useToast();
  const [viewing, setViewing] = useState(false);
  const [extra, setExtra] = useState("");
  const [note, setNote] = useState(app.note);
  const [answering, setAnswering] = useState(false);
  const portal = sourceName(app.source);
  const isSent = app.stage !== "por_enviar";
  const working = app.cv.status === "processing";
  // Las pendientes salen de una en una; las aplazadas quedan al final.
  const [skipped, setSkipped] = useState<string[]>([]);
  const answered = app.questions.filter((q) => q.answer.trim());
  const pending = app.questions
    .filter((q) => !q.answer.trim())
    .sort((a, b) => skipped.indexOf(a.id) - skipped.indexOf(b.id));
  const currentQuestion = pending.at(0);

  const apply = async (work: Promise<Application>, done?: string) => {
    try {
      onChange(await work);
      if (done) toast(done);
    } catch (error) {
      toast(errorText(error), { tone: "error" });
    }
  };

  const field = (q: Question) => (
    <QuestionField
      key={q.id}
      question={q}
      onSave={(answer) => void apply(saveAnswers(id, { [q.id]: answer }))}
      onRemove={() => void apply(removeQuestion(id, q.id))}
    />
  );

  const autoFill = async (quiet = false) => {
    const before = app.pending_questions;
    setAnswering(true);
    try {
      const next = await autoAnswer(id);
      onChange(next);
      const filled = before - next.pending_questions;
      if (quiet && !filled) return;
      toast(
        filled
          ? `Respondimos ${filled} con tu perfil. Revísalas antes de enviarlas.`
          : next.ai_available
            ? "Tu perfil no alcanza para responder las que faltan."
            : "Tu perfil no alcanza para responderlas. Con una clave de IA en Ajustes podemos redactar más.",
      );
    } catch (error) {
      if (!quiet) toast(errorText(error), { tone: "error" });
    } finally {
      setAnswering(false);
    }
  };

  // Mientras se arma el PDF se consulta su estado.
  const refresh = useEffectEvent(async () => {
    try {
      onChange(await fetchApplication(id));
    } catch {
      /* se reintenta en la siguiente vuelta */
    }
  });
  useEffect(() => {
    if (!working) return;
    const timer = window.setInterval(() => void refresh(), 1500);
    return () => window.clearInterval(timer);
  }, [working]);
  // Una vez más al abrir: así se sabe si la oferta ya cerró en el portal.
  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 4000);
    // Y al volver del portal, por si se envió o trajo preguntas nuevas.
    const back = () => void refresh();
    window.addEventListener("focus", back);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", back);
    };
  }, []);

  // Al abrirla por primera vez se completa sola, sin tocar ningún botón.
  const complete = useEffectEvent(() => {
    if (isSent) return;
    if (app.cv.status === "idle") void apply(rebuildCv(id));
    if (app.pending_questions > 0 && !app.auto_answered) void autoFill(true);
  });
  useEffect(() => {
    const timer = window.setTimeout(() => complete(), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const remove = async () => {
    if (
      isSent &&
      !window.confirm(
        "Se borrará el seguimiento de esta postulación en la app. ¿Continuar?",
      )
    )
      return;
    try {
      await deleteApplication(id);
      toast("Postulación quitada. La oferta volvió a tus pendientes.");
      onRemoved();
    } catch (error) {
      toast(errorText(error), { tone: "error" });
    }
  };

  return (
    <Sheet
      title={isSent ? "Tu postulación" : "Lista para enviar"}
      onClose={onClose}
      footer={
        isSent ? undefined : (
          <>
            <a
              className="btn btn-primary"
              href={app.url}
              target="_blank"
              rel="noreferrer"
              onClick={() => {
                if (canFill(app.source))
                  handOver(app).catch((error) =>
                    toast(errorText(error), { tone: "error" }),
                  );
              }}
            >
              <ExternalLink /> {canFill(app.source) ? "Llenar" : "Abrir"} en{" "}
              {portal}
            </a>
            <button
              className="btn btn-success"
              onClick={() =>
                void apply(
                  updateApplication(id, { stage: "enviada" }),
                  "Postulación marcada como enviada. ¡Suerte!",
                )
              }
            >
              <Check /> Ya la envié
            </button>
          </>
        )
      }
    >
      <div className="app-head">
        <div>
          <h3>{app.title}</h3>
          <p>
            {[app.company || "Empresa sin nombre", app.location]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <Match score={app.match_score} size={46} />
      </div>

      {app.closed && (
        <p className="notice-pending">
          Parece que esta oferta ya cerró en {portal}. Ábrela para confirmarlo.
        </p>
      )}

      {isSent && (
        <section className="step">
          <h4>¿Cómo va?</h4>
          <select
            className="select"
            aria-label="Etapa de la postulación"
            value={app.stage}
            onChange={(e) =>
              void apply(
                updateApplication(id, { stage: e.target.value }),
                "Etapa actualizada.",
              )
            }
          >
            {STAGES.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </section>
      )}

      <section className="step">
        <h4>Hoja de vida para esta oferta</h4>
        {working ? (
          <p className="cv-state">
            <span className="spinner" /> Adaptando tu hoja de vida…
          </p>
        ) : app.cv.status === "done" ? (
          <>
            <div className="row">
              <button
                className="btn btn-primary btn-sm"
                onClick={() => setViewing(true)}
              >
                <FileText /> Ver y descargar PDF
              </button>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => void apply(rebuildCv(id))}
                title="Úsalo si cambiaste tu perfil"
              >
                <RefreshCw /> Volver a generar
              </button>
            </div>
            {app.cv.report && <CvReportView report={app.cv.report} />}
          </>
        ) : (
          <>
            {app.cv.message && <p className="step-error">{app.cv.message}</p>}
            <div className="row">
              <button
                className="btn btn-primary btn-sm"
                onClick={() => void apply(rebuildCv(id))}
              >
                <FileText /> Generar PDF
              </button>
              {app.cv.message && (
                <Link className="btn btn-ghost btn-sm" to="/perfil">
                  Completar mi perfil
                </Link>
              )}
            </div>
          </>
        )}
      </section>

      <section className="step">
        <h4>
          Preguntas
          {app.pending_questions > 0 && (
            <span className="count-pill">
              {app.pending_questions} por responder
            </span>
          )}
        </h4>
        <p className="card-sub">
          Las que trae la oferta y las que suelen hacer los portales. Tus
          respuestas se guardan solas y se reutilizan en las próximas.
        </p>
        {pending.length > 0 && (
          <button
            type="button"
            className="btn btn-ghost btn-sm auto-btn"
            disabled={answering}
            onClick={() => void autoFill()}
          >
            {answering ? <span className="spinner" /> : <Sparkles />}
            {answering ? "Respondiendo…" : "Responder con mi perfil"}
          </button>
        )}
        {currentQuestion && (
          <div className="ask" key={currentQuestion.id}>
            <p className="ask-count">
              {app.questions.length - pending.length} de {app.questions.length}{" "}
              respondidas
            </p>
            {field(currentQuestion)}
            <div className="row">
              {/* Al salir del campo la respuesta se guarda y pasa a la otra. */}
              <button type="button" className="btn btn-primary btn-sm">
                Guardar respuesta
              </button>
              {pending.length > 1 && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() =>
                    setSkipped((s) => [
                      ...s.filter((x) => x !== currentQuestion.id),
                      currentQuestion.id,
                    ])
                  }
                >
                  Después
                </button>
              )}
            </div>
          </div>
        )}
        {answered.length > 0 && (
          <details
            className="more"
            open={answered.some((q) => q.auto) || !currentQuestion}
          >
            <summary>
              {answered.length === 1
                ? "Ver tu respuesta"
                : `Ver tus ${answered.length} respuestas`}
            </summary>
            {answered.map(field)}
          </details>
        )}
        <form
          className="term-add"
          onSubmit={(e) => {
            e.preventDefault();
            const text = extra.trim();
            if (!text) return;
            setExtra("");
            void apply(addQuestion(id, text));
          }}
        >
          <input
            className="input"
            value={extra}
            onChange={(e) => setExtra(e.target.value)}
            aria-label="Otra pregunta que hizo la empresa"
            placeholder={`¿${portal} te hizo otra pregunta? Pégala aquí`}
          />
          <button className="btn btn-ghost" disabled={extra.trim().length < 4}>
            <Plus /> Agregar
          </button>
        </form>
      </section>

      {!isSent && (
        <section className="step">
          <h4>Enviar</h4>
          <p className="card-sub">
            El último clic es tuyo, con tu cuenta de {portal}: la app no guarda
            tus contraseñas.{" "}
            {canFill(app.source)
              ? takesPdf(app.source)
                ? "La extensión pone el PDF y las respuestas por ti."
                : `La extensión pone las respuestas por ti. La empresa verá tu perfil de ${portal}, no el PDF.`
              : "Sube el PDF, pega tus respuestas y vuelve para marcarla como enviada."}
          </p>
          {app.contact_email && (
            <a
              className="btn btn-ghost btn-sm"
              href={`mailto:${app.contact_email}?subject=${encodeURIComponent(`Postulación: ${app.title}`)}`}
            >
              <Mail /> La oferta da un correo: {app.contact_email}
            </a>
          )}
        </section>
      )}

      <section className="step">
        <h4>Notas</h4>
        <textarea
          className="textarea"
          rows={2}
          aria-label="Notas"
          placeholder="Nombre de quien te contactó, fecha de la entrevista…"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => {
            if (note !== app.note) void apply(updateApplication(id, { note }));
          }}
        />
      </section>

      {app.events.length > 0 && (
        <section className="step">
          <h4>Historial</h4>
          <ol className="timeline">
            {app.events.map((event, i) => (
              <li key={i}>
                <time>{shortDate(event.at)}</time>
                {event.type === "creada"
                  ? "Preparada"
                  : (stageLabel(event.stage) ?? "Actualizada")}
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className="row app-links">
        {isSent && (
          <a
            className="btn btn-ghost btn-sm"
            href={app.url}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink /> Ver en {portal}
          </a>
        )}
        <button
          className="btn btn-danger-ghost btn-sm"
          onClick={() => void remove()}
        >
          <Trash2 /> Quitar postulación
        </button>
      </div>

      {viewing && (
        <PdfViewer
          path={cvPath(id)}
          title="Hoja de vida adaptada"
          filename={`Hoja de vida - ${app.title}${app.company ? ` - ${app.company}` : ""}.pdf`.replace(
            /[\\/:*?"<>|]+/g,
            " ",
          )}
          onClose={() => setViewing(false)}
        />
      )}
    </Sheet>
  );
}
