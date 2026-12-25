"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { listSurveys, type Survey } from "../lib/surveys";

export default function QuestionList() {
  const [surveys, setSurveys] = useState<Survey[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    listSurveys().then((data) => {
      if (!active) return;
      setSurveys(data);
      setStatus("ready");
    }).catch(() => {
      if (active) setStatus("error");
    });
    return () => { active = false; };
  }, [attempt]);

  if (status === "loading") return <p role="status" className="text-slate-600">Loading surveys…</p>;
  if (status === "error") return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6">
      <p role="alert">Surveys are unavailable right now.</p>
      <button type="button" className="mt-3 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50"
        onClick={() => { setStatus("loading"); setAttempt(attempt + 1); }}>Try again</button>
    </div>
  );
  if (surveys.length === 0) return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6">
      <p className="text-slate-600">No surveys have been published yet.</p>
      <Link href="/" className="mt-3 inline-block font-semibold text-indigo-700 underline">Create a survey</Link>
    </div>
  );

  return (
    <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
      {surveys.map((survey) => (
        <li key={survey.id} className="p-5 sm:px-8">
          <h2 className="break-words font-semibold">{survey.question_text}</h2>
          <time dateTime={survey.pub_date} className="mt-1 block text-sm text-slate-600">
            {new Date(survey.pub_date).toLocaleDateString(undefined, { dateStyle: "medium" })}
          </time>
        </li>
      ))}
    </ul>
  );
}
