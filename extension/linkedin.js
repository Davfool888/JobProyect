// LinkedIn, "Solicitud sencilla": llena los campos vacíos de cada paso.
// Aquí no se da ningún clic en los botones de LinkedIn, ni siquiera en
// "Siguiente": LinkedIn prohíbe los métodos automáticos y puede cerrar la
// cuenta. La persona avanza, adjunta y envía.
(() => {
  const NAV =
    /^(siguiente|next|continuar|continue|revisar|review|enviar solicitud|submit application)/;
  const SUBMIT = /^(enviar solicitud|submit application)/;
  const EASY = /^(solicitud sencilla|easy apply)/;
  const SENT =
    /se envi[oó] tu solicitud|tu solicitud se (ha )?envi[oó]|se ha enviado tu solicitud|application was sent/i;
  const SKIP =
    /correo|e ?mail|telefono|celular|phone|mobile|pais|country|documento|cedula|nombre|name|contrasena|password/;

  const idOf = (url) => {
    const { pathname, searchParams } = new URL(url);
    return (
      pathname.match(/\/jobs\/view\/(?:[^/]*-)?(\d{6,})/)?.[1] ??
      searchParams.get("currentJobId") ??
      ""
    );
  };
  // Sin sesión, LinkedIn manda a otra página y anota allí la oferta.
  const onWall = () =>
    /^\/(authwall|login|signup|uas\/login)/.test(location.pathname);
  const here = () => {
    if (!onWall()) return idOf(location.href);
    const params = new URLSearchParams(location.search);
    const back = params.get("sessionRedirect") ?? params.get("session_redirect");
    return back ? idOf(new URL(back, location.origin).href) : "";
  };

  let current = null;
  let submitted = false;
  let sent = false;
  const asked = new Set();
  const filled = new Map();

  const { stop } = follow({
    portal: "LinkedIn",
    isMine: (url) =>
      new URL(url).hostname.endsWith("linkedin.com") && idOf(url) === here(),
    onApp(next) {
      const first = !current;
      current = next;
      // Sus ventanas viven en zonas que un observador no ve: se revisa.
      if (first) setInterval(run, 1200);
      run();
    },
  });

  /** La página y las zonas aparte donde LinkedIn dibuja sus ventanas. */
  const roots = () => [
    document,
    ...[...document.querySelectorAll("*")]
      .map((el) => el.shadowRoot)
      .filter(Boolean),
  ];
  const all = (selector) =>
    roots().flatMap((root) => [...root.querySelectorAll(selector)]);
  const nameOf = (el) => plain(el.getAttribute("aria-label") || el.textContent);
  const buttons = (root, re) =>
    [...root.querySelectorAll("button")].filter(
      (b) =>
        visible(b) && (re.test(plain(b.textContent)) || re.test(nameOf(b))),
    );

  const form = () =>
    all('[role="dialog"], dialog[open]').findLast(
      (d) => visible(d) && buttons(d, NAV).length,
    );

  // ---------------------------------------------------------------- campos

  function labelOf(el) {
    return clean(
      el.getAttribute("aria-label") ||
        [...(el.labels ?? [])].map((l) => l.textContent).join(" ") ||
        el.closest("fieldset")?.querySelector("legend")?.textContent,
    ).replace(/\s*(\*|Obligatorio|Required)$/i, "");
  }

  /** El texto junto a un radio, cuando su etiqueta viene vacía. */
  function optionText(radio, dialog) {
    const label = clean(
      [...(radio.labels ?? [])].map((l) => l.textContent).join(" "),
    );
    if (label) return label;
    let box = radio;
    while (
      box.parentElement &&
      box.parentElement !== dialog &&
      box.parentElement.querySelectorAll("input[type=radio]").length === 1
    )
      box = box.parentElement;
    return clean(box.textContent) || radio.value;
  }

  function readFields(dialog) {
    const out = [];
    const groups = new Set();
    for (const el of dialog.querySelectorAll("input, select, textarea")) {
      if (el.disabled || el.readOnly) continue;
      if (["hidden", "file", "checkbox"].includes(el.type)) continue;
      if (el.type === "radio") {
        if (!el.name || groups.has(el.name)) continue;
        groups.add(el.name);
        const radios = [
          ...dialog.querySelectorAll(
            `input[type=radio][name="${CSS.escape(el.name)}"]`,
          ),
        ];
        const text =
          clean(el.closest("fieldset")?.querySelector("legend")?.textContent) ||
          clean(el.getAttribute("aria-label"));
        const labels = radios.map((r) => optionText(r, dialog));
        // La lista de hojas de vida la elige la persona.
        if (labels.some((l) => /\.(pdf|docx?)\b/i.test(l))) continue;
        out.push({
          text,
          radios,
          labels,
          value: labels[radios.findIndex((r) => r.checked)] ?? "",
          required: true,
        });
        continue;
      }
      const select = el.tagName === "SELECT";
      out.push({
        text: labelOf(el),
        el,
        labels: select ? [...el.options].map((o) => clean(o.text)) : [],
        value: select
          ? el.selectedIndex > 0
            ? clean(el.selectedOptions[0].text)
            : ""
          : el.value.trim(),
        // Los campos con sugerencias exigen elegir una de la lista.
        manual: el.getAttribute("role") === "combobox",
        required: el.required || el.getAttribute("aria-required") === "true",
      });
    }
    return out.filter((f) => f.text && !SKIP.test(plain(f.text)));
  }

  function fillOne(f) {
    if (f.value || f.manual || filled.has(f.text)) return;
    const answer = answerFor(f.text, current.questions);
    if (!answer) return;
    if (f.radios || f.labels.length) {
      const at = optionFor(answer, f.labels);
      if (at === null) return;
      if (f.radios) f.radios[at].click();
      else write(f.el, f.el.options[at].value);
      f.value = f.labels[at];
    } else {
      const numeric =
        f.el.type === "number" ||
        f.el.inputMode === "numeric" ||
        /^(cuantos anos|how many years)/.test(plain(f.text));
      f.value = numeric
        ? asNumber(answer, f.text)
        : f.el.maxLength > 0
          ? answer.slice(0, f.el.maxLength)
          : answer;
      if (!f.value) return;
      write(f.el, f.value);
    }
    filled.set(f.text, f.value);
  }

  // ------------------------------------------------------------------- PDF

  async function givePdf(say, dialog) {
    const { pdf } = await chrome.storage.local.get("pdf");
    if (pdf?.job_id !== current.job_id)
      return say("El PDF todavía no está listo en Job Agent.");
    const input = dialog?.querySelector("input[type=file]");
    if (input) {
      putFile(input, pdf);
      return say(`Adjuntamos «${pdf.name}». Revisa que quede elegido.`);
    }
    const link = document.createElement("a");
    link.href = `data:application/pdf;base64,${pdf.base64}`;
    link.download = pdf.name;
    link.click();
    say(
      `Quedó en tus descargas como «${pdf.name}». Pulsa Cargar currículum y elígelo.`,
    );
  }

  // --------------------------------------------------------------- pantalla

  let last = "";
  let say = () => undefined;
  function paint(state) {
    const key = JSON.stringify({
      ...state,
      buttons: state.buttons.map((b) => b[0]),
    });
    if (key !== last || !document.getElementById(PANEL_ID))
      say = showPanel(state);
    last = key;
  }

  const done = async () => {
    sent = true;
    await reportSent(current.job_id);
    run();
  };
  const next = () => void askNext(current.job_id, "linkedin", stop);
  const END = ["Terminar", "quiet", () => void stop()];
  const DONE = ["Ya la envié", "good", () => void done()];
  const pdfButton = (text) => [
    text,
    "main",
    () => void givePdf(say, form() ?? null),
  ];

  let over = false;
  function run() {
    if (!current || over) return;
    // Al abrir la solicitud la dirección cambia, pero sigue siendo la misma.
    if (here() && here() !== idOf(current.url)) return closePanel();
    if (
      submitted &&
      !sent &&
      all("body, [role=dialog], [role=alert]").some((el) =>
        SENT.test(el.innerText),
      )
    )
      return void done();
    if (sent) {
      over = true;
      return paint({
        title: "¡Postulación enviada!",
        lines: [current.title],
        buttons: [["Siguiente oferta", "good", next], END],
      });
    }
    const dialog = onWall() ? null : form();
    if (dialog) return formStep(dialog);
    if (onWall() || document.querySelector('meta[name="pageKey"][content*="guest"]'))
      return paint({
        title: current.title,
        lines: ["Primero inicia sesión en LinkedIn y vuelve a esta oferta."],
        buttons: [END],
      });
    const easy = buttons(document, EASY);
    easy.forEach(highlight);
    paint({
      title: current.title,
      lines: [
        easy.length
          ? "Pulsa Solicitud sencilla. Llenamos cada paso con tu perfil y tú avanzas."
          : "Si no ves Solicitud sencilla, se envía en la página de la empresa. Puedes llevarte tu PDF.",
      ],
      buttons: easy.length
        ? [["Saltar esta oferta", "quiet", next], END]
        : [
            pdfButton("Descargar mi PDF"),
            DONE,
            ["Saltar esta oferta", "quiet", next],
            END,
          ],
    });
  }

  function formStep(dialog) {
    const fields = readFields(dialog);
    fields.forEach(fillOne);
    const missing = fields
      .filter((f) => f.required && !f.value)
      .map((f) => f.text);
    const fresh = missing.filter((text) => !asked.has(text));
    if (fresh.length) {
      fresh.forEach((text) => asked.add(text));
      void askApp(current.job_id, fresh);
    }
    const send = buttons(dialog, SUBMIT);
    send.forEach(highlight);
    const cv =
      !!dialog.querySelector("input[type=file]") ||
      /curr[ií]culum|resume|\.pdf/i.test(dialog.innerText);
    paint({
      title: current.title,
      lines: [
        filled.size
          ? `Llenamos ${filled.size} con tu perfil. Revísalas y avanza tú.`
          : "Revisa este paso y avanza tú.",
        ...(cv ? ["Comprueba que vaya la hoja de vida de esta oferta."] : []),
      ],
      todo: missing,
      warn: send.length ? "Este último clic envía tu solicitud." : "",
      buttons: [...(cv ? [pdfButton("Poner mi PDF")] : []), END],
    });
  }

  document.addEventListener(
    "click",
    (event) => {
      if (!current || !event.isTrusted) return;
      // La ventana puede estar en una zona aparte: se mira el recorrido.
      const button = event
        .composedPath()
        .find((el) => el instanceof HTMLButtonElement);
      if (!button || !NAV.test(plain(button.textContent))) return;
      if (SUBMIT.test(plain(button.textContent))) submitted = true;
      const dialog = form();
      const answers = dialog
        ? readFields(dialog)
            .filter(
              (f) =>
                f.value && asked.has(f.text) && f.value !== filled.get(f.text),
            )
            .map((f) => ({ text: f.text, answer: f.value }))
        : [];
      if (answers.length) void teachApp(current.job_id, answers);
    },
    true,
  );
})();
