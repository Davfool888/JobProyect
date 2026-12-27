import { api } from "./api";
import type {
  Catalogs,
  Profile,
  RichProfile,
  TailorResult,
} from "../types/profile";

// Guardado en curso al salir de la página: las lecturas lo esperan para
// no mostrar (ni volver a guardar) datos viejos.
let leaving: Promise<unknown> = Promise.resolve();

export function saveOnLeave(work: Promise<unknown>): void {
  leaving = work.catch(() => undefined);
}

export async function fetchProfile(): Promise<Profile> {
  await leaving;
  const { data } = await api.get<Profile>("/profile");
  return data;
}

export async function saveProfile(profile: Profile): Promise<Profile> {
  const { data } = await api.put<Profile>("/profile", profile);
  return data;
}

export async function fetchFullProfile(): Promise<RichProfile> {
  await leaving;
  return readFullProfile();
}

async function readFullProfile(): Promise<RichProfile> {
  const { data } = await api.get<RichProfile>("/profile/full");
  return data;
}

export async function saveFullProfile(
  profile: Partial<RichProfile>,
): Promise<{ profile: RichProfile; warnings: string[] }> {
  const { data } = await api.put("/profile/full", profile);
  return data;
}

/** Los datos sencillos y el detalle, sin pisar el resto de `personal`. */
export async function saveBothProfiles(
  flat: Profile,
  contact: Record<string, string>,
  rich: Partial<RichProfile>,
): Promise<void> {
  await saveProfile(flat);
  const { personal } = await readFullProfile();
  await saveFullProfile({ ...rich, personal: { ...personal, ...contact } });
}

export async function tailorJob(jobId: number | string): Promise<TailorResult> {
  const { data } = await api.post<TailorResult>(`/jobs/${jobId}/tailor`);
  return data;
}

export interface PdfImportResult {
  filename: string;
  profile: RichProfile;
  warnings: string[];
  applied: boolean;
}

export async function importPdfPreview(file: File): Promise<PdfImportResult> {
  const form = new FormData();
  form.append("file", file);
  const { data } = await api.post<PdfImportResult>(
    "/profile/import-pdf",
    form,
    { headers: { "Content-Type": "multipart/form-data" }, timeout: 120000 },
  );
  return data;
}

export async function importPdfApply(file: File): Promise<PdfImportResult> {
  const form = new FormData();
  form.append("file", file);
  const { data } = await api.post<PdfImportResult>(
    "/profile/import-pdf?apply=true",
    form,
    { headers: { "Content-Type": "multipart/form-data" }, timeout: 120000 },
  );
  return data;
}

let _catalogsCache: Catalogs | null = null;

export async function fetchCatalogs(): Promise<Catalogs> {
  if (_catalogsCache) return _catalogsCache;
  const { data } = await api.get<Catalogs>("/catalogs");
  _catalogsCache = data;
  return data;
}
