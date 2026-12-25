"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createSurvey, maxAnswerLength, maxOptions, minOptions, surveyPath, type Survey } from "../lib/surveys";
import ShareSurvey from "./ShareSurvey";

const emptyOptions = [
  { id: 0, text: "" },
  { id: 1, text: "" },
];

export default function SurveyCreator() {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(emptyOptions);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<Survey | null>(null);
  const [previewAnswer, setPreviewAnswer] = useState<number | null>(null);
  const focusOption = useRef<number | null>(null);
  const nextId = useRef(minOptions);
  const submitting = useRef(false);

  useEffect(() => {
    if (focusOption.current === null) return;
    document.getElementById(`option-${focusOption.current}`)?.focus();
    focusOption.current = null;
  }, [options]);

  function addOption() {
    const id = nextId.current++;
    focusOption.current = id;
    setOptions([...options, { id, text: "" }]);
  }

  function removeOption(index: number) {
    const { id } = options[index];
    focusOption.current = (options[index + 1] ?? options[index - 1]).id;
    setOptions(options.filter((option) => option.id !== id));
    if (previewAnswer === id) setPreviewAnswer(null);
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const questionText = question.trim();
    const answerTexts = options.map((option) => option.text.trim());
    setCreated(null);
    if (!questionText || answerTexts.some((answer) => !answer)) {
      setError("Enter a question and fill in each answer option.");
      return;
    }
    if (new Set(answerTexts.map((answer) => answer.toLowerCase())).size !== answerTexts.length) {
      setError("Use a different answer for each option.");
      return;
    }

    submitting.current = true;
    setSaving(true);
    setError("");
    try {
      const survey = await createSurvey(questionText, answerTexts);
      setQuestion("");
      setOptions(emptyOptions);
      setCreated(survey);
      setPreviewAnswer(null);
    } catch {
      setError("We couldn’t confirm that your survey was published. Your draft is still here. Check the survey list before trying again.");
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="composer">
      <form className="editor" onSubmit={submit} aria-busy={saving}>
        <fieldset className="editor-fields" disabled={saving}>
          <div>
            <div className="field-heading">
              <label className="field-title" htmlFor="survey-question">Question</label>
              <span className="meta" aria-hidden="true">{question.length}/{maxAnswerLength}</span>
            </div>
            <textarea className="input question-input" id="survey-question" maxLength={maxAnswerLength}
              placeholder="What would you like to ask?" rows={2} required value={question}
              onChange={(event) => {
                setQuestion(event.target.value);
                setCreated(null);
                setError("");
              }} />
          </div>
          <fieldset className="option-fields" aria-describedby="answer-hint">
            <legend className="field-title">Answer options</legend>
            <p id="answer-hint" className="meta option-hint">Add {minOptions} to {maxOptions} distinct answers.</p>
            {options.map((option, index) => (
              <div className="option-row" key={option.id}>
                <label className="option-label" htmlFor={`option-${option.id}`}>Option {index + 1}</label>
                <input id={`option-${option.id}`} className="input" required
                  maxLength={maxAnswerLength} value={option.text}
                  onChange={(event) => {
                    const text = event.target.value;
                    setOptions(options.map((current) => current.id === option.id ? { ...current, text } : current));
                    if (!text.trim() && previewAnswer === option.id) setPreviewAnswer(null);
                    setError("");
                  }} />
                {options.length > minOptions && (
                  <button type="button" className="remove-button" aria-label={`Remove option ${index + 1}`}
                    onClick={() => removeOption(index)}>
                    <span aria-hidden="true">×</span>
                  </button>
                )}
              </div>
            ))}
            <button type="button" className="button button-secondary add-option" onClick={addOption}
              disabled={options.length >= maxOptions}>
              <span aria-hidden="true">+</span> Add option
            </button>
          </fieldset>
        </fieldset>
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
          <button type="submit" disabled={saving} className="button button-primary">
            {saving ? "Publishing…" : "Publish survey"} <span aria-hidden="true">↗</span>
          </button>
          <a className="mobile-preview-link text-link" href="#survey-preview">Preview <span aria-hidden="true">↓</span></a>
        </div>
      </form>
      <aside className="preview" id="survey-preview" tabIndex={-1} aria-labelledby="preview-heading">
        <h2 className="preview-heading" id="preview-heading">Live preview</h2>
        <div className="preview-card">
          <h3 className="preview-question">{question.trim() || "Your question goes here"}</h3>
          <fieldset className="preview-answers">
            <legend className="sr-only">Preview answers</legend>
            {options.map((option, index) => (
              <label className="preview-option" key={option.id}>
                <input type="radio" name="preview-answer" checked={previewAnswer === option.id}
                  disabled={!option.text.trim()} onChange={() => setPreviewAnswer(option.id)} />
                <span>{option.text.trim() || `Answer ${index + 1}`}</span>
              </label>
            ))}
          </fieldset>
          <p className="meta preview-note">Pick an answer to try it out.</p>
        </div>
      </aside>
    </div>
  );
}
