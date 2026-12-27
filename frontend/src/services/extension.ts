// La extensión del navegador (carpeta extension/) llena la postulación en
// el portal con lo preparado aquí. Se hablan con mensajes en esta página.
import { fetchFile } from "./api";
import {
  addQuestion,
  autoAnswer,
  cvPath,
  fetchApplication,
  fetchApplications,
  rebuildCv,
  saveAnswers,
  updateApplication,
  type Application,
} from "./applications";

const PORTALS = ["computrabajo", "elempleo", "magneto", "linkedin"];

/** Magneto le muestra a la empresa el perfil de allá, no un PDF. */
export const takesPdf = (source: string) => source !== "magneto";

export const canFill = (source: string) =>
  PORTALS.includes(source) &&
  !!document.documentElement.dataset.jobAgentExtension;

const send = (type: string, data: unknown) =>
  window.postMessage(
    { from: "job-agent:page", type, data },
    window.location.origin,
  );

const readyQuestions = (app: Application) =>
  app.questions.map(({ id, text, answer }) => ({ id, text, answer }));

function toBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

const pause = (ms: number) =>
  new Promise((resolve) => window.setTimeout(resolve, ms));

/** Espera a que el PDF esté listo (hasta 3 minutos) y lo entrega. */
async function sendPdf(app: Application): Promise<void> {
  const id = app.job_id;
  let cv = app.cv;
  if (cv.status === "idle") cv = (await rebuildCv(id)).cv;
  for (let i = 0; cv.status === "processing" && i < 60; i++) {
    await pause(3000);
    cv = (await fetchApplication(id)).cv;
  }
  if (cv.status !== "done")
    throw new Error(cv.message || "El PDF de esta oferta no está listo.");
  // La empresa ve este nombre.
  const title = app.title.replace(/[\\/:*?"<>|.]+/g, " ").trim();
  const base64 = await toBase64(await fetchFile(cvPath(id)));
  send("pdf", {
    job_id: id,
    name: `Hoja de vida - ${title.slice(0, 60).trim()}.pdf`,
    base64,
  });
}

/** Entrega la postulación a la extensión al abrir el portal. */
export async function handOver(app: Application): Promise<void> {
  send("apply", {
    job_id: app.job_id,
    title: app.title,
    url: app.url,
    questions: readyQuestions(app),
  });
  if (takesPdf(app.source)) await sendPdf(app);
}

/** La mejor oferta de ese portal por enviar, después de las ya vistas. */
async function handNext(source: string, seen: string[]): Promise<void> {
  const { items } = await fetchApplications();
  const next = items
    .filter(
      (a) =>
        a.source === source &&
        a.stage === "por_enviar" &&
        !a.closed &&
        (a.cv.status !== "error" || !takesPdf(source)) &&
        !seen.includes(a.job_id),
    )
    .sort((a, b) => (b.match_score ?? 0) - (a.match_score ?? 0))
    .at(0);
  if (next) await handOver(next);
  else send("no_more", {});
}

/** Lo que la persona contestó en el portal sirve para las próximas. */
async function learn(
  id: string,
  answers: Array<{ text: string; answer: string }>,
): Promise<void> {
  const same = (a: string, b: string) =>
    a.trim().toLowerCase() === b.trim().toLowerCase();
  let app = await fetchApplication(id);
  const values: Record<string, string> = {};
  for (const { text, answer } of answers) {
    if (!app.questions.some((q) => same(q.text, text)))
      app = await addQuestion(id, text);
    const question = app.questions.find((q) => same(q.text, text));
    if (question) values[question.id] = answer;
  }
  await saveAnswers(id, values);
}

/** Preguntas que solo se ven al postularse: se guardan y se responden. */
async function answerNew(id: string, questions: string[]): Promise<void> {
  let app = await fetchApplication(id);
  for (const text of questions) app = await addQuestion(id, text);
  if (app.pending_questions > 0) app = await autoAnswer(id);
  send("answers", { job_id: id, questions: readyQuestions(app) });
}

/** Atiende lo que avisa la extensión. Devuelve cómo dejar de escuchar. */
export function listenExtension(onSent: () => void): () => void {
  const receive = ({ source, origin, data }: MessageEvent) => {
    if (source !== window || origin !== window.location.origin) return;
    if (data?.from !== "job-agent:extension") return;
    const { job_id: id, questions, answers, after, portal } = data.data ?? {};
    // Si algo falla, la persona responde y marca el envío a mano.
    const quiet = () => undefined;
    if (data.type === "ask") answerNew(id, questions).catch(quiet);
    if (data.type === "learned") learn(id, answers).catch(quiet);
    if (data.type === "next") handNext(portal, after).catch(quiet);
    if (data.type === "sent")
      updateApplication(id, { stage: "enviada" }).then(() => {
        send("sent_ok", { job_id: id });
        onSent();
      }, quiet);
  };
  window.addEventListener("message", receive);
  send("hello", {});
  return () => window.removeEventListener("message", receive);
}
