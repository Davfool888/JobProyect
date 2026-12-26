import { api } from "./api";
import type {
  ProfileCvStatus,
  SearchProfile,
  SearchRun,
} from "../types/searchProfile";

const at = (id: string) => `/search-profiles/${id}`;

export const fetchSearchProfiles = async () =>
  (await api.get<SearchProfile[]>("/search-profiles")).data;

export const saveSearchProfile = async (
  id: string | null,
  payload: Partial<SearchProfile>,
) =>
  id
    ? (await api.put<SearchProfile>(at(id), payload)).data
    : (await api.post<SearchProfile>("/search-profiles", payload)).data;

export async function deleteSearchProfile(id: string): Promise<void> {
  await api.delete(at(id));
}

interface RunJob {
  status: "queued" | "running" | "done" | "error";
  result?: SearchRun;
}

/** Busca ya, sin esperar el horario. Avisa cuando termina. */
export async function runSearchProfile(id: string): Promise<SearchRun> {
  const { data } = await api.post<{ job_id: string }>(`${at(id)}/run`, null, {
    params: { wait: false },
  });
  const limit = Date.now() + 10 * 60 * 1000;
  while (Date.now() < limit) {
    await new Promise((r) => setTimeout(r, 2500));
    const job = (await api.get<RunJob>(`/scheduler/jobs/${data.job_id}`)).data;
    if (job.status === "done" && job.result) return job.result;
    if (job.status === "error")
      throw new Error("La búsqueda falló. Inténtalo más tarde.");
  }
  throw new Error("La búsqueda sigue en curso. Mira las ofertas en un rato.");
}

export const fetchSources = async () =>
  (await api.get<{ sources: string[] }>("/sources")).data.sources;

export const fetchProfileCv = async (id: string) =>
  (await api.get<ProfileCvStatus>(`${at(id)}/cv`)).data;

export async function uploadProfileCv(
  id: string,
  file: File,
): Promise<ProfileCvStatus> {
  const form = new FormData();
  form.append("file", file, file.name);
  return (await api.post<ProfileCvStatus>(`${at(id)}/cv`, form)).data;
}

export async function deleteProfileCv(id: string): Promise<void> {
  await api.delete(`${at(id)}/cv`);
}

export const profileCvPath = (id: string) => `${at(id)}/cv/download`;
