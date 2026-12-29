import { maxAnswerLength, maxOptions, maxQuestions, minOptions, type QuestionDraft } from "./surveys";

export const draftKey = "surveyor:survey-draft:v1";

type SavedDraft = {
  title: string;
  questions: QuestionDraft[];
};

function isDraftText(value: unknown): value is string {
  return typeof value === "string" && value.length <= maxAnswerLength;
}

export function parseSavedDraft(raw: string | null): SavedDraft | null {
  if (!raw) return null;
  try {
    const draft: SavedDraft = JSON.parse(raw);
    if (!isDraftText(draft?.title) || !Array.isArray(draft.questions) ||
      draft.questions.length < 1 || draft.questions.length > maxQuestions) return null;
    const valid = draft.questions.every((question) =>
      isDraftText(question?.question_text) && Array.isArray(question.options) &&
      question.options.length >= minOptions && question.options.length <= maxOptions &&
      question.options.every(isDraftText));
    return valid ? draft : null;
  } catch {
    return null;
  }
}
