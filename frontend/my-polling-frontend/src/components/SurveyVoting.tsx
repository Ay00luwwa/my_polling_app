"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { getSurveyResults, rateLimitMessage, sendVote, SurveyApiError, type SurveyResults } from "../lib/surveys";
import ShareSurvey from "./ShareSurvey";

const refreshMs = 5000;
type Ballot = { token: string; choiceIds?: number[] };

function readBallot(key: string): Ballot | null {
  try {
    // Ballots saved before surveys had several questions hold a single choiceId.
    const saved: (Ballot & { choiceId?: number }) | null = JSON.parse(localStorage.getItem(key) || "null");
    if (typeof saved?.token !== "string") return null;
    return {
      token: saved.token,
      choiceIds: saved.choiceIds ?? (saved.choiceId === undefined ? undefined : [saved.choiceId]),
    };
  } catch {
    return null;
  }
}

function saveBallot(key: string, ballot: Ballot) {
  try {
    localStorage.setItem(key, JSON.stringify(ballot));
  } catch {
    // The component still retains the ballot for this open page.
  }
}

export default function SurveyVoting({ id }: { id: string }) {
  const [survey, setSurvey] = useState<SurveyResults | null>(null);
  const [problem, setProblem] = useState<"offline" | "missing" | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [selected, setSelected] = useState<Record<number, number>>({});
  const [votedFor, setVotedFor] = useState<number[] | null>(null);
  const [sending, setSending] = useState(false);
  const [voteError, setVoteError] = useState("");
  const ballot = useRef<Ballot | null>(null);
  const submitting = useRef(false);
  const ballotKey = `survey-creator:ballot:${id}`;

  useEffect(() => {
    function loadBallot() {
      const saved = readBallot(ballotKey);
      if (saved) {
        ballot.current = saved;
        setVotedFor(saved.choiceIds ?? null);
      }
    }
    function onStorage(event: StorageEvent) {
      if (event.key === ballotKey) loadBallot();
    }
    loadBallot();
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [ballotKey]);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;

    async function load() {
      if (document.hidden) return;
      const request = new AbortController();
      controller = request;
      let retry = true;
      try {
        const results = await getSurveyResults(id, request.signal);
        if (!active || request.signal.aborted) return;
        setSurvey(results);
        setProblem(null);
      } catch (error) {
        if (!active || request.signal.aborted) return;
        if (error instanceof SurveyApiError && error.status === 404) {
          setSurvey(null);
          setProblem("missing");
          retry = false;
        } else {
          setProblem("offline");
        }
      } finally {
        if (retry && active && !request.signal.aborted && !document.hidden) {
          timer = setTimeout(load, refreshMs);
        }
      }
    }

    function onVisibility() {
      clearTimeout(timer);
      controller?.abort();
      void load();
    }

    void load();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      clearTimeout(timer);
      controller?.abort();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [id, refresh]);

  const questions = survey?.questions ?? [];
  const answerable = questions.filter((question) => question.choices.length > 0);
  const answers = answerable.flatMap((question) =>
    question.choices.filter((choice) => choice.id === selected[question.id]).map((choice) => choice.id));
  const canVote = answerable.length > 0 && answers.length === answerable.length;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canVote || submitting.current || votedFor !== null) return;

    const current = readBallot(ballotKey) ?? ballot.current;
    if (current?.choiceIds !== undefined) {
      setVotedFor(current.choiceIds);
      return;
    }

    submitting.current = true;
    setSending(true);
    setVoteError("");
    try {
      const pending = current ?? { token: crypto.randomUUID() };
      ballot.current = pending;
      saveBallot(ballotKey, pending);
      const result = await sendVote(id, answers, pending.token);
      const confirmed = { ...pending, choiceIds: result.choice_ids };
      ballot.current = confirmed;
      saveBallot(ballotKey, confirmed);
      setVotedFor(result.choice_ids);
      setRefresh((value) => value + 1);
    } catch (error) {
      setVoteError(rateLimitMessage(error, "Too many votes were submitted from this network.") ??
        "Your vote couldn’t be confirmed. Try again.");
    } finally {
      submitting.current = false;
      setSending(false);
    }
  }

  if (!survey) {
    return (
      <div className="vote-error-page">
        <h1 className="page-title">{problem === "missing" ? "Survey unavailable" : "Survey"}</h1>
        <div className="list-message">
          {problem === "missing" ? (
            <Link className="text-link" href="/questions">Browse surveys</Link>
          ) : problem === "offline" ? (
            <>
              <p role="alert">Couldn’t load the survey.</p>
              <button className="button button-secondary" onClick={() => setRefresh((value) => value + 1)}>Try again</button>
            </>
          ) : <p role="status">Loading survey…</p>}
        </div>
      </div>
    );
  }

  // A lone question usually doubles as the title, so don't show it twice.
  const showQuestionText = questions.length > 1 || questions[0]?.question_text !== survey.title;
  const totals = questions.map((question) =>
    question.choices.reduce((sum, choice) => sum + Math.max(0, choice.votes), 0));

  return (
    <>
      <div className="vote-heading">
        <h1 className="page-title">{survey.title}</h1>
        <ShareSurvey id={survey.id} />
      </div>
      <div className="composer vote-layout">
        <section className="editor" aria-labelledby="vote-title">
          <h2 className="vote-section-title" id="vote-title">Cast your vote</h2>
          {votedFor !== null ? (
            <div role="status" className="notice notice-success">
              <p>{votedFor.length > 1 ? "Votes counted." : "Vote counted."} You picked:</p>
              <ul>
                {questions.flatMap((question) => question.choices
                  .filter((choice) => votedFor.includes(choice.id))
                  .map((choice) => (
                    <li key={choice.id}>
                      {showQuestionText && <>{question.question_text} </>}<strong>{choice.choice_text}</strong>
                    </li>
                  )))}
              </ul>
            </div>
          ) : answerable.length === 0 ? (
            <p className="meta">This survey has no answer options yet.</p>
          ) : (
            <form onSubmit={submit}>
              {answerable.map((question) => (
                <fieldset className="question-block" key={question.id} disabled={sending}>
                  <legend className={showQuestionText ? "vote-question" : "sr-only"}>{question.question_text}</legend>
                  <div className="preview-answers">
                    {question.choices.map((choice) => (
                      <label className="preview-option" key={choice.id}>
                        <input type="radio" name={`vote-choice-${question.id}`} checked={selected[question.id] === choice.id}
                          onChange={() => { setSelected({ ...selected, [question.id]: choice.id }); setVoteError(""); }} />
                        <span>{choice.choice_text}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
              {voteError && <p className="notice notice-error" role="alert">{voteError}</p>}
              <div className="editor-footer">
                <button type="submit" className="button button-primary" disabled={!canVote || sending}>
                  {sending ? "Submitting…" : "Submit vote"}
                </button>
                <p className="meta">
                  {answerable.length > 1 && `${answers.length} of ${answerable.length} answered. `}One vote per browser.
                </p>
              </div>
            </form>
          )}
        </section>
        <section className="preview" aria-labelledby="results-title">
          <h2 className="vote-section-title" id="results-title">Live results</h2>
          {problem === "offline" && <p className="meta results-note">Reconnecting. Showing the last results.</p>}
          {questions.map((question, index) => (
            <div className="question-block" key={question.id}>
              {showQuestionText && <h3 className="vote-question">{question.question_text}</h3>}
              <p className="meta results-note">{totals[index]} {totals[index] === 1 ? "vote" : "votes"}</p>
              <ul className="result-rows">
                {question.choices.map((choice) => {
                  const votes = Math.max(0, choice.votes);
                  const percentage = totals[index] ? Math.round(votes / totals[index] * 100) : 0;
                  return (
                    <li key={choice.id} className="result-row">
                      <div className="result-label">
                        <span>{choice.choice_text}</span>
                        <span className="meta">{votes} · {percentage}%</span>
                      </div>
                      <div className="result-track" aria-hidden="true">
                        <span style={{ width: `${percentage}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {answerable.length === 0 && <p className="meta">Results appear when people vote.</p>}
        </section>
      </div>
    </>
  );
}
