"use client";
/**
 * Support: raise a ticket (subject, description, pictures) and follow your
 * tickets' status and Noviz support's solution. Text is shown as text.
 */
import { useEffect, useRef, useState } from "react";
import { AppNav } from "@/components/AppNav";

type Status = "open" | "in_progress" | "resolved";
interface Ticket {
  id: string;
  number: number;
  subject: string;
  description: string;
  status: Status;
  solution: string | null;
  createdAt: string;
  updatedAt: string;
  attachmentCount: number;
  attachments?: { id: string }[];
}

const STATUS: Record<Status, string> = { open: "Open", in_progress: "In progress", resolved: "Resolved" };
const TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX_PICTURES = 3;
const MAX_BYTES = 5 * 1024 * 1024;

async function api(path: string, init?: RequestInit) {
  const res = await fetch(path, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || "Something went wrong. Please try again.");
  return body;
}

export default function SupportPage() {
  const [tab, setTab] = useState<"new" | "mine">("new");
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [open, setOpen] = useState<Ticket | null>(null);
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [pictures, setPictures] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  const load = () => api("/api/support/tickets").then((b) => setTickets(b.tickets || [])).catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, []);

  function addFiles(files: FileList | File[]) {
    setError("");
    const next = [...pictures];
    for (const f of Array.from(files)) {
      if (!TYPES.includes(f.type)) { setError("Only pictures can be attached (PNG, JPEG or WebP)."); continue; }
      if (f.size > MAX_BYTES) { setError("A picture is too large (5 MB at most)."); continue; }
      if (next.length >= MAX_PICTURES) { setError(`${MAX_PICTURES} pictures at most.`); break; }
      next.push(f);
    }
    setPictures(next);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setDone("");
    try {
      const { ticket } = await api("/api/support/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject, description }),
      });
      for (const p of pictures) {
        await api(`/api/support/tickets/${ticket.id}/attachments`, { method: "POST", headers: { "Content-Type": p.type }, body: p });
      }
      setSubject("");
      setDescription("");
      setPictures([]);
      if (fileInput.current) fileInput.current.value = "";
      setDone(`Ticket #${ticket.number} raised. Noviz support will look into it.`);
      await load();
      await show(ticket.id);
      setTab("mine");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function show(id: string) {
    setError("");
    try {
      setOpen((await api(`/api/support/tickets/${id}`)).ticket);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="app">
      <AppNav />
      <main className="support">
        <h1>Support</h1>
        <p className="muted">Tell Noviz support about a problem: what happened, copied text, screenshots.</p>

        <div className="tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "new"} className={tab === "new" ? "on" : ""}
            onClick={() => { setTab("new"); setDone(""); setError(""); }}>New ticket</button>
          <button type="button" role="tab" aria-selected={tab === "mine"} className={tab === "mine" ? "on" : ""}
            onClick={() => { setTab("mine"); setError(""); load(); }}>My tickets{tickets.length ? ` (${tickets.length})` : ""}</button>
        </div>

        {tab === "new" && (
        <form className="panel" onSubmit={submit} onPaste={(e) => e.clipboardData.files.length && addFiles(e.clipboardData.files)}>
          <label>Subject<input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} required /></label>
          <label>
            Description
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={10000} rows={7} required
              placeholder="What happened? Paste the text or a screenshot here." />
          </label>
          <div className="pictures-row">
            <input ref={fileInput} type="file" accept={TYPES.join(",")} multiple onChange={(e) => e.target.files && addFiles(e.target.files)} />
            {pictures.map((p, i) => (
              <span key={i} className="chip">
                {p.name}
                <button type="button" aria-label="Remove" onClick={() => setPictures(pictures.filter((_, j) => j !== i))}>×</button>
              </span>
            ))}
          </div>
          {error && <p className="error">{error}</p>}
          <button type="submit" className="primary" disabled={busy || !subject.trim() || !description.trim()}>{busy ? "Sending…" : "Raise ticket"}</button>
        </form>
        )}

        {tab === "mine" && (<>
        {done && <p className="ok">{done}</p>}
        {error && <p className="error">{error}</p>}
        {tickets.length === 0 ? <p className="muted">No tickets yet.</p> : (
          <table className="tickets">
            <thead><tr><th>#</th><th>Subject</th><th>Status</th><th>Raised</th></tr></thead>
            <tbody>
              {tickets.map((t) => (
                <tr key={t.id} onClick={() => show(t.id)} className={open?.id === t.id ? "on" : ""}>
                  <td>{t.number}</td><td>{t.subject}</td>
                  <td><span className={`pill ${t.status}`}>{STATUS[t.status]}</span></td>
                  <td>{new Date(t.createdAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {open && (
          <section className="panel">
            <h2>#{open.number} {open.subject} <span className={`pill ${open.status}`}>{STATUS[open.status]}</span></h2>
            <p className="muted">Raised {new Date(open.createdAt).toLocaleString()} · updated {new Date(open.updatedAt).toLocaleString()}</p>
            <pre className="text">{open.description}</pre>
            {!!open.attachments?.length && (
              <div className="thumbs">
                {open.attachments.map((a) => (
                  <a key={a.id} href={`/api/support/tickets/${open.id}/attachments/${a.id}`} target="_blank" rel="noopener noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/support/tickets/${open.id}/attachments/${a.id}`} alt="Picture attached to the ticket" />
                  </a>
                ))}
              </div>
            )}
            <h3>Solution</h3>
            {open.solution ? <pre className="text">{open.solution}</pre> : <p className="muted">Not yet. Noviz support will add it here.</p>}
          </section>
        )}
        </>)}
      </main>
    </div>
  );
}
