"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { draftPath, isDraftStorageEvent, listSavedDrafts, migrateLegacyDraft } from "../lib/drafts";

export default function DraftList() {
  const [drafts, setDrafts] = useState<ReturnType<typeof listSavedDrafts> | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    function refresh() {
      try {
        migrateLegacyDraft();
        setDrafts(listSavedDrafts());
        setUnavailable(false);
      } catch {
        setUnavailable(true);
      }
    }

    function onStorage(event: StorageEvent) {
      if (isDraftStorageEvent(event)) refresh();
    }

    refresh();
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  return (
    <>
      <div className="drafts-actions">
        <p className="meta">Drafts are saved in this browser.</p>
        <Link href="/" className="button button-primary">New survey <span aria-hidden="true">+</span></Link>
      </div>
      {unavailable ? (
        <p role="alert" className="list-message">Saved drafts are unavailable in this browser.</p>
      ) : drafts === null ? (
        <p role="status" className="list-message">Loading drafts…</p>
      ) : drafts.length === 0 ? (
        <p className="list-message">You have no saved drafts yet.</p>
      ) : (
        <ul className="survey-list">
          {drafts.map((draft) => {
            const title = draft.title.trim() || draft.questions[0].question_text.trim() || "Untitled survey";
            const edited = new Date(draft.updatedAt);
            return (
              <li className="survey-row" key={draft.id}>
                <h2><Link className="survey-link" href={draftPath(draft.id)}>{title}</Link></h2>
                <time className="meta" dateTime={edited.toISOString()}>
                  {edited.toLocaleDateString(undefined, { dateStyle: "medium" })}
                </time>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
