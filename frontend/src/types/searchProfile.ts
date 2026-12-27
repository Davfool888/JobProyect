// Refleja GET/POST /search-profiles del backend.
import type { FitConfig } from "../services/searchConfig";

export interface SearchProfile extends FitConfig {
  id: string;
  name: string;
  title: string;
  location: string | null;
  modality: string | null;
  keywords: string[];
  sources: string[];
  active: boolean;
  frequency_minutes: number;
  /** Antigüedad máxima en días. 0 = sin límite. */
  max_age_days: number;
  /** Prepara solas las ofertas desde este porcentaje. 0 = apagado. */
  auto_prepare: number;
  blocked_companies: string[];
  blocked_keywords: string[];
  last_run_at: string | null;
  next_run_at: string | null;
  last_run_status: string | null;
  last_found: number;
  last_new: number;
  last_error: string | null;
}

export interface SearchRun {
  found: number;
  new: number;
  errors: string[];
}

export interface ProfileCvStatus {
  profile_id: string;
  has_cv: boolean;
  filename?: string;
  size_bytes?: number;
  pages?: number;
  uploaded_at?: string | null;
}
