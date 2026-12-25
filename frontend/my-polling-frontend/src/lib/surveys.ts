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

async function request(path: string, init?: RequestInit) {
  const response = await fetch(`${apiBase}/${path}`, {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error(`Survey API returned ${response.status}`);
  return response;
}

export async function createSurvey(question: string, options: string[]) {
  await request("questions/create-survey/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question_text: question, options }),
  });
}

export async function listSurveys(): Promise<Survey[]> {
  const response = await request("questions/");
  const data: unknown = await response.json();
  if (!Array.isArray(data)) throw new Error("Expected a survey list");
  return data;
}
