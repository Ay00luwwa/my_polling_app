const apiBase = (process.env.NEXT_PUBLIC_SURVEY_API_URL?.trim() ||
  "https://surverpoll.pythonanywhere.com/api").replace(/\/+$/, "");

export const maxAnswerLength = 200;
export const minOptions = 2;
export const maxOptions = 5;
export const maxQuestions = 10;

export type Survey = {
  id: number;
  title: string;
  pub_date: string;
};

export type SurveySummary = Survey & { question_count: number };

export type QuestionDraft = { question_text: string; options: string[] };

export type QuestionResults = {
  id: number;
  question_text: string;
  choices: { id: number; choice_text: string; votes: number }[];
};

export type SurveyResults = Survey & { questions: QuestionResults[] };

export class SurveyApiError extends Error {
  constructor(public readonly status: number, public readonly retryAfter = 0) {
    super(`Survey API returned ${status}`);
  }
}

export function rateLimitMessage(error: unknown, action: string) {
  if (!(error instanceof SurveyApiError) || error.status !== 429) return null;
  const seconds = error.retryAfter;
  if (!Number.isFinite(seconds) || seconds <= 0) return `${action} Try again shortly.`;
  const minutes = Math.ceil(seconds / 60);
  const wait = seconds < 60
    ? `${seconds} ${seconds === 1 ? "second" : "seconds"}`
    : `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  return `${action} Try again in ${wait}.`;
}

export function surveyPath(id: number | string) {
  return `/surveys/${id}`;
}

async function request(path: string, init?: RequestInit) {
  const timeout = AbortSignal.timeout(12000);
  const response = await fetch(`${apiBase}/${path}`, {
    ...init,
    cache: "no-store",
    signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
  });
  if (!response.ok) throw new SurveyApiError(response.status, Number(response.headers.get("Retry-After")));
  return response;
}

export async function createSurvey(title: string, questions: QuestionDraft[]): Promise<Survey> {
  const response = await request("surveys/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, questions }),
  });
  return response.json();
}

export async function listSurveys(): Promise<SurveySummary[]> {
  const response = await request("surveys/");
  const data: unknown = await response.json();
  if (!Array.isArray(data)) throw new Error("Expected a survey list");
  return data;
}

export async function getSurveyResults(id: string, signal?: AbortSignal): Promise<SurveyResults> {
  const response = await request(`surveys/${id}/`, { signal });
  return response.json();
}

export async function sendVote(id: string, choiceIds: number[], voterToken: string): Promise<{ choice_ids: number[] }> {
  const response = await request(`surveys/${id}/vote/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ choice_ids: choiceIds, voter_token: voterToken }),
  });
  return response.json();
}
