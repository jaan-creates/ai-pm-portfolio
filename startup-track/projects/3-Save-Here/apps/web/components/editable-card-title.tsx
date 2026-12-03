"use client";
import { useEffect, useRef, useState } from "react";

export function EditableCardTitle({ title, disabled, onSave }: { title: string; disabled: boolean; onSave: (title: string) => Promise<boolean> }) {
  const input = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState(false);
  useEffect(() => { if (editing) input.current?.focus(); }, [editing]);
  const [draft, setDraft] = useState(title);
  const [message, setMessage] = useState<string | null>(null);
  return <div className="editable-card-title" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
    {editing ? <form onSubmit={(event) => { event.preventDefault(); void (async () => {
      const saved = await onSave(draft.trim());
      if (saved) setEditing(false);
      else setMessage("Could not save the title. Please try again.");
    })(); }}>
      <label>Title<input ref={input} value={draft} onChange={(event) => setDraft(event.target.value)} required maxLength={240} disabled={disabled} /></label>
      <div><button type="submit" disabled={disabled}>{disabled ? "Saving…" : "Save title"}</button><button type="button" disabled={disabled} onClick={() => setEditing(false)}>Cancel</button></div>
      {message && <p role="status">{message}</p>}
    </form> : <div className="card-title-row"><h3>{title}</h3><button type="button" disabled={disabled} onClick={() => { setDraft(title); setMessage(null); setEditing(true); }} aria-label={`Edit title: ${title}`}>Edit</button></div>}
  </div>;
}
