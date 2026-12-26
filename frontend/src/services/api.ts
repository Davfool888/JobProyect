import axios from "axios";
import { getSessionToken } from "../lib/firebase";

// La dirección del servidor solo vive aquí.
export const API_URL = (
  import.meta.env.VITE_API_URL ?? "http://localhost:8000"
).replace(/\/+$/, "");

export const api = axios.create({ baseURL: API_URL, timeout: 60000 });

api.interceptors.request.use(async (config) => {
  const token = await getSessionToken().catch(() => null);
  if (token) config.headers.set("Authorization", `Bearer ${token}`);
  return config;
});

/** Texto para mostrar a la persona cuando algo falla. */
export function errorText(error: unknown): string {
  if (axios.isAxiosError(error)) {
    if (!error.response) {
      return error.code === "ECONNABORTED"
        ? "El servidor tardó demasiado en responder. Inténtalo de nuevo."
        : "No pudimos conectar con el servidor. Revisa tu conexión.";
    }
    const { status, data } = error.response;
    const detail = data?.detail ?? data?.message ?? data?.error?.message;
    if (typeof detail === "string" && detail) return detail;
    if (status === 401) return "Tu sesión venció. Vuelve a entrar.";
    if (status === 403) return "Tu cuenta no tiene permiso para esto.";
    if (status === 404) return "No encontramos lo que buscabas.";
    if (status === 422) return "Revisa los datos: hay algo que no es válido.";
    return "Algo falló en el servidor. Inténtalo de nuevo.";
  }
  if (error instanceof Error && error.message) return error.message;
  return "Algo salió mal. Inténtalo de nuevo.";
}

/** Archivo protegido: se pide con la sesión y nunca viaja en un enlace. */
export async function fetchFile(path: string): Promise<Blob> {
  try {
    const { data } = await api.get<Blob>(path, { responseType: "blob" });
    return data;
  } catch (error) {
    // El detalle del error también llega como archivo.
    if (axios.isAxiosError(error) && error.response?.data instanceof Blob) {
      const text = await error.response.data.text();
      const detail = /"detail"\s*:\s*"/.test(text) && JSON.parse(text).detail;
      if (detail) throw new Error(detail, { cause: error });
    }
    throw error;
  }
}
