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
