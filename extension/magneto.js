// Magneto: resalta "Aplicar" y contesta el chat de preguntas. La empresa
// recibe el perfil de Magneto, así que aquí no se sube ningún PDF.
// "Aplicar" y "Enviar respuestas" los toca siempre la persona. Dentro del
// chat sí se guarda cada respuesta, porque solo así muestra la siguiente;
// nada llega a la empresa hasta "Enviar respuestas".
(() => {
  const SENT = /se ha enviado tu aplicaci[oó]n|ya presentaste el cuestionario/i;
  const PENDING = /tu aplicaci[oó]n quedar[aá] pendiente/i;

  const idOf = (url) => url.split(/[?#]/)[0].match(/-(\d+)\/?$/)?.[1] ?? "";
  const here = () => idOf(location.href);

  let current = null;
  let applied = false; // La persona tocó "Aplicar" en esta página.
  let reported = false;
  const asked = new Set();
  const filled = new Map();

  const { stop } = follow({
    portal: "Magneto",
    isMine: (url) =>
      new URL(url).hostname === "www.magneto365.com" && idOf(url) === here(),
    onApp(next) {
      const first = !current;
      current = next;
      if (first)
        new MutationObserver(later).observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ["disabled"],
        });
      run();
    },
  });

  let timer = 0;
  function later() {
    clearTimeout(timer);
    timer = setTimeout(run, 400);
  }

  const find = (part, root = document) => [
    ...root.querySelectorAll(`[class*="${part}"]`),
  ];
  const leaves = (root) =>
    [...root.querySelectorAll("*")]
      .filter((el) => !el.children.length && clean(el.textContent))
      .map((el) => clean(el.textContent));

  /** Cada pregunta del chat con sus campos, si aún no está contestada. */
  function readChat() {
    return find("question_question_bot").map((bot) => {
      const box = bot.parentElement.closest(
        '[class*="questionnaire_question_question"]',
      );
      const options = box ? [...box.querySelectorAll("label")] : [];
      const open = box?.querySelector("textarea") ?? null;
      const answered = !!box && !open && !options.length;
      return {
        text: leaves(bot)[0] ?? "",
        box,
        open,
        options,
        answer: answered
          ? leaves(box)
              .filter((t) => !leaves(bot).includes(t))
              .join(", ")
          : "",
      };
    });
  }

  function fillOne(q) {
    if (!q.text || filled.has(q.text)) return;
    const answer = answerFor(q.text, current.questions);
    if (!answer) return;
    if (q.open) {
      if (q.open.value.trim()) return;
      const max = q.open.maxLength > 0 ? q.open.maxLength : 140;
      const value = answer.slice(0, max);
      write(q.open, value);
      filled.set(q.text, value);
      // La página necesita un instante para enterarse de lo escrito.
      setTimeout(
        () => q.box.querySelector('button[class*="short_button"]')?.click(),
        300,
      );
      return;
    }
    const at = optionFor(
      answer,
      q.options.map((o) => clean(o.textContent)),
    );
    if (at === null) return;
    const input = q.options[at].querySelector("input");
    if (!input || input.checked) return;
    filled.set(q.text, clean(q.options[at].textContent));
    input.click();
    if (input.type === "checkbox")
      setTimeout(
        () => q.box.querySelector('button[class*="continue-button"]')?.click(),
        300,
      );
  }

  /** Si la oferta trae preguntas, "Aplicar" todavía no envía. */
  function hasQuestions() {
    for (const { textContent: text } of document.scripts) {
      const at = text.indexOf(`selectedJob\\":{\\"id\\":${here()},`);
      const flag =
        at >= 0 &&
        text.slice(at).match(/hasPrefilterQuestionnaire\\":(true|false)/);
      if (flag) return flag[1] === "true";
    }
    return null;
  }

  const appliedLabel = () =>
    find("status-label").some(
      (el) => visible(el) && /ya aplicaste/i.test(el.textContent),
    );

  const nextButtons = () => [
    [
      "Siguiente oferta",
      "good",
      () => void askNext(current.job_id, "magneto", stop),
    ],
    ["Terminar", "quiet", () => void stop()],
  ];

  let last = "";
  function paint(state) {
    const key = JSON.stringify({
      ...state,
      buttons: state.buttons.map((b) => b[0]),
    });
    if (key !== last || !document.getElementById(PANEL_ID)) showPanel(state);
    last = key;
  }

  function run() {
    // Si la persona pasó a otra oferta, esta tarjeta ya no aplica.
    if (!current || reported) return;
    if (here() !== idOf(current.url)) return closePanel();
    const said = document.body.innerText;
    if (applied && SENT.test(said)) {
      reported = true;
      void reportSent(current.job_id);
      return paint({
        title: "¡Postulación enviada!",
        lines: [current.title],
        buttons: nextButtons(),
      });
    }
    if (applied && PENDING.test(said))
      return paint({
        title: current.title,
        lines: [
          "Magneto no la envía todavía: te pide completar datos de tu perfil de allá.",
        ],
        buttons: nextButtons(),
      });
    const chat = readChat();
    if (chat.length) return chatStep(chat);
    // Magneto lo muestra también cuando la postulación quedó a medias.
    if (appliedLabel())
      return paint({
        title: current.title,
        lines: [
          "Magneto dice que ya aplicaste. Compruébalo en Mis procesos antes de marcarla.",
        ],
        buttons: [
          [
            "Ya la envié",
            "good",
            async () => {
              await reportSent(current.job_id);
              void askNext(current.job_id, "magneto", stop);
            },
          ],
          ...nextButtons(),
        ],
      });
    // Si se toca "Aplicar" sin sesión, Magneto puede enviarla sola al volver.
    const login = [...document.querySelectorAll('a[href*="/sign-in"]')].find(
      visible,
    );
    if (login) {
      highlight(login);
      return paint({
        title: current.title,
        lines: ["Primero inicia sesión en Magneto y vuelve a esta oferta."],
        warn: "No toques Aplicar todavía: podría enviarla al entrar, sin que la revises.",
        buttons: [nextButtons()[1]],
      });
    }
    const buttons = find("apply-btn").filter(
      (el) => el.tagName === "BUTTON" && visible(el),
    );
    buttons.forEach(highlight);
    const questions = hasQuestions();
    paint({
      title: current.title,
      lines: [
        "La empresa verá tu perfil de Magneto, no el PDF. Tenlo al día.",
        questions
          ? "Da clic en Aplicar: esta oferta trae preguntas y las contestamos con tu perfil."
          : "Da clic en Aplicar cuando quieras enviarla.",
      ],
      warn: questions
        ? ""
        : "Ese clic puede enviar tu postulación de inmediato.",
      buttons: [
        ["Saltar esta oferta", "quiet", nextButtons()[0][2]],
        nextButtons()[1],
      ],
    });
  }

  function chatStep(chat) {
    const waiting = chat.filter((q) => q.open || q.options.length);
    waiting.forEach(fillOne);
    const missing = waiting
      .filter((q) => q.text && !filled.has(q.text))
      .map((q) => q.text);
    const fresh = missing.filter((text) => !asked.has(text));
    if (fresh.length) {
      fresh.forEach((text) => asked.add(text));
      void askApp(current.job_id, fresh);
    }
    const send = find("chat__submit").find(visible);
    const ready = send && !send.disabled;
    if (ready) highlight(send);
    paint({
      title: current.title,
      lines: [
        filled.size
          ? `Contestamos ${filled.size} con tu perfil. Revísalas: con el lápiz puedes cambiarlas.`
          : "Contestamos las preguntas a medida que aparecen…",
      ],
      todo: missing,
      warn: ready
        ? "Cuando todo esté bien, da tú el clic en Enviar respuestas."
        : "",
      buttons: [["Terminar", "quiet", () => void stop()]],
    });
  }

  document.addEventListener(
    "click",
    (event) => {
      if (!current || !event.isTrusted) return;
      const button = event.target.closest?.("button");
      if (!button) return;
      if (button.matches('[class*="apply-btn"]')) applied = true;
      if (!button.matches('[class*="chat__submit"]')) return;
      applied = true;
      const answers = readChat()
        .filter((q) => q.answer && q.answer !== filled.get(q.text))
        .map(({ text, answer }) => ({ text, answer }));
      if (answers.length) void teachApp(current.job_id, answers);
    },
    true,
  );
})();
