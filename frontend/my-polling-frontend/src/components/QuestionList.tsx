"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { listSurveys, surveyPath, type SurveySummary } from "../lib/surveys";

export default function QuestionList() {
  const [surveys, setSurveys] = useState<SurveySummary[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const [oldestFirst, setOldestFirst] = useState(false);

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

  if (status === "loading") return <p role="status" className="list-message">Loading surveys…</p>;
  if (status === "error") {
    return (
      <div className="list-message">
        <p role="alert">Surveys are unavailable right now.</p>
        <button type="button" className="button button-secondary"
          onClick={() => { setStatus("loading"); setAttempt(attempt + 1); }}>Try again</button>
      </div>
    );
  }
  if (surveys.length === 0) {
    return (
      <div className="list-message">
        <p>No surveys have been published yet.</p>
        <Link href="/" className="button button-primary">Create a survey <span aria-hidden="true">↗</span></Link>
      </div>
    );
  }

  const search = query.trim().toLowerCase();
  const matches = surveys.filter((survey) => survey.title.toLowerCase().includes(search));
  if (oldestFirst) matches.sort((a, b) => Date.parse(a.pub_date) - Date.parse(b.pub_date));

  return (
    <>
      <div className="browse-controls">
        <div className="search-control">
          <label className="field-title" htmlFor="survey-search">Search surveys</label>
          <input className="input" id="survey-search" type="search" placeholder="Find a survey"
            value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
        <div className="sort-control">
          <label className="field-title" htmlFor="survey-sort">Sort by</label>
          <select className="input" id="survey-sort" value={oldestFirst ? "oldest" : "newest"}
            onChange={(event) => setOldestFirst(event.target.value === "oldest")}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </div>
      </div>
      <p className="meta result-count" role="status">
        {search ? `${matches.length} of ${surveys.length} surveys` : `${surveys.length} ${surveys.length === 1 ? "survey" : "surveys"}`}
      </p>
      {matches.length === 0 ? (
        <div className="list-message">
          <p>No surveys match your search.</p>
          <button type="button" className="button button-secondary" onClick={() => setQuery("")}>Clear search</button>
        </div>
      ) : (
        <ul className="survey-list">
          {matches.map((survey) => (
            <li key={survey.id} className="survey-row">
              <h2><Link className="survey-link" href={surveyPath(survey.id)}>{survey.title}</Link></h2>
              <p className="meta">
                {survey.question_count} {survey.question_count === 1 ? "question" : "questions"}
                {" · "}
                <time dateTime={survey.pub_date}>
                  {new Date(survey.pub_date).toLocaleDateString(undefined, { dateStyle: "medium" })}
                </time>
              </p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
