// Lo que comparten los portales: la tarjeta en pantalla, escribir en un
// campo y avisar a la app que una postulación ya se envió.

const VALID_FOR = 60 * 60 * 1000;

const clean = (text) =>
  String(text ?? "")
    .replace(/\s+/g, " ")
    .trim();

const visible = (el) =>
  el.getClientRects().length > 0 &&
  getComputedStyle(el).visibility !== "hidden";

const make = (tag, text, style = "") => {
  const el = document.createElement(tag);
  el.textContent = text;
  el.style.cssText = style;
  return el;
};

/** Escribe como lo haría la persona, para que la página se entere. */
function write(el, value) {
  const proto = Object.getPrototypeOf(el);
  Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
  for (const type of ["input", "change"])
    el.dispatchEvent(new Event(type, { bubbles: true }));
}

function highlight(el) {
  el.style.outline = "3px solid #f0b429";
  el.style.outlineOffset = "3px";
}

/** Mete el PDF en un campo de archivo. */
function putFile(input, pdf) {
  const bytes = Uint8Array.from(atob(pdf.base64), (c) => c.charCodeAt(0));
  const files = new DataTransfer();
  files.items.add(new File([bytes], pdf.name, { type: "application/pdf" }));
  input.files = files.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Queda guardado hasta que la app lo confirme, aunque esté cerrada. */
async function reportSent(job_id) {
  const { sent = [] } = await chrome.storage.local.get("sent");
  const others = sent.filter((s) => s.job_id !== job_id);
  await chrome.storage.local.set({
    sent: [...others, { job_id, at: Date.now() }],
  });
}

const PANEL_ID = "job-agent-panel";
const TONES = {
  main: "#3568d4",
  good: "#2b7d4f",
  quiet: "#33415c",
};
let panelRoot = null;

function closePanel() {
  document.getElementById(PANEL_ID)?.remove();
  panelRoot = null;
}

/**
 * Pinta la tarjeta. `lines` son textos; `warn` va resaltado; `todo` es la
 * lista que le queda a la persona; `buttons` son [texto, tono, acción].
 */
function showPanel({ title, lines = [], todo = [], warn = "", buttons = [] }) {
  if (!panelRoot || !document.getElementById(PANEL_ID)) {
    const host = document.createElement("div");
    host.id = PANEL_ID;
    host.style.cssText =
      "position:fixed;right:16px;bottom:16px;z-index:2147483647";
    panelRoot = host.attachShadow({ mode: "closed" });
    document.body.append(host);
  }
  const card = make(
    "section",
    "",
    "width:300px;padding:16px;border-radius:14px;background:#131c2e;" +
      "color:#eef2fa;font:14px/1.45 system-ui;box-shadow:0 8px 30px #0007",
  );
  card.setAttribute("aria-label", "Job Agent");
  card.setAttribute("aria-live", "polite");
  card.append(make("strong", title));
  for (const line of lines)
    card.append(make("p", line, "margin:6px 0 0;overflow-wrap:anywhere"));
  if (todo.length) {
    const list = make("ul", "", "margin:6px 0 0;padding-left:18px");
    list.append(...todo.slice(0, 6).map((t) => make("li", t)));
    card.append(
      make("p", "Responde tú:", "margin:10px 0 0;font-weight:600"),
      list,
    );
  }
  if (warn) card.append(make("p", warn, "margin:10px 0 0;color:#ffd479"));
  const row = make(
    "div",
    "",
    "display:flex;flex-wrap:wrap;gap:8px;margin-top:12px",
  );
  for (const [text, tone, action] of buttons) {
    const button = make(
      "button",
      text,
      "font:600 13px system-ui;padding:8px 12px;border-radius:8px;border:0;" +
        `cursor:pointer;color:#fff;background:${TONES[tone]}`,
    );
    // Solo cuenta el clic real de la persona, no uno simulado por la página.
    button.onclick = (event) => event.isTrusted && action();
    row.append(button);
  }
  const note = make("p", "", "margin:8px 0 0;font-size:13px;color:#b9c4d9");
  card.append(row, note);
  panelRoot.replaceChildren(card);
  return (text) => {
    note.textContent = text;
  };
}

// ------------------------------------------------- recados con la app

/** Preguntas que no estaban preparadas: la app las responde con el perfil. */
const askApp = (job_id, texts) =>
  chrome.storage.local.set({
    ask: { job_id, questions: texts.slice(0, 15), at: Date.now() },
  });

/** Lo que contestó la persona, para reutilizarlo en las próximas. */
const teachApp = (job_id, answers) =>
  chrome.storage.local.set({ learned: { job_id, answers, at: Date.now() } });

const KEYS = ["current", "pdf", "ask", "learned", "next", "ct"];
const forget = () => chrome.storage.local.remove(KEYS);

let nextTimer = 0;

/** Pide a la app la siguiente oferta del mismo portal. */
async function askNext(job_id, portal, onStop) {
  const note = showPanel({
    title: "Buscando tu siguiente oferta…",
    buttons: [["Terminar", "quiet", onStop]],
  });
  clearTimeout(nextTimer);
  nextTimer = setTimeout(
    () => note("Abre Job Agent en otra pestaña y vuelve a intentarlo."),
    20000,
  );
  const { skipped = [] } = await chrome.storage.local.get("skipped");
  const seen = [
    ...skipped.filter((s) => Date.now() - s.at < 12 * VALID_FOR),
    { job_id, at: Date.now() },
  ];
  await chrome.storage.local.set({ skipped: seen });
  await chrome.storage.local.set({
    next: { after: seen.map((s) => s.job_id), portal, at: Date.now() },
  });
}

/** Lo que responde la app a `askNext`: otra oferta o que no quedan más. */
function onNextReply(changes, job_id, portal, onStop) {
  if (!nextTimer) return;
  const next = changes.current?.newValue;
  if (next?.url && next.job_id !== job_id) location.assign(next.url);
  if (!changes.next?.newValue?.empty) return;
  clearTimeout(nextTimer);
  showPanel({
    title: `No hay más ofertas de ${portal} por enviar`,
    lines: ["Prepara otras en Job Agent y vuelve cuando quieras."],
    buttons: [["Terminar", "quiet", onStop]],
  });
}

/**
 * Sigue la postulación que entregó la app mientras sea de esta página.
 * `isMine(url)` dice si lo es; `onApp(oferta)` corre al empezar y cada vez
 * que la app manda respuestas o el PDF.
 */
function follow({ isMine, portal, onApp }) {
  const store = chrome.storage.local;
  let job = null;
  const stop = async () => {
    job = null;
    closePanel();
    await forget();
  };
  const use = (next) => {
    if (!next?.url || Date.now() - next.at > VALID_FOR || !isMine(next.url))
      return;
    job = next;
    onApp(next);
  };
  chrome.storage.onChanged.addListener((changes) => {
    const next = changes.current?.newValue;
    if (next && (!job || next.job_id === job.job_id)) use(next);
    else if (job) onNextReply(changes, job.job_id, portal, stop);
    if (job && changes.pdf?.newValue) onApp(job);
  });
  void store.get("current").then(({ current }) => {
    if (current && Date.now() - current.at > VALID_FOR) void forget();
    else use(current);
  });
  return { stop };
}
