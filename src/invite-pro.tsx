import { useEffect, useMemo, useState, type FormEvent } from "react";
import { byName, categoryBySlug } from "../shared/catalog";
import { api } from "./api";
import { InviteBrand, InviteLink } from "./invite-link";
import { messageOf } from "./ui";

export type Importable = {
  id: string;
  name: string;
  photoUrl: string | null;
  sourceId: string;
  sourceName: string;
  services?: { slug: string; name: string }[];
  serviceLabel?: string;
  companyName?: string | null;
};

function serviceLine(pro: Importable) {
  const label = pro.serviceLabel?.trim() || (pro.services ?? []).map((service) => service.name).filter(Boolean).join(" · ");
  return label;
}

function matchesImport(pro: Importable, needle: string) {
  const bits = [pro.name, pro.companyName ?? "", serviceLine(pro)];
  for (const service of pro.services ?? []) {
    bits.push(service.name, service.slug.replace(/-/g, " "));
    const def = categoryBySlug(service.slug);
    if (def) bits.push(def.name, def.providerNoun, ...def.subServices);
  }
  const hay = bits.join(" ").toLowerCase();
  if (hay.includes(needle)) return true;
  const stem = needle.endsWith("s") ? needle.slice(0, -1) : "";
  return Boolean(stem && hay.includes(stem));
}

export function InvitePro({
  clubId,
  clubName,
  importable,
  onClose,
  onAdded,
  initialName = "",
  initialService = "",
  initialNote = "",
}: {
  clubId: string;
  clubName: string;
  importable: Importable[];
  onClose: () => void;
  onAdded: () => void;
  initialName?: string;
  initialService?: string;
  initialNote?: string;
}) {
  const [mode, setMode] = useState<"new" | "existing">(initialName || !importable.length ? "new" : "existing");
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState("");
  const [service, setService] = useState(initialService || "babysitting");
  const [services, setServices] = useState<{ slug: string; name: string }[]>([]);
  const [note, setNote] = useState(initialNote);
  const [picked, setPicked] = useState(importable[0] ? `${importable[0].id}|${importable[0].sourceId}` : "");
  const [query, setQuery] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const [sample, setSample] = useState("");
  const [added, setAdded] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return importable;
    return importable.filter((pro) => matchesImport(pro, needle));
  }, [importable, query]);

  useEffect(() => {
    const still = filtered.some((pro) => `${pro.id}|${pro.sourceId}` === picked);
    if (!still) setPicked(filtered[0] ? `${filtered[0].id}|${filtered[0].sourceId}` : "");
  }, [filtered, picked]);

  useEffect(() => {
    api<{ categories: { slug: string; name: string; active: boolean }[] }>("/api/categories")
      .then((data) => {
        const live = byName(data.categories.filter((item) => item.active));
        setServices(live);
        if (live[0] && !live.some((item) => item.slug === service)) setService(live[0].slug);
      })
      .catch(() => undefined);
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, service]);

  async function createLink(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError("Add the pro's name so they know the invite is theirs.");
      return;
    }
    setBusy(true);
    try {
      const data = await api<{ url: string; sampleMessage: string }>(`/api/clubs/${clubId}/invites`, {
        body: { role: "sitter", name: name.trim(), service, note: note.trim(), phone: phone.trim() },
      });
      setLink(data.url);
      setSample(data.sampleMessage);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function addExisting(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const [providerId, sourceId] = picked.split("|");
    if (!providerId || !sourceId) {
      setError("Pick a pro from one of your other circles.");
      return;
    }
    setBusy(true);
    try {
      await api(`/api/clubs/${clubId}/providers`, { body: { providerId, fromClubId: sourceId, note: note.trim() } });
      const person = importable.find((item) => item.id === providerId && item.sourceId === sourceId);
      setAdded(person?.name ?? "That pro");
      onAdded();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="invite-back" role="presentation" onClick={onClose}>
      <div
        className="invite-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="invite-pro-title"
        data-testid="invite-pro"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="spread">
          <h2 id="invite-pro-title">Invite a pro</h2>
          <button className="btn btn-ghost" type="button" onClick={onClose}>Close</button>
        </div>
        <p className="muted small">Bring someone you trust into {clubName}. A personal note travels with them.</p>
        <div className="seg">
          <button type="button" className={mode === "new" ? "on" : ""} onClick={() => setMode("new")}>New pro</button>
          <button type="button" className={mode === "existing" ? "on" : ""} onClick={() => setMode("existing")}>From a circle</button>
        </div>
        {mode === "new" ? (
          <form className="stack" onSubmit={createLink}>
            <label className="field"><span>Pro's name</span><input value={name} onChange={(event) => setName(event.target.value)} placeholder="Jordan Lee" required /></label>
            <label className="field"><span>Cell phone (optional)</span><input type="tel" inputMode="tel" autoComplete="tel" placeholder="(352) 555-0199" value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
            <label className="field">
              <span>Trade</span>
              <select value={service} onChange={(event) => setService(event.target.value)}>
                {services.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Your note, optional</span>
              <textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="She watched the kids Saturday and was amazing." />
            </label>
            <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? "Creating link…" : "Create pro invite link"}</button>
          </form>
        ) : (
          <form className="stack" onSubmit={addExisting}>
            {importable.length === 0 && <p className="muted">No other pros to bring over yet. Invite a new one, or share someone after they join another circle.</p>}
            {importable.length > 0 && (
              <label className="field">
                <span>Search</span>
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.preventDefault();
                  }}
                  placeholder="Name or service"
                  data-testid="import-search"
                  autoComplete="off"
                />
              </label>
            )}
            {importable.length > 0 && filtered.length === 0 && <p className="muted">No pros match that search.</p>}
            <div className="stack" data-testid="import-list">
              {filtered.map((pro) => {
                const key = `${pro.id}|${pro.sourceId}`;
                const trade = serviceLine(pro);
                return (
                  <label key={key} className={picked === key ? "import-row on" : "import-row"} data-testid="import-row">
                    <input type="radio" name="import-pro" checked={picked === key} onChange={() => setPicked(key)} />
                    <span className="import-copy">
                      <strong>{pro.name}</strong>
                      {pro.companyName && <span className="import-service">{pro.companyName}</span>}
                      {trade && <span className="import-service" data-testid="import-service">{trade}</span>}
                      <span className="import-source">From {pro.sourceName}</span>
                    </span>
                  </label>
                );
              })}
            </div>
            <label className="field">
              <span>Your note, optional</span>
              <textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Why this circle will be glad you shared them." />
            </label>
            <button className="btn btn-primary" type="submit" disabled={busy || filtered.length === 0}>{busy ? "Adding…" : "Add to this circle"}</button>
            {added && <p className="success">{added} is in {clubName} now.</p>}
          </form>
        )}
        {link && (
          <div className="card stack" data-testid="pro-invite-link" style={{ padding: 16 }}>
            <p style={{ margin: 0 }}>Pro invite link for {clubName}. Send it the way you'd text a friend.</p>
            <InviteLink url={link} message={sample} urlTestId="pro-invite-url" initialPhone={phone} />
            {sample && (
              <div className="invite-preview" data-testid="invite-preview">
                <InviteBrand />
                <pre className="invite-sample">{sample}</pre>
              </div>
            )}
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </div>
  );
}
