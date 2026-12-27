import { api } from "./api";

export interface Question {
  id: string;
  text: string;
  source: "empresa" | "habitual";
  kind: "text" | "choice";
  options: string[];
  hint: string;
  answer: string;
  /** La puso la app con el perfil; falta que la persona la revise. */
  auto?: boolean;
}

/** Comparación entre lo que pide la oferta y el PDF ya generado. */
export interface CvReport {
  score: number | null;
  found: string[];
  unused: string[];
  missing: string[];
  checks: Array<{ code: string; message: string }>;
  warnings: string[];
}

export interface Application {
  job_id: string;
  title: string;
  company: string;
  location: string;
  salary: string;
  source: string;
  url: string;
  match_score: number | null;
  contact_email: string | null;
  stage: string;
  stage_label: string;
  questions: Question[];
  pending_questions: number;
  created_at: string;
  sent_at: string | null;
  note: string;
  closed?: boolean;
  cv: {
    status: "idle" | "processing" | "done" | "error";
    message?: string;
    report?: CvReport;
  };
  ai_available?: boolean;
  /** Ya se intentó responder lo pendiente con el perfil. */
  auto_answered?: boolean;
  events: Array<{ at: string; type: string; stage?: string }>;
}

export interface ApplicationList {
  stages: Array<{ id: string; label: string }>;
  items: Application[];
}

interface Group {
  label: string;
  sent: number;
  answered: number;
  interviews: number;
}

export interface ApplicationAnalysis {
  total: number;
  to_send: number;
  sent: number;
  answered: number;
  interviews: number;
  offers: number;
  response_rate: number | null;
  interview_rate: number | null;
  avg_days_to_answer: number | null;
  sent_this_week: number;
  per_week: Array<{ week: string; count: number }>;
  by_stage: Array<{ stage: string; label: string; count: number }>;
  by_source: Group[];
  by_match: Group[];
  without_answer: Array<{
    job_id: string;
    title: string;
    company: string;
    days: number;
  }>;
}

const at = (id: string) => `/applications/${id}`;

export const fetchApplications = async () =>
  (await api.get<ApplicationList>("/applications")).data;

export const fetchApplication = async (id: string) =>
  (await api.get<Application>(at(id))).data;

export const fetchAnalysis = async () =>
  (await api.get<ApplicationAnalysis>("/applications/analysis")).data;

export const startApplication = async (id: string) =>
  (await api.post<Application>(at(id))).data;

/** Ya se postuló en el portal: solo se registra. */
export const recordSent = async (id: string) =>
  (await api.post<Application>(at(id), null, { params: { sent: true } })).data;

export const autoAnswer = async (id: string) =>
  (
    await api.post<Application>(`${at(id)}/answers/auto`, null, {
      timeout: 90000,
    })
  ).data;

export const updateApplication = async (
  id: string,
  patch: { stage?: string; note?: string },
) => (await api.patch<Application>(at(id), patch)).data;

export async function deleteApplication(id: string): Promise<void> {
  await api.delete(at(id));
}

export const saveAnswers = async (
  id: string,
  answers: Record<string, string>,
) => (await api.put<Application>(`${at(id)}/answers`, { answers })).data;

export const addQuestion = async (id: string, text: string) =>
  (await api.post<Application>(`${at(id)}/questions`, { text })).data;

export const removeQuestion = async (id: string, question: string) =>
  (await api.delete<Application>(`${at(id)}/questions/${question}`)).data;

export const rebuildCv = async (id: string) =>
  (await api.post<Application>(`${at(id)}/cv`)).data;

export const cvPath = (id: string) =>
  `/jobs/${id}/adapt-cv/download?format=pdf`;
