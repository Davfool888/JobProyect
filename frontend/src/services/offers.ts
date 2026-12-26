import { api } from "./api";

export type OfferStatus = "new" | "opened" | "kept" | "discarded" | "applied";

export interface Offer {
  id: string;
  title: string;
  company: string;
  location: string;
  salary: string;
  modality: string;
  source: string;
  url: string;
  status: OfferStatus;
  description: string;
  has_description: boolean;
  requirements: string[];
  published_at: string | null;
  published_text: string;
  found_at: string | null;
  times_seen: number;
  search_profile_ids: string[];
  match_score: number | null;
  match_confidence: "alta" | "media" | "baja" | null;
  match_reasons: string[];
  match_parts: Record<string, number | null>;
  matched_skills: string[];
  missing_skills: string[];
  blocked: { kind: "company" | "keyword"; term: string } | null;
}

export type OfferView = "deck" | "all" | "saved" | "discarded" | "blocked";

export interface OfferQuery {
  view?: OfferView;
  q?: string;
  source?: string;
  search_id?: string;
  min_match?: number;
  max_age_days?: number;
  sort?: "match" | "recent";
  page?: number;
  page_size?: number;
}

export interface OfferPage {
  items: Offer[];
  total: number;
  page: number;
  page_size: number;
  counts: Record<string, number>;
  sources: string[];
  has_profile: boolean;
}

export interface OfferSummary {
  deck_total: number;
  top: Offer[];
  found_this_week: number;
  saved: number;
  blocked: number;
  applications_to_send: number;
  applications_sent: number;
  interviews: number;
  has_profile: boolean;
}

export const fetchOffers = async (query: OfferQuery): Promise<OfferPage> =>
  (await api.get<OfferPage>("/offers", { params: query })).data;

export const fetchOffer = async (id: string): Promise<Offer> =>
  (await api.get<Offer>(`/offers/${id}`)).data;

export const fetchSummary = async (): Promise<OfferSummary> =>
  (await api.get<OfferSummary>("/offers/summary")).data;

export async function setOfferStatus(
  id: string,
  status: OfferStatus,
  reason?: string,
): Promise<void> {
  await api.patch(`/jobs/${id}/status`, {
    status,
    ...(reason ? { discard_reason: reason } : {}),
  });
}

/** Trae del portal la descripción completa si aún no la tenemos. */
export async function completeOffer(id: string): Promise<Offer> {
  await api.get(`/jobs/${id}/detail`);
  return fetchOffer(id);
}

const SOURCES: Record<string, string> = {
  computrabajo: "Computrabajo",
  magneto: "Magneto",
  elempleo: "elempleo",
  indeed: "Indeed",
  linkedin: "LinkedIn",
};

export const sourceName = (source: string): string =>
  SOURCES[source] ?? (source || "el portal");
