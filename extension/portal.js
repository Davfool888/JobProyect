// Llena la postulación en el portal. Nunca envía: el último clic es de
// la persona, y el botón de enviar solo se resalta.
(() => {
  const SEND =
    /^(postular(me|se)?( a (la |esta )?oferta)?|aplicar( a (la|esta) oferta)?|aplicar ahora|enviar.*|inscribirme|finalizar)$/;
  const SKIP =
    /buscar|correo|e ?mail|contrasena|clave|celular|telefono|documento|cedula/;

  const FIELD = "input, select, textarea";

  // El número con el que elempleo nombra la oferta, al final de su dirección.
  const idOf = (url) =>
    url.split(/[?#]/)[0].match(/\/ofertas-trabajo\/.*-(\d+)\/?$/)?.[1] ?? "";

  let current = null;
  const filled = new Set();
  const asked = new Set();

  function ownLabel(el) {
    const by = el.getAttribute("aria-labelledby");
    const named = by
      ?.split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent)
      .join(" ");
    return clean(
      named ||
        el.getAttribute("aria-label") ||
        [...(el.labels ?? [])].map((l) => l.textContent).join(" "),
    );
  }

  /** La pregunta escrita justo antes del campo o de su grupo. */
  function questionOf(el, group = [el]) {
    const single = group.length === 1 ? ownLabel(el) : "";
    if (single) return single;
    const legend = el.closest("fieldset")?.querySelector("legend");
    if (legend && group.length > 1) return clean(legend.textContent);
    // En un grupo se empieza donde ya caben todas sus opciones.
    let node = el;
    while (
      node.parentElement &&
      !group.every((x) => node.parentElement.contains(x))
    )
      node = node.parentElement;
    for (let up = 0; node && up < 5; up++, node = node.parentElement) {
      let prev = node.previousElementSibling;
      for (; prev; prev = prev.previousElementSibling) {
        // Otro campo: lo que sigue hacia arriba ya no es de este.
        if (prev.matches(FIELD) || prev.querySelector(FIELD))
          return clean(el.placeholder);
        const text = clean(prev.textContent);
        if (text.length > 3 && text.length < 300) return text;
      }
    }
    return clean(el.placeholder);
  }

  function fill() {
    // En una página de inicio de sesión no se toca nada.
    if (document.querySelector('input[type="password"]')) return [];
    const missing = [];
    const seen = new Set();
    const fields = document.querySelectorAll(
      "textarea, select, input:not([type]), input[type=text], " +
        "input[type=number], input[type=radio]",
    );
    for (const el of fields) {
      if (el.disabled || el.readOnly || seen.has(el)) continue;
      if (el.closest('header, nav, footer, [role="search"]')) continue;
      const radio = el.type === "radio";
      if (!radio && !visible(el)) continue;
      const group = radio
        ? [...document.getElementsByName(el.name)].filter(
            (x) => x.type === "radio" && x.form === el.form,
          )
        : [el];
      group.forEach((x) => seen.add(x));
      const label = questionOf(el, group);
      if (!label || SKIP.test(plain(label))) continue;
      const done = radio ? group.some((x) => x.checked) : el.value.trim();
      if (done && !(el.tagName === "SELECT" && el.selectedIndex === 0))
        continue;
      const answer = answerFor(label, current.questions);
      let ok = false;
      if (answer && radio) {
        const at = optionFor(answer, group.map(ownLabel));
        if (at !== null) group[at].click();
        ok = at !== null;
      } else if (answer && el.tagName === "SELECT") {
        const at = optionFor(
          answer,
          [...el.options].map((o) => o.text),
        );
        if (at !== null) write(el, el.options[at].value);
        ok = at !== null;
      } else if (answer) {
        const value = el.type === "number" ? asNumber(answer, label) : answer;
        if (value) write(el, value);
        ok = !!value;
      }
      if (ok) {
        filled.add(label);
        group[0].style.outline = "2px solid #2f9e5f";
      } else if (/\?|^¿/.test(label) || el.required) missing.push(label);
    }
    return [...new Set(missing)];
  }

  function markSend() {
    for (const el of document.querySelectorAll(
      "button, a, input[type=submit]",
    )) {
      if (!visible(el) || !SEND.test(plain(el.value || el.textContent)))
        continue;
      highlight(el);
    }
  }

  async function attachPdf(say) {
    const { pdf } = await chrome.storage.local.get("pdf");
    const input = [...document.querySelectorAll("input[type=file]")].find(
      (x) => !x.disabled && (!x.accept || /pdf/i.test(x.accept)),
    );
    if (pdf?.job_id !== current.job_id) {
      say("El PDF todavía no está listo en Job Agent.");
      return;
    }
    if (!input) {
      say("Esta página no tiene dónde adjuntar un archivo.");
      return;
    }
    putFile(input, pdf);
    say("PDF adjuntado. Revísalo antes de enviar.");
  }

  function paint(missing) {
    const next = () => {
      const { job_id } = current;
      pause();
      waitingAfter = job_id;
      void askNext(job_id, "elempleo", () => void leave());
    };
    const buttons = [
      [
        "Ya la envié",
        "good",
        async () => {
          await reportSent(current.job_id);
          next();
        },
      ],
      ["Saltar esta oferta", "quiet", next],
      ["Terminar", "quiet", () => void leave()],
    ];
    if (document.querySelector("input[type=file]"))
      buttons.unshift(["Adjuntar mi PDF", "main", () => void attachPdf(say)]);
    const say = showPanel({
      title: current.title || "Tu postulación",
      lines: [
        filled.size
          ? `Llenamos ${filled.size} ${filled.size === 1 ? "respuesta" : "respuestas"} con lo que preparaste.`
          : "Si el portal hace preguntas, las llenamos con lo que preparaste.",
      ],
      todo: missing,
      warn: "Revisa todo y da tú el clic en el botón resaltado. En algunas ofertas ese clic envía de inmediato.",
      buttons,
    });
  }

  let last = "";
  function run() {
    if (!current) return;
    const missing = fill();
    markSend();
    // Lo que el portal pregunta y no estaba preparado lo responde la app.
    const fresh = missing.filter((m) => /\?|^¿/.test(m) && !asked.has(m));
    if (fresh.length) {
      fresh.forEach((m) => asked.add(m));
      void chrome.storage.local.set({
        ask: {
          job_id: current.job_id,
          questions: fresh.slice(0, 15),
          at: Date.now(),
        },
      });
    }
    const state = JSON.stringify([
      missing,
      filled.size,
      !!document.querySelector("input[type=file]"),
    ]);
    if (state !== last) paint(missing);
    last = state;
  }

  let timer = 0;
  const watcher = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(run, 500);
  });

  let waitingAfter = ""; // Oferta tras la que se pidió la siguiente.

  function pause() {
    current = null;
    watcher.disconnect();
    clearTimeout(timer);
    last = "";
  }

  async function leave() {
    pause();
    waitingAfter = "";
    closePanel();
    await forget();
  }

  const site = (host) => host.split(".").slice(-2).join(".");

  function use(next) {
    if (!next || Date.now() - next.at > VALID_FOR) return;
    if (site(new URL(next.url).hostname) !== site(location.hostname)) return;
    // La página de otra oferta no se llena con las respuestas de esta.
    const here = idOf(location.href);
    if (here && here !== idOf(next.url)) return;
    if (!current)
      watcher.observe(document.body, { childList: true, subtree: true });
    current = next;
    run();
  }

  chrome.storage.onChanged.addListener((changes) => {
    const next = changes.current?.newValue;
    if (waitingAfter)
      return onNextReply(changes, waitingAfter, "elempleo", () => void leave());
    // Llegaron respuestas nuevas para la misma postulación, o esta página
    // cargó antes de que la app terminara de entregarla.
    if (current ? next?.job_id === current.job_id : next && idOf(location.href))
      use(next);
  });
  void chrome.storage.local.get("current").then(({ current: saved }) => {
    if (saved && Date.now() - saved.at > VALID_FOR)
      void forget();
    else use(saved);
  });
})();
