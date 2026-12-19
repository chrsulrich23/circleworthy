import { useEffect, useMemo, useState, type FormEvent } from "react";
import { api } from "./api";
import { byName } from "../shared/catalog";
import { prosMatchingTrade, type QuotePro } from "../shared/quote";
import { ErrorNote, messageOf } from "./ui";
import { resizePhoto } from "./photo";

export function QuoteRequest({
  pros,
  clubId,
  presetIds = [],
  defaultCategory = "",
}: {
  pros: QuotePro[];
  clubId?: string;
  presetIds?: string[];
  defaultCategory?: string;
}) {
  const [open, setOpen] = useState(presetIds.length > 0);
  const [categories, setCategories] = useState<{ slug: string; name: string }[]>([]);
  const [category, setCategory] = useState(defaultCategory);
  const [description, setDescription] = useState("");
  const [picked, setPicked] = useState<string[]>(presetIds.slice(0, 3));
  const [photos, setPhotos] = useState<string[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [broaden, setBroaden] = useState(false);
  useEffect(() => {
    api<{ categories: { slug: string; name: string; active: boolean }[] }>("/api/categories")
      .then((data) => {
        const live = byName(data.categories.filter((item) => item.active));
        setCategories(live);
        const preferred = defaultCategory && live.some((item) => item.slug === defaultCategory) ? defaultCategory : live[0]?.slug;
        if (preferred && !live.some((item) => item.slug === category)) setCategory(preferred);
      })
      .catch(() => undefined);
  }, [category, defaultCategory]);
  const matching = useMemo(() => prosMatchingTrade(pros, category, false), [pros, category]);
  const visible = useMemo(() => prosMatchingTrade(pros, category, broaden), [pros, category, broaden]);
  const tradeName = categories.find((item) => item.slug === category)?.name ?? "this trade";
  useEffect(() => {
    setBroaden(false);
  }, [category]);
  useEffect(() => {
    const allowed = new Set(visible.map((pro) => pro.id));
    setPicked((current) => current.filter((id) => allowed.has(id)));
  }, [visible]);
  if (pros.length === 0) return null;

  function toggle(id: string) {
    setPicked((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      if (current.length >= 3) return current;
      return [...current, id];
    });
  }

  async function addPhoto(file: File) {
    if (photos.length >= 2) return;
    const url = await resizePhoto(file);
    setPhotos((current) => [...current, url].slice(0, 2));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const data = await api<{ recipients: { name: string }[] }>("/api/quote-requests", {
        body: { description, category, providerIds: picked, photos, clubId },
      });
      setDescription("");
      setPhotos([]);
      setNote(`Sent to ${data.recipients.map((person) => person.name).join(", ")}. They can reply in your inbox.`);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card stack" style={{ padding: 16 }} data-testid="quote-request">
      <div className="spread">
        <h2>Request a quote <span className="preview-label">Preview · ask 2–3 pros</span></h2>
        <button className="btn btn-ghost" type="button" onClick={() => setOpen((value) => !value)}>{open ? "Hide" : "Start"}</button>
      </div>
      <p className="muted small">One tap can send this to 2–3 pros you already trust. It is not sent to anyone else.</p>
      {open && (
        <form className="stack" onSubmit={submit}>
          <label className="field">
            <span>Trade</span>
            <select data-testid="quote-trade" value={category} onChange={(event) => setCategory(event.target.value)}>
              {categories.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}
            </select>
          </label>
          <label className="field">
            <span>What needs doing?</span>
            <textarea value={description} onChange={(event) => setDescription(event.target.value)} required placeholder="Describe the job in a sentence or two." />
          </label>
          <div className="stack" data-testid="quote-pros">
            {visible.map((pro) => (
              <label key={pro.id} className="check">
                <input type="checkbox" checked={picked.includes(pro.id)} onChange={() => toggle(pro.id)} />
                {pro.name}
              </label>
            ))}
            {matching.length === 0 && !broaden && (
              <div className="stack" data-testid="quote-empty">
                <p className="muted">No pros in this circle offer {tradeName}.</p>
                <button className="btn btn-ghost" type="button" data-testid="quote-broaden" onClick={() => setBroaden(true)}>
                  Show all pros in this circle
                </button>
              </div>
            )}
            {broaden && matching.length === 0 && (
              <p className="muted small" data-testid="quote-broadened">Showing every trusted pro in this circle.</p>
            )}
          </div>
          <label className="btn btn-ghost">
            Add a photo ({photos.length}/2)
            <input type="file" accept="image/*" hidden onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) addPhoto(file).catch((err) => setError(messageOf(err)));
              event.target.value = "";
            }} />
          </label>
          {note && <p className="success">{note}</p>}
          <ErrorNote error={error} />
          <button className="btn btn-primary" disabled={busy || picked.length === 0}>Send to {picked.length || ""} {picked.length === 1 ? "pro" : "pros"}</button>
        </form>
      )}
    </section>
  );
}
