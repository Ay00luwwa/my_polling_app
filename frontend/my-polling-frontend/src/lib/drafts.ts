import { maxAnswerLength, maxOptions, maxQuestions, minOptions, type QuestionDraft } from "./surveys";

const legacyKey = "surveyor:survey-draft:v1";
const draftPrefix = "surveyor:survey-draft:v2:";
const legacyId = "legacy";

type DraftContents = {
  title: string;
  questions: QuestionDraft[];
};

export type SavedDraft = DraftContents & { updatedAt: number };

export function isDraftId(value: string) {
  return value === legacyId || /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
}

export function draftKey(id: string) {
  return draftPrefix + id;
}

export function draftPath(id: string) {
  return `/?draft=${id}`;
}

export function isDraftStorageEvent(event: StorageEvent) {
  return event.key === null || event.key.startsWith(draftPrefix) || event.key === legacyKey;
}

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
    const updatedAt = Number.isFinite(draft.updatedAt) ? new Date(draft.updatedAt).getTime() : 0;
    return valid ? { ...draft, updatedAt: updatedAt || 0 } : null;
  } catch {
    return null;
  }
}

export function migrateLegacyDraft(): string | null {
  const draft = parseSavedDraft(localStorage.getItem(legacyKey));
  if (!draft) return null;
  const original = parseSavedDraft(localStorage.getItem(draftKey(legacyId)));
  const sameDraft = original?.title === draft.title &&
    JSON.stringify(original.questions) === JSON.stringify(draft.questions);
  const id = original && !sameDraft ? crypto.randomUUID() : legacyId;
  if (!sameDraft) localStorage.setItem(draftKey(id), JSON.stringify({ ...draft, updatedAt: Date.now() }));
  localStorage.removeItem(legacyKey);
  return id;
}

export function listSavedDrafts(): (SavedDraft & { id: string })[] {
  const drafts: (SavedDraft & { id: string })[] = [];
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (!key?.startsWith(draftPrefix)) continue;
    const id = key.slice(draftPrefix.length);
    if (!isDraftId(id)) continue;
    const draft = parseSavedDraft(localStorage.getItem(key));
    if (draft) drafts.push({ ...draft, id });
  }
  return drafts.sort((left, right) => right.updatedAt - left.updatedAt);
}
