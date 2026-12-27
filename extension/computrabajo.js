// Computrabajo, paso a paso, en la sesión de la persona:
//   1. sube el PDF de esta oferta y lo deja como principal, porque la
//      empresa recibe el que esté marcado;
//   2. vuelve a la oferta y resalta su botón "Aplicar";
//   3. si la empresa hace preguntas, las llena y resalta el envío;
//   4. al confirmarse, deja otra vez el PDF que estaba antes.
// Los clics que envían ("Aplicar" y "Enviar mi HdV") son de la persona:
// este archivo nunca los da. Tampoco borra un archivo sin que lo pida.
(() => {
  const DOCS = "https://candidato.co.computrabajo.com/candidate/cv/uploadcv";
  const MAX_DOCS = 10;
  const MAX_ANSWER = 500;
  const SENT =
    /te has postulado|ya (te )?postulaste|postulaci[oó]n (enviada|realizada|exitosa)|hoja de vida (fue )?enviada|has aplicado|aplicaste (a|correctamente)/i;
  const SEND = /^(enviar|postular|aplicar|continuar|finalizar)/;

  const store = chrome.storage.local;
  const path = location.pathname.toLowerCase();
  const onDocs = location.href.toLowerCase().startsWith(DOCS);
  const onCandidate = location.hostname === "candidato.co.computrabajo.com";
  const onLogin = () =>
    /^\/(acceso|login)/.test(path) ||
    [...document.querySelectorAll('input[type="password"]')].some(visible);

  let current = null; // Lo que preparó la app.
  let ct = null; // En qué paso va esta oferta.

  /** El código con el que Computrabajo nombra la oferta. */
  const codeOf = (url) =>
    url
      .split(/[?#]/)[0]
      .match(/-([0-9a-f]{16,})\/?$/i)?.[1]
      .toUpperCase() ?? "";
  const targetOf = (link) =>
    (link.dataset.hrefOfferApply ?? "")
      .match(/[?&]oi=([0-9a-f]+)/i)?.[1]
      .toUpperCase() ?? "";
  const isOffer = () => codeOf(location.href) === codeOf(current.url);

  async function save(patch) {
    ct = { ...ct, ...patch };
    await store.set({ ct });
  }

  const go = (url) => location.assign(url);

  // Solo la pestaña de esta oferta cambia de página sola: si la persona
  // mira otras ofertas aparte, esas pestañas no se tocan.
  const TAB = "job-agent-tab";
  const claimTab = () => sessionStorage.setItem(TAB, current.job_id);
  const ourTab = () => sessionStorage.getItem(TAB) === current.job_id;

  async function leave() {
    await store.remove(["current", "pdf", "ask", "learned", "next", "ct"]);
    closePanel();
  }

  const LEAVE = ["Dejar esta oferta", "quiet", () => void finish()];

  function stuck(line, extra = []) {
    showPanel({
      title: current.title,
      lines: [line],
      buttons: [
        ...extra,
        [
          "Seguir sin cambiar el PDF",
          "quiet",
          async () => {
            await save({ phase: "ready", skippedPdf: true });
            go(current.url);
          },
        ],
        LEAVE,
      ],
    });
  }

  // ------------------------------------------------ hojas de vida subidas

  const docs = () =>
    [...document.querySelectorAll("input[name=rbPrincipal]")].map((radio) => ({
      id: radio.value,
      radio,
      main: radio.checked,
      name: clean(
        radio.closest("ul")?.querySelector("a[data-filecandidateid]")
          ?.textContent,
      ),
    }));
  // El "0" es la opción de no adjuntar nada.
  const files = () => docs().filter((d) => d.id && d.id !== "0");

  /** Marca un PDF como principal; la página se recarga sola. */
  async function choose(id) {
    const doc = docs().find((d) => d.id === id);
    if (!doc) return false;
    if (doc.main) return true;
    if ((ct.choosing ?? 0) >= 2) return false;
    await save({ choosing: (ct.choosing ?? 0) + 1 });
    doc.radio.click();
    return null;
  }

  async function removeDoc(doc) {
    document
      .querySelector(
        `[id="it-delete"][data-filecandidateid="${CSS.escape(doc.id)}"]`,
      )
      ?.click();
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 300));
      const confirm = document.querySelector("#btDelete");
      if (confirm && visible(confirm)) {
        confirm.click();
        return;
      }
    }
    stuck(`No pudimos borrar «${doc.name}». Bórrala tú en esta página.`);
  }

  async function uploadStep() {
    const list = files();
    const { mine = [], pdf } = await store.get(["mine", "pdf"]);
    if (!ct.before) {
      // El principal de la persona, para devolverlo al final. Si es uno
      // que subimos nosotros, sigue valiendo el que ya se había anotado.
      const main = docs().find((d) => d.main);
      if (main && !mine.some((m) => m.id === main.id))
        await store.set({ general: main.id });
      await save({ before: list.map((d) => d.id) });
    }
    const added = list.find((d) => !ct.before.includes(d.id));
    if (added) {
      if (!mine.some((m) => m.id === added.id))
        await store.set({
          mine: [...mine, { id: added.id, name: added.name }],
        });
      const done = await choose(added.id);
      if (done === null) return waiting("Dejándola como principal…");
      if (!done)
        return stuck("Computrabajo no dejó marcar tu PDF como principal.");
      await save({ phase: "ready", pdfId: added.id });
      return go(current.url);
    }
    if (pdf?.job_id !== current.job_id)
      return stuck(
        "Esperando el PDF de esta oferta. Deja abierta la pestaña de Job Agent.",
      );
    if (list.length >= MAX_DOCS) {
      const old = mine.find((m) => list.some((d) => d.id === m.id));
      return stuck(
        `Computrabajo solo guarda ${MAX_DOCS} archivos y ya están llenos. ` +
          (old ? "" : "Borra uno en esta página para seguir."),
        old
          ? [
              [
                `Borrar «${old.name}» y seguir`,
                "main",
                async () => {
                  await save({ before: null });
                  await removeDoc(old);
                },
              ],
            ]
          : [],
      );
    }
    const input = document.querySelector("[input-file]");
    if (!input || ct.uploads) {
      const reason = clean(document.querySelector("#it-error")?.textContent);
      return stuck(
        `Computrabajo no recibió el PDF${reason ? `: ${reason}` : "."}`,
        [
          [
            "Intentar otra vez",
            "main",
            async () => {
              await save({ uploads: 0 });
              location.reload();
            },
          ],
        ],
      );
    }
    await save({ uploads: 1 });
    waiting("Subiendo tu hoja de vida para esta oferta…");
    putFile(input, pdf); // La página envía el archivo sola al recibirlo.
    setTimeout(() => void uploadStep(), 30000);
  }

  const waiting = (line) =>
    showPanel({ title: current.title, lines: [line], buttons: [LEAVE] });

  async function restoreStep() {
    const { general } = await store.get("general");
    const done = general ? await choose(general) : true;
    if (done === null) return;
    await save({ phase: "done", kept: !done });
    donePanel();
  }

  // -------------------------------------------------------------- la oferta

  function offerStep() {
    if (alreadySent()) return void confirmed();
    const own = [
      ...document.querySelectorAll("a[data-href-offer-apply]"),
    ].filter((a) => targetOf(a) === codeOf(current.url));
    const shown = own.filter(visible);
    if (!shown.length)
      return showPanel({
        title: current.title,
        lines: [
          "No encontramos el botón Aplicar de esta oferta. Puede que ya haya cerrado.",
        ],
        warn: "Si ves otras ofertas abajo, no son la que elegiste.",
        buttons: [
          ["Siguiente oferta", "main", () => void askNext()],
          ["Terminar", "quiet", () => void finish()],
        ],
      });
    shown.forEach(highlight);
    showPanel({
      title: current.title,
      lines: [
        ct.skippedPdf
          ? "La empresa recibirá el PDF que tienes como principal en Computrabajo."
          : "Tu hoja de vida para esta oferta ya quedó como principal.",
        "Da clic en Aplicar. Si la empresa hace preguntas, las llenamos en la página que sigue.",
      ],
      warn: "Si no hay preguntas, ese clic envía tu postulación de inmediato.",
      buttons: [
        ["Saltar esta oferta", "quiet", () => void askNext()],
        ["Terminar", "quiet", () => void finish()],
      ],
    });
  }

  // La página lo muestra solo cuando la persona ya se postuló.
  const alreadySent = () =>
    [...document.querySelectorAll("[already-applied-btn]")].some(visible);

  // Y la página que sigue a "Aplicar" lo dice en su texto.
  const saysSent = () =>
    onCandidate &&
    ct.clicked === codeOf(current.url) &&
    (path.includes("/apply-exists") || SENT.test(document.body.innerText));

  // Qué "Aplicar" tocó la persona: el de una oferta parecida no cuenta.
  document.addEventListener(
    "click",
    (event) => {
      const link = event.target.closest?.("a[data-href-offer-apply]");
      if (link && ct && event.isTrusted) void save({ clicked: targetOf(link) });
    },
    true,
  );

  // ------------------------------------------------------------- preguntas

  const kq = (i, field) =>
    document.querySelectorAll(`[name="KillerQuestions[${i}].${field}"]`);

  function readQuestions() {
    const out = [];
    for (let i = 0; kq(i, "Title").length; i++) {
      const open = kq(i, "OpenQuestion")[0];
      const radios = [...kq(i, "ClosedQuestion")];
      out.push({
        text: clean(kq(i, "Title")[0].value),
        open,
        radios,
        labels: radios.map((r) =>
          clean(
            r.closest("label")?.querySelector(".label_box")?.textContent ||
              r.closest("label")?.textContent ||
              r.value,
          ),
        ),
      });
    }
    return out;
  }

  const answerOf = ({ open, radios, labels }) =>
    open
      ? open.value.trim()
      : (labels[radios.findIndex((r) => r.checked)] ?? "");

  const asked = new Set();
  const filled = new Map();

  function questionsStep() {
    const questions = readQuestions();
    for (const q of questions) {
      if (answerOf(q)) continue;
      // Si la persona borró lo que pusimos, no se vuelve a escribir.
      if (filled.has(q.text)) continue;
      const answer = answerFor(q.text, current.questions);
      if (!answer) continue;
      if (q.open) write(q.open, answer.slice(0, MAX_ANSWER));
      else {
        const at = optionFor(answer, q.labels);
        if (at === null) continue;
        q.radios[at].click();
      }
      filled.set(q.text, answerOf(q));
    }
    const missing = questions.filter((q) => !answerOf(q)).map((q) => q.text);
    // Lo que no estaba preparado lo responde la app con el perfil.
    const fresh = missing.filter((text) => text && !asked.has(text));
    if (fresh.length) {
      fresh.forEach((text) => asked.add(text));
      void store.set({
        ask: {
          job_id: current.job_id,
          questions: fresh.slice(0, 15),
          at: Date.now(),
        },
      });
    }
    const form = questions[0]?.open?.form ?? questions[0]?.radios[0]?.form;
    for (const el of form?.querySelectorAll(
      "button, a.b_primary, input[type=submit]",
    ) ?? [])
      if (visible(el) && SEND.test(plain(el.value || el.textContent)))
        highlight(el);
    showPanel({
      title: current.title,
      lines: [
        filled.size
          ? `Llenamos ${filled.size} de ${questions.length} con tu perfil. Revísalas.`
          : "Buscamos las respuestas en tu perfil…",
      ],
      todo: missing,
      warn: "Cuando todo esté bien, da tú el clic en el botón resaltado: ahí se envía.",
      buttons: [LEAVE],
    });
    return { form, questions };
  }

  function watchQuestions() {
    const { form } = questionsStep();
    form?.addEventListener("input", () => questionsStep());
    form?.addEventListener("change", () => questionsStep());
    // Lo que la persona escribió sirve para las próximas ofertas.
    form?.addEventListener("submit", () => {
      const answers = readQuestions()
        .map((q) => ({ text: q.text, answer: answerOf(q) }))
        .filter((a) => a.answer && a.answer !== filled.get(a.text));
      if (answers.length)
        void store.set({
          learned: { job_id: current.job_id, answers, at: Date.now() },
        });
    });
  }

  // ----------------------------------------------------------------- cierre

  async function confirmed() {
    if (ct.phase !== "sent") {
      await reportSent(current.job_id);
      await save({ phase: "sent", choosing: 0 });
    }
    if (ct.skippedPdf || !ct.pdfId) {
      await save({ phase: "done" });
      return donePanel();
    }
    showPanel({
      title: current.title,
      lines: [
        "Postulación enviada. Dejamos otra vez como principal la hoja de vida que tenías…",
      ],
    });
    setTimeout(() => go(DOCS), 2500);
  }

  function donePanel() {
    showPanel({
      title: ct.sent === false ? "Oferta sin enviar" : "¡Postulación enviada!",
      lines: [
        current.title,
        ct.kept
          ? "No pudimos dejar tu hoja de vida anterior como principal: elígela en Computrabajo."
          : "Tu hoja de vida de siempre quedó como principal.",
      ],
      buttons: [
        ["Siguiente oferta", "good", () => void askNext()],
        ["Terminar", "quiet", () => void leave()],
      ],
    });
  }

  /** Quedó una oferta a medias: ofrece volver a la hoja de vida de antes. */
  async function offerRestore() {
    if (!onDocs) return;
    const { mine = [], general } = await store.get(["mine", "general"]);
    const main = docs().find((d) => d.main);
    if (!general || !mine.some((m) => m.id === main?.id)) return;
    const before = docs().find((d) => d.id === general);
    if (!before) return;
    showPanel({
      title: "Tu hoja de vida principal",
      lines: [`Ahora está marcada «${main.name}», que era para una oferta.`],
      buttons: [
        ["Volver a la de antes", "main", () => before.radio.click()],
        ["Dejarla así", "quiet", closePanel],
      ],
    });
  }

  /** Deja la oferta sin enviarla, pero con su hoja de vida de antes. */
  async function finish() {
    if (ct.phase === "done" || !ct.before) return leave();
    await save({ phase: "sent", sent: false, choosing: 0 });
    if (onDocs) return restoreStep();
    go(DOCS);
  }

  let nextTimer = 0;
  async function askNext() {
    const note = showPanel({
      title: "Buscando tu siguiente oferta…",
      buttons: [["Terminar", "quiet", () => void finish()]],
    });
    clearTimeout(nextTimer);
    nextTimer = setTimeout(
      () => note("Abre Job Agent en otra pestaña y vuelve a intentarlo."),
      20000,
    );
    const { skipped = [] } = await store.get("skipped");
    const seen = [
      ...skipped.filter((s) => Date.now() - s.at < 12 * VALID_FOR),
      { job_id: current.job_id, at: Date.now() },
    ];
    await store.set({ skipped: seen });
    await store.set({
      next: { after: seen.map((s) => s.job_id), at: Date.now() },
    });
  }

  // ---------------------------------------------------------------- reparto

  async function route() {
    if (isOffer() || onLogin()) claimTab();
    if (onLogin()) {
      showPanel({
        title: current.title,
        lines: [
          "Entra a tu cuenta de Computrabajo. Después seguimos solos con esta oferta.",
        ],
        warn: "Job Agent no ve ni guarda tu contraseña.",
      });
      return;
    }
    if (ct.phase === "done") {
      if (onDocs) donePanel();
      return;
    }
    if (ct.phase === "sent") {
      if (onDocs) return restoreStep();
      if (isOffer()) return confirmed();
      return;
    }
    if (ct.phase === "cv") {
      if (onDocs) return uploadStep();
      const { pdf } = await store.get("pdf");
      if (pdf?.job_id !== current.job_id) {
        if (!isOffer()) return;
        if (alreadySent()) return confirmed();
        return stuck("Esperando el PDF de esta oferta…");
      }
      if (isOffer() && alreadySent()) return confirmed();
      if (!ourTab()) return;
      if ((ct.trips ?? 0) >= 3)
        return stuck("No pudimos abrir tus hojas de vida en Computrabajo.", [
          [
            "Intentar otra vez",
            "main",
            async () => {
              await save({ trips: 0 });
              go(DOCS);
            },
          ],
        ]);
      await save({ trips: (ct.trips ?? 0) + 1 });
      waiting("Vamos a subir tu hoja de vida para esta oferta…");
      return go(DOCS);
    }
    // phase "ready"
    if (isOffer()) return offerStep();
    if (ct.clicked !== codeOf(current.url)) return;
    if (kq(0, "Title").length) return watchQuestions();
    if (saysSent()) return confirmed();
    if (/^\/(match|candidate\/(kq|apply))/.test(path))
      showPanel({
        title: current.title,
        lines: ["Revisa en la oferta si la postulación quedó enviada."],
        buttons: [["Volver a la oferta", "main", () => go(current.url)], LEAVE],
      });
  }

  async function start(next) {
    if (!next?.url || Date.now() - next.at > VALID_FOR) return;
    let host = "";
    try {
      host = new URL(next.url).hostname;
    } catch {
      return;
    }
    if (host !== "co.computrabajo.com" || !codeOf(next.url)) return;
    current = next;
    const { ct: saved } = await store.get("ct");
    ct =
      saved?.job_id === next.job_id
        ? saved
        : { job_id: next.job_id, phase: "cv" };
    await route();
    // El aviso de "Postulado" aparece un momento después de cargar.
    for (const wait of [1500, 4000])
      setTimeout(() => {
        if (ct.phase !== "ready") return;
        if ((isOffer() && alreadySent()) || saysSent()) void confirmed();
      }, wait);
  }

  chrome.storage.onChanged.addListener((changes) => {
    const next = changes.current?.newValue;
    if (!current) {
      // La pestaña cargó antes de que la app terminara de entregarla.
      if (next?.url && codeOf(next.url) === codeOf(location.href))
        void start(next);
      return;
    }
    if (next && next.job_id === current.job_id) {
      current = next;
      if (ct.phase === "ready" && kq(0, "Title").length) questionsStep();
    } else if (next && nextTimer) {
      // La app entregó la siguiente: esta misma pestaña la abre.
      go(next.url);
    }
    if (changes.pdf?.newValue && ct.phase === "cv") void route();
    if (changes.next?.newValue?.empty && nextTimer) {
      clearTimeout(nextTimer);
      showPanel({
        title: "No hay más ofertas de Computrabajo por enviar",
        lines: ["Prepara otras en Job Agent y vuelve cuando quieras."],
        buttons: [["Terminar", "quiet", () => void finish()]],
      });
    }
  });

  void store.get("current").then(({ current: saved }) => {
    if (saved && Date.now() - saved.at > VALID_FOR)
      void store.remove(["current", "pdf", "ask", "learned", "next", "ct"]);
    else if (saved) return void start(saved);
    void offerRestore();
  });
})();
