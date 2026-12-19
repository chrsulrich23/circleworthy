import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";
import { ErrorNote, messageOf, useTitle } from "../ui";

type HistoryItem = {
  id: string;
  title: string;
  body: string | null;
  kind: string;
  permitNumber: string | null;
  permitType: string | null;
  happenedOn: string | null;
};

export function HistoryPage() {
  useTitle("Home History Log");
  const { user } = useAuth();
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [kind, setKind] = useState<"note" | "permit">("note");
  const [permitNumber, setPermitNumber] = useState("");
  const [permitType, setPermitType] = useState("");
  const [error, setError] = useState<string | null>(null);

  function load() {
    api<{ items: HistoryItem[] }>("/api/home-history")
      .then((data) => setItems(data.items))
      .catch((err) => setError(messageOf(err)));
  }
  useEffect(load, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await api("/api/home-history", { body: { title, body, kind, permitNumber, permitType } });
      setTitle("");
      setBody("");
      setPermitNumber("");
      setPermitType("");
      load();
    } catch (err) {
      setError(messageOf(err));
    }
  }

  if (user?.role === "sitter") {
    return (
      <div className="stack-lg">
        <h1>Home History Log</h1>
        <p>This log stays with the homeowner. Pros do not see permits or private home notes.</p>
      </div>
    );
  }

  return (
    <div className="stack-lg" data-testid="home-history">
      <header className="page-head">
        <Link className="back" to="/home">Home</Link>
        <h1>Home History Log</h1>
        <p className="muted">Private notes and permits for your home. These never appear in a circle feed.</p>
      </header>
      <form className="card stack" style={{ padding: 16 }} onSubmit={submit}>
        <div className="seg">
          <button type="button" className={kind === "note" ? "on" : ""} onClick={() => setKind("note")}>Note</button>
          <button type="button" className={kind === "permit" ? "on" : ""} onClick={() => setKind("permit")}>Permit</button>
        </div>
        <label className="field"><span>Title</span><input value={title} onChange={(event) => setTitle(event.target.value)} required /></label>
        {kind === "permit" && (
          <>
            <label className="field"><span>Permit number</span><input value={permitNumber} onChange={(event) => setPermitNumber(event.target.value)} /></label>
            <label className="field"><span>Permit type</span><input value={permitType} onChange={(event) => setPermitType(event.target.value)} placeholder="Roof, electrical, pool" /></label>
          </>
        )}
        <label className="field"><span>Details</span><textarea value={body} onChange={(event) => setBody(event.target.value)} /></label>
        <button className="btn btn-primary">Save to Home History Log</button>
      </form>
      <ErrorNote error={error} />
      {items.map((item) => (
        <article key={item.id} className="card stack" style={{ padding: 14 }} data-testid="history-item">
          <strong>{item.title}</strong>
          {item.kind === "permit" && (
            <span className="pill pill-neutral" data-testid="history-permit">
              Permit{item.permitType ? ` · ${item.permitType}` : ""}{item.permitNumber ? ` · ${item.permitNumber}` : ""}
            </span>
          )}
          {item.body && <p>{item.body}</p>}
        </article>
      ))}
    </div>
  );
}
