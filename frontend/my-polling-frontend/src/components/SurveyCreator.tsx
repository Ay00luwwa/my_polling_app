"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { draftKey, draftPath, migrateLegacyDraft, parseSavedDraft } from "../lib/drafts";
import {
  createSurvey, maxAnswerLength, maxOptions, maxQuestions, minOptions, rateLimitMessage, surveyPath, type Survey,
} from "../lib/surveys";
import ShareSurvey from "./ShareSurvey";

type Option = { id: number; text: string };
type Question = { id: number; text: string; options: Option[]; previewAnswer: number | null };

// Ids are unique across questions and options, so they also serve as element ids.
const firstQuestion: Question = {
  id: 0,
  text: "",
  options: [{ id: 1, text: "" }, { id: 2, text: "" }],
  previewAnswer: null,
};

function getDraftContents(title: string, questions: Question[]) {
  return {
    title,
    questions: questions.map((question) => ({
      question_text: question.text,
      options: question.options.map((option) => option.text),
    })),
  };
}

const blankDraft = JSON.stringify(getDraftContents("", [firstQuestion]));

export default function SurveyCreator({ requestedDraftId }: { requestedDraftId?: string }) {
  const [title, setTitle] = useState("");
  const [questions, setQuestions] = useState([firstQuestion]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<Survey | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const [draftStatus, setDraftStatus] = useState<"saved" | "restored" | "unavailable" | null>(null);
  const draftId = useRef(requestedDraftId ?? null);
  const storedDraft = useRef<string | null>(null);
  const focusTarget = useRef<string | null>(null);
  const nextId = useRef(3);
  const submitting = useRef(false);

  const restoreDraft = useCallback((raw: string | null) => {
    storedDraft.current = raw;
    const draft = parseSavedDraft(raw);
    let id = 0;
    const restored = draft?.questions.map((question) => ({
      id: id++,
      text: question.question_text,
      options: question.options.map((text) => ({ id: id++, text })),
      previewAnswer: null,
    }));
    nextId.current = restored ? id : 3;
    setTitle(draft?.title ?? "");
    setQuestions(restored ?? [firstQuestion]);
    setDraftStatus(draft ? "restored" : null);
  }, []);

  useEffect(() => {
    function syncDraft() {
      try {
        const raw = draftId.current ? localStorage.getItem(draftKey(draftId.current)) : null;
        if (raw !== storedDraft.current) restoreDraft(raw);
      } catch {
        setDraftStatus("unavailable");
      }
    }

    function onStorage(event: StorageEvent) {
      if (draftId.current && (event.key === null || event.key === draftKey(draftId.current)) &&
        !submitting.current) syncDraft();
    }

    try {
      const migratedId = migrateLegacyDraft();
      if (!draftId.current && migratedId) {
        draftId.current = migratedId;
        window.history.replaceState(null, "", draftPath(migratedId));
      }
    } catch {
      setDraftStatus("unavailable");
    }
    syncDraft();
    setDraftReady(true);
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [restoreDraft]);

  useEffect(() => {
    if (focusTarget.current === null) return;
    document.getElementById(focusTarget.current)?.focus();
    focusTarget.current = null;
  }, [questions]);

  function editDraft(nextTitle: string, nextQuestions: Question[]) {
    setTitle(nextTitle);
    setQuestions(nextQuestions);
    setCreated(null);
    setError("");
    const contents = getDraftContents(nextTitle, nextQuestions);
    try {
      if (JSON.stringify(contents) === blankDraft) {
        if (draftId.current) localStorage.removeItem(draftKey(draftId.current));
        storedDraft.current = null;
        setDraftStatus(null);
      } else {
        const id = draftId.current ?? crypto.randomUUID();
        const raw = JSON.stringify({ ...contents, updatedAt: Date.now() });
        localStorage.setItem(draftKey(id), raw);
        if (!draftId.current) {
          draftId.current = id;
          window.history.replaceState(null, "", draftPath(id));
        }
        storedDraft.current = raw;
        setDraftStatus("saved");
      }
    } catch {
      setDraftStatus("unavailable");
    }
  }

  function updateQuestion(id: number, changes: Partial<Question>, save = true) {
    const nextQuestions = questions.map((question) => question.id === id ? { ...question, ...changes } : question);
    if (save) editDraft(title, nextQuestions);
    else setQuestions(nextQuestions);
  }

  function addQuestion() {
    const id = nextId.current++;
    const options = Array.from({ length: minOptions }, () => ({ id: nextId.current++, text: "" }));
    focusTarget.current = `question-${id}`;
    editDraft(title, [...questions, { id, text: "", options, previewAnswer: null }]);
  }

  function removeQuestion(index: number) {
    focusTarget.current = `question-${(questions[index + 1] ?? questions[index - 1]).id}`;
    editDraft(title, questions.filter((question) => question !== questions[index]));
  }

  function addOption(question: Question) {
    const id = nextId.current++;
    focusTarget.current = `option-${id}`;
    updateQuestion(question.id, { options: [...question.options, { id, text: "" }] });
  }

  function removeOption(question: Question, index: number) {
    const { id } = question.options[index];
    focusTarget.current = `option-${(question.options[index + 1] ?? question.options[index - 1]).id}`;
    updateQuestion(question.id, {
      options: question.options.filter((option) => option.id !== id),
      previewAnswer: question.previewAnswer === id ? null : question.previewAnswer,
    });
  }

  function editOption(question: Question, id: number, text: string) {
    updateQuestion(question.id, {
      options: question.options.map((option) => option.id === id ? { ...option, text } : option),
      previewAnswer: !text.trim() && question.previewAnswer === id ? null : question.previewAnswer,
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !draftReady) return;
    const drafts = questions.map((question) => ({
      question_text: question.text.trim(),
      options: question.options.map((option) => option.text.trim()),
    }));
    setCreated(null);
    for (const [index, { question_text, options }] of drafts.entries()) {
      const prefix = drafts.length > 1 ? `Question ${index + 1}: ` : "";
      if (!question_text || options.some((answer) => !answer)) {
        setError(`${prefix}Enter a question and fill in each answer option.`);
        return;
      }
      if (new Set(options.map((answer) => answer.toLowerCase())).size !== options.length) {
        setError(`${prefix}Use a different answer for each option.`);
        return;
      }
    }

    submitting.current = true;
    const submittedDraft = storedDraft.current;
    const submittedId = draftId.current;
    setSaving(true);
    setError("");
    try {
      const survey = await createSurvey(title.trim(), drafts);
      try {
        const key = submittedId ? draftKey(submittedId) : null;
        const latest = key ? localStorage.getItem(key) : null;
        if (latest === submittedDraft) {
          if (key) {
            localStorage.removeItem(key);
            draftId.current = null;
            window.history.replaceState(null, "", "/");
          }
          restoreDraft(null);
        } else {
          restoreDraft(latest);
        }
      } catch {
        restoreDraft(null);
        setDraftStatus("unavailable");
      }
      setCreated(survey);
    } catch (error) {
      setError(rateLimitMessage(error, "Too many surveys were submitted from this network.") ??
        "We couldn’t confirm that your survey was published. Your draft is still here. Check the survey list before trying again.");
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="composer">
      <form className="editor" onSubmit={submit} aria-busy={saving}>
        <fieldset className="editor-fields" disabled={saving || !draftReady}>
          <div>
            <label className="field-title" htmlFor="survey-title">
              Survey title <span className="meta">(optional)</span>
            </label>
            <input className="input title-input" id="survey-title" maxLength={maxAnswerLength}
              aria-describedby="title-hint" value={title}
              onChange={(event) => editDraft(event.target.value, questions)} />
            <p id="title-hint" className="meta option-hint">If left blank, your first question is the title.</p>
          </div>
          {questions.map((question, number) => (
            <section className="question-card" key={question.id} aria-labelledby={`heading-${question.id}`}>
              <div className="question-heading">
                <h2 id={`heading-${question.id}`}>Question {number + 1}</h2>
                {questions.length > 1 && (
                  <button type="button" className="remove-button" aria-label={`Remove question ${number + 1}`}
                    onClick={() => removeQuestion(number)}>
                    <span aria-hidden="true">×</span>
                  </button>
                )}
              </div>
              <div>
                <div className="field-heading">
                  <label className="field-title" htmlFor={`question-${question.id}`}>Question text</label>
                  <span className="meta" aria-hidden="true">{question.text.length}/{maxAnswerLength}</span>
                </div>
                <textarea className="input question-input" id={`question-${question.id}`} maxLength={maxAnswerLength}
                  placeholder="What would you like to ask?" rows={2} required value={question.text}
                  onChange={(event) => updateQuestion(question.id, { text: event.target.value })} />
              </div>
              <fieldset className="option-fields" aria-describedby={`answer-hint-${question.id}`}>
                <legend className="field-title">Answer options</legend>
                <p id={`answer-hint-${question.id}`} className="meta option-hint">
                  Add {minOptions} to {maxOptions} distinct answers.
                </p>
                {question.options.map((option, index) => (
                  <div className="option-row" key={option.id}>
                    <label className="option-label" htmlFor={`option-${option.id}`}>Option {index + 1}</label>
                    <input id={`option-${option.id}`} className="input" required
                      maxLength={maxAnswerLength} value={option.text}
                      onChange={(event) => editOption(question, option.id, event.target.value)} />
                    {question.options.length > minOptions && (
                      <button type="button" className="remove-button"
                        aria-label={`Remove option ${index + 1} from question ${number + 1}`}
                        onClick={() => removeOption(question, index)}>
                        <span aria-hidden="true">×</span>
                      </button>
                    )}
                  </div>
                ))}
                <button type="button" className="button button-secondary add-option"
                  onClick={() => addOption(question)} disabled={question.options.length >= maxOptions}>
                  <span aria-hidden="true">+</span> Add option
                </button>
              </fieldset>
            </section>
          ))}
          <div className="question-card">
            <button type="button" className="button button-secondary" onClick={addQuestion}
              disabled={questions.length >= maxQuestions}>
              <span aria-hidden="true">+</span> Add question
            </button>
            {questions.length >= maxQuestions && (
              <p className="meta">A survey can have up to {maxQuestions} questions.</p>
            )}
          </div>
        </fieldset>
        <p className="meta draft-status" role="status">
          {draftStatus === "saved" && "Draft saved in this browser."}
          {draftStatus === "restored" && "Draft restored from this browser."}
          {draftStatus === "unavailable" && "Draft saving is unavailable in this browser."}
        </p>
        {error && <p role="alert" className="notice notice-error">{error}</p>}
        {created && (
          <div className="notice notice-success publish-success">
            <p role="status">Survey published.</p>
            <div className="publish-links">
              <Link href={surveyPath(created.id)} className="text-link">Open survey</Link>
              <Link href="/questions" className="text-link">View surveys</Link>
              <ShareSurvey id={created.id} />
            </div>
          </div>
        )}
        <div className="editor-footer">
          <button type="submit" disabled={saving || !draftReady} className="button button-primary">
            {saving ? "Publishing…" : "Publish survey"} <span aria-hidden="true">↗</span>
          </button>
          <a className="mobile-preview-link text-link" href="#survey-preview">Preview <span aria-hidden="true">↓</span></a>
        </div>
      </form>
      <aside className="preview" id="survey-preview" tabIndex={-1} aria-labelledby="preview-heading">
        <h2 className="preview-heading" id="preview-heading">Live preview</h2>
        <div className="preview-card">
          {title.trim() && <p className="preview-title">{title.trim()}</p>}
          {questions.map((question, number) => (
            <div className="question-block" key={question.id}>
              <h3 className="preview-question">{question.text.trim() || "Your question goes here"}</h3>
              <fieldset className="preview-answers">
                <legend className="sr-only">Preview answers for question {number + 1}</legend>
                {question.options.map((option, index) => (
                  <label className="preview-option" key={option.id}>
                    <input type="radio" name={`preview-answer-${question.id}`}
                      checked={question.previewAnswer === option.id} disabled={!option.text.trim()}
                      onChange={() => updateQuestion(question.id, { previewAnswer: option.id }, false)} />
                    <span>{option.text.trim() || `Answer ${index + 1}`}</span>
                  </label>
                ))}
              </fieldset>
            </div>
          ))}
          <p className="meta preview-note">Pick an answer to try it out.</p>
        </div>
      </aside>
    </div>
  );
}
