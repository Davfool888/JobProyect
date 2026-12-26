import { api } from "./api";

export interface FitConfig {
  seniority: string | null;
  experience_years: number | null;
  salary_min_cop: number | null;
  salary_max_cop: number | null;
  contract_types: string[];
}

export interface SearchConfig extends FitConfig {
  blocked_companies: string[];
  blocked_keywords: string[];
  blocked_in_description: boolean;
}

export interface FitOptions {
  seniority_levels: Array<{ id: string; label: string }>;
  experience_buckets: Array<{ years: number; label: string }>;
  salary_min_options: Array<{ min_cop: number; label: string }>;
  salary_max_options: Array<{ max_cop: number; label: string }>;
  contract_types: Array<{ id: string; label: string }>;
}

export const fetchSearchOptions = async () =>
  (await api.get<FitOptions>("/search-config/options")).data;

export const fetchSearchConfig = async () =>
  (await api.get<SearchConfig>("/search-config")).data;

export const updateSearchConfig = async (patch: Partial<SearchConfig>) =>
  (await api.put<SearchConfig>("/search-config", patch)).data;

/** Bloqueo rápido desde una oferta: suma sin tocar lo que ya había. */
/** "Confidencial" no es una empresa: bloquearla ocultaría decenas. */
export const canBlock = (company: string) =>
  Boolean(company) && !/^confidencial$/i.test(company.trim());

export async function blockTerm(
  kind: "company" | "keyword",
  term: string,
): Promise<SearchConfig> {
  const field = kind === "company" ? "blocked_companies" : "blocked_keywords";
  const current = await fetchSearchConfig();
  return updateSearchConfig({ [field]: [...current[field], term] });
}
