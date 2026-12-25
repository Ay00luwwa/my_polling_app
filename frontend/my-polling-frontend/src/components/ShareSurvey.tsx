"use client";

import { useState } from "react";
import { surveyPath } from "../lib/surveys";

const publicSite = process.env.NEXT_PUBLIC_SURVEY_SITE_URL?.trim();

export default function ShareSurvey({ id }: { id: number }) {
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState("");

  async function copyLink() {
    const url = new URL(surveyPath(id), publicSite || window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setFallback("");
    } catch {
      setFallback(url);
    }
  }

  return (
    <div className="share-survey">
      <button type="button" className="button button-secondary" onClick={copyLink}>
        {copied ? "Link copied" : "Copy link"}
      </button>
      <span className="sr-only" role="status">{copied ? "Survey link copied to the clipboard." : ""}</span>
      {fallback && (
        <input className="input share-url" aria-label="Survey link" readOnly value={fallback}
          ref={(input) => { input?.select(); }} />
      )}
    </div>
  );
}
