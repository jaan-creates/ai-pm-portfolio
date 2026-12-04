"use client";
import { useEffect, useRef, useState } from "react";
import { normalizeTitle, titleValidation, titleWordCount } from "@/lib/item-text";

export function DetailTitleEditor({ title, disabled, onSave }: { title: string; disabled: boolean; onSave: (value: string) => Promise<boolean> }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);
  const [failed, setFailed] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (editing) field.current?.focus(); }, [editing]);
  const error = titleValidation(draft);
  if (!editing) return <button ref={trigger} type="button" className="secondary-button" onClick={() => { setDraft(title); setFailed(false); setEditing(true); }}>Edit title</button>;
  return <form className="detail-title-editor" onSubmit={(event) => {
    event.preventDefault();
    if (error || disabled) return;
    void onSave(normalizeTitle(draft)).then((saved) => {
      setFailed(!saved);
      if (saved) { setEditing(false); window.setTimeout(() => trigger.current?.focus(), 0); }
    });
  }}>
    <label htmlFor="saved-title">Title</label>
    <textarea id="saved-title" ref={field} rows={3} value={draft} onChange={(event) => { setDraft(event.target.value); setFailed(false); }} disabled={disabled} aria-describedby="title-limit" aria-invalid={Boolean(error)} required />
    <p id="title-limit" aria-live="polite">{titleWordCount(draft)} / 29 words · {draft.length} / 240 characters</p>
    {error && <p role="alert">{error}</p>}
    {failed && <p role="alert">The title was not saved. Your changes are still here; try again.</p>}
    <div><button className="capture-button" type="submit" disabled={disabled || Boolean(error)}>{disabled ? "Saving…" : "Save title"}</button><button className="secondary-button" type="button" disabled={disabled} onClick={() => { setEditing(false); window.setTimeout(() => trigger.current?.focus(), 0); }}>Cancel</button></div>
  </form>;
}
