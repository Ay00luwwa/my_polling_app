"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { createSurvey, maxAnswerLength, maxOptions, minOptions } from "../lib/surveys";

const emptyOptions = [
  { id: 0, text: "" },
  { id: 1, text: "" },
];

const fieldClass = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-700 disabled:bg-slate-100";

export default function SurveyCreator() {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(emptyOptions);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState(false);
  const [focusId, setFocusId] = useState<number | null>(null);
  const nextId = useRef(minOptions);
  const submitting = useRef(false);

  function addOption() {
    const id = nextId.current++;
    setOptions([...options, { id, text: "" }]);
    setFocusId(id);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const questionText = question.trim();
    const answerTexts = options.map((option) => option.text.trim());
    setCreated(false);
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
      await createSurvey(questionText, answerTexts);
      setQuestion("");
      setOptions(emptyOptions);
      setCreated(true);
      setFocusId(null);
    } catch {
      setError("We couldn’t confirm that your survey was published. Your draft is still here. Check the survey list before trying again.");
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <form className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8" onSubmit={submit} aria-busy={saving}>
      <fieldset className="min-w-0 space-y-6" disabled={saving}>
        <div>
          <label className="text-sm font-semibold" htmlFor="survey-question">Question</label>
          <input className={fieldClass} id="survey-question" maxLength={maxAnswerLength}
            placeholder="What would you like to ask?" required value={question}
            onChange={(event) => { setQuestion(event.target.value); setCreated(false); }} />
        </div>
        <fieldset className="min-w-0 space-y-3" aria-describedby="answer-hint">
          <legend className="text-sm font-semibold">Answer options</legend>
          <p id="answer-hint" className="text-sm text-slate-600">Add {minOptions} to {maxOptions} distinct answers.</p>
          {options.map((option, index) => (
            <div key={option.id}>
              <label className="text-sm text-slate-700" htmlFor={`option-${option.id}`}>Option {index + 1}</label>
              <div className="flex items-baseline gap-2">
                <input id={`option-${option.id}`} className={fieldClass} required
                  ref={focusId === option.id ? (input) => { input?.focus(); } : undefined}
                  onBlur={() => setFocusId(null)} maxLength={maxAnswerLength} value={option.text}
                  onChange={(event) => setOptions(options.map((current) =>
                    current.id === option.id ? { ...current, text: event.target.value } : current))} />
                {options.length > minOptions && (
                  <button type="button" className="shrink-0 rounded-lg px-2 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                    aria-label={`Remove option ${index + 1}`}
                    onClick={() => {
                      setFocusId(options[index + 1]?.id ?? options[index - 1].id);
                      setOptions(options.filter((current) => current.id !== option.id));
                    }}>Remove</button>
                )}
              </div>
            </div>
          ))}
          <button type="button" onClick={addOption} disabled={options.length >= maxOptions}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50">
            Add option
          </button>
        </fieldset>
      </fieldset>
      {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
      {created && (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          Survey published. <Link href="/questions" className="font-semibold underline">View surveys</Link>
        </p>
      )}
      <button type="submit" disabled={saving}
        className="w-full rounded-lg bg-indigo-700 px-5 py-2.5 font-semibold text-white hover:bg-indigo-800 disabled:opacity-60 sm:w-auto">
        {saving ? "Publishing…" : "Publish survey"}
      </button>
    </form>
  );
}
