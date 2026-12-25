"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { getSurveyResults, sendVote, SurveyApiError, type SurveyResults } from "../lib/surveys";
import ShareSurvey from "./ShareSurvey";

const refreshMs = 5000;
type Ballot = { token: string; choiceId?: number };

function readBallot(key: string): Ballot | null {
  try {
    const ballot: Ballot | null = JSON.parse(localStorage.getItem(key) || "null");
    return typeof ballot?.token === "string" ? ballot : null;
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
  const [selected, setSelected] = useState<number | null>(null);
  const [votedFor, setVotedFor] = useState<number | null>(null);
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
        setVotedFor(saved.choiceId ?? null);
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

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selected === null || submitting.current || votedFor !== null) return;

    const current = readBallot(ballotKey) ?? ballot.current;
    if (current?.choiceId !== undefined) {
      setVotedFor(current.choiceId);
      return;
    }

    submitting.current = true;
    setSending(true);
    setVoteError("");
    try {
      const pending = current ?? { token: crypto.randomUUID() };
      ballot.current = pending;
      saveBallot(ballotKey, pending);
      const result = await sendVote(id, selected, pending.token);
      const confirmed = { ...pending, choiceId: result.choice_id };
      ballot.current = confirmed;
      saveBallot(ballotKey, confirmed);
      setVotedFor(result.choice_id);
      setRefresh((value) => value + 1);
    } catch {
      setVoteError("Your vote couldn’t be confirmed. Try again.");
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

  const choices = survey.choices;
  const total = choices.reduce((sum, choice) => sum + Math.max(0, choice.votes), 0);
  const canVote = choices.some((choice) => choice.id === selected);
  const confirmedChoice = choices.find((choice) => choice.id === votedFor);

  return (
    <>
      <div className="vote-heading">
        <h1 className="page-title">{survey.question_text}</h1>
        <ShareSurvey id={survey.id} />
      </div>
      <div className="composer vote-layout">
        <section className="editor" aria-labelledby="vote-title">
          <h2 className="vote-section-title" id="vote-title">Cast your vote</h2>
          {votedFor !== null ? (
            <p role="status" className="notice notice-success">
              Vote counted.{confirmedChoice && <> You picked <strong>{confirmedChoice.choice_text}</strong>.</>}
            </p>
          ) : choices.length === 0 ? (
            <p className="meta">This survey has no answer options yet.</p>
          ) : (
            <form onSubmit={submit}>
              <fieldset className="preview-answers" disabled={sending}>
                <legend className="sr-only">Pick an answer</legend>
                {choices.map((choice) => (
                  <label className="preview-option" key={choice.id}>
                    <input type="radio" name="vote-choice" checked={selected === choice.id}
                      onChange={() => { setSelected(choice.id); setVoteError(""); }} />
                    <span>{choice.choice_text}</span>
                  </label>
                ))}
              </fieldset>
              {voteError && <p className="notice notice-error" role="alert">{voteError}</p>}
              <div className="editor-footer">
                <button type="submit" className="button button-primary" disabled={!canVote || sending}>
                  {sending ? "Submitting…" : "Submit vote"}
                </button>
                <p className="meta">One vote per browser.</p>
              </div>
            </form>
          )}
        </section>
        <section className="preview" aria-labelledby="results-title">
          <div className="results-header">
            <h2 className="vote-section-title" id="results-title">Live results</h2>
            <p className="meta">{total} {total === 1 ? "vote" : "votes"}</p>
          </div>
          {problem === "offline" && <p className="meta results-note">Reconnecting. Showing the last results.</p>}
          <ul className="result-rows">
            {choices.map((choice) => {
              const votes = Math.max(0, choice.votes);
              const percentage = total ? Math.round(votes / total * 100) : 0;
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
          {choices.length === 0 && <p className="meta">Results appear when people vote.</p>}
        </section>
      </div>
    </>
  );
}
