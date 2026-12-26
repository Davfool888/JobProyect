// Búsqueda en vivo: el servidor va mandando las ofertas a medida que las
// encuentra. Se lee con fetch para enviar la sesión en la cabecera.
import { getSessionToken } from "../lib/firebase";
import { API_URL } from "./api";

export interface LiveOffer {
  id: string;
  title: string;
  company: string | null;
  location: string | null;
  source: string;
}

export type LiveEvent =
  | { type: "jobs"; jobs: LiveOffer[] }
  | { type: "analyzing" }
  | { type: "done"; found: number; saved_unique: number }
  | { type: "error"; message: string }
  | { type: "started" };

export async function searchLive(
  params: Record<string, string>,
  onEvent: (event: LiveEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const token = await getSessionToken();
  const response = await fetch(
    `${API_URL}/jobs/search/stream?${new URLSearchParams(params)}`,
    { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal },
  );
  if (!response.ok || !response.body) {
    const data = await response.json().catch(() => null);
    throw new Error(
      typeof data?.detail === "string"
        ? data.detail
        : "No se pudo hacer la búsqueda.",
    );
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += value;
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (line.startsWith("data:")) {
        onEvent(JSON.parse(line.slice(5)) as LiveEvent);
      }
    }
  }
}
