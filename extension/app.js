// Puente entre la página de Job Agent y los portales. La página le pasa
// la postulación preparada; de vuelta recibe las preguntas nuevas del
// portal, el aviso de que ya se envió y el pedido de la siguiente oferta.
const FROM_PAGE = "job-agent:page";
const FROM_EXTENSION = "job-agent:extension";
const store = chrome.storage.local;

document.documentElement.dataset.jobAgentExtension =
  chrome.runtime.getManifest().version;

const tell = (type, data) =>
  window.postMessage({ from: FROM_EXTENSION, type, data }, location.origin);

const handlers = {
  // La página ya escucha: se le entrega lo que quedó pendiente.
  async hello() {
    const { sent = [] } = await store.get("sent");
    for (const item of sent) tell("sent", item);
  },
  async sent_ok({ job_id }) {
    const { sent = [] } = await store.get("sent");
    await store.set({ sent: sent.filter((s) => s.job_id !== job_id) });
  },
  async apply(data) {
    await store.remove(["pdf", "ask", "learned", "next", "ct"]);
    await store.set({ current: { ...data, at: Date.now() } });
  },
  async answers({ job_id, questions }) {
    const { current } = await store.get("current");
    if (current?.job_id !== job_id) return;
    await store.set({ current: { ...current, questions } });
  },
  async pdf(data) {
    const { current } = await store.get("current");
    if (current?.job_id === data.job_id) await store.set({ pdf: data });
  },
  async no_more() {
    await store.set({ next: { empty: true, at: Date.now() } });
  },
};

window.addEventListener("message", ({ source, origin, data }) => {
  if (source !== window || origin !== location.origin) return;
  if (data?.from !== FROM_PAGE || !Object.hasOwn(handlers, data.type)) return;
  void handlers[data.type](data.data ?? {});
});

chrome.storage.onChanged.addListener((changes) => {
  for (const type of ["ask", "learned"])
    if (changes[type]?.newValue) tell(type, changes[type].newValue);
  if (changes.next?.newValue?.after) tell("next", changes.next.newValue);
  const before = changes.sent?.oldValue ?? [];
  for (const item of changes.sent?.newValue ?? [])
    if (!before.some((b) => b.job_id === item.job_id && b.at === item.at))
      tell("sent", item);
});
