const apiBase = (process.env.NEXT_PUBLIC_SURVEY_API_URL?.trim() ||
  "https://surverpoll.pythonanywhere.com/api").replace(/\/+$/, "");

export const maxAnswerLength = 200;
export const minOptions = 2;
export const maxOptions = 5;

export type Survey = {
  id: number;
  question_text: string;
  pub_date: string;
};

export type SurveyResults = Survey & {
  choices: { id: number; choice_text: string; votes: number }[];
};

export class SurveyApiError extends Error {
  constructor(public readonly status: number) {
    super(`Survey API returned ${status}`);
  }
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
  if (!response.ok) throw new SurveyApiError(response.status);
  return response;
}

export async function createSurvey(question: string, options: string[]): Promise<Survey> {
  const response = await request("questions/create-survey/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question_text: question, options }),
  });
  return response.json();
}

export async function listSurveys(): Promise<Survey[]> {
  const response = await request("questions/");
  const data: unknown = await response.json();
  if (!Array.isArray(data)) throw new Error("Expected a survey list");
  return data;
}

export async function getSurveyResults(id: string, signal?: AbortSignal): Promise<SurveyResults> {
  const response = await request(`questions/${id}/results/`, { signal });
  return response.json();
}

export async function sendVote(id: string, choiceId: number, voterToken: string): Promise<{ choice_id: number }> {
  const response = await request(`questions/${id}/vote/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ choice_id: choiceId, voter_token: voterToken }),
  });
  return response.json();
}
