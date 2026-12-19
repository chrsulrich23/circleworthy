import { useState, type FormEvent } from "react";
import { PRICE_SENTIMENT_LABELS, PRICE_SENTIMENTS, type PriceSentiment } from "../shared/vouch";
import { api } from "./api";
import { ErrorNote, messageOf } from "./ui";

export function PriceSentimentPicker({
  value,
  onChange,
}: {
  value: PriceSentiment | "";
  onChange: (value: PriceSentiment) => void;
}) {
  return (
    <div className="sentiment-pick" role="radiogroup" aria-label="How the price felt" data-testid="price-sentiment">
      {PRICE_SENTIMENTS.map((item) => (
        <button
          key={item}
          type="button"
          role="radio"
          aria-checked={value === item}
          className={value === item ? "btn btn-primary" : "btn btn-ghost"}
          data-testid={`sentiment-${item}`}
          onClick={() => onChange(item)}
        >
          {PRICE_SENTIMENT_LABELS[item]}
        </button>
      ))}
    </div>
  );
}

export function VouchForm({
  clubId,
  providerId,
  providerName,
  onDone,
}: {
  clubId: string;
  providerId: string;
  providerName: string;
  onDone?: () => void;
}) {
  const [body, setBody] = useState("");
  const [sentiment, setSentiment] = useState<PriceSentiment | "">("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/vouches", {
        body: { clubId, providerId, body, priceSentiment: sentiment || undefined },
      });
      setBody("");
      setSentiment("");
      onDone?.();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={submit} data-testid="vouch-form">
      <label className="field">
        <span>Vouch for {providerName}</span>
        <textarea value={body} onChange={(event) => setBody(event.target.value)} required placeholder="Why people in the circle can trust them." />
      </label>
      <div className="field">
        <span>How did the price feel?</span>
        <PriceSentimentPicker value={sentiment} onChange={setSentiment} />
      </div>
      <ErrorNote error={error} />
      <button className="btn btn-ghost" type="submit" disabled={busy}>{busy ? "Saving…" : "Vouch"}</button>
    </form>
  );
}
