import { useState, type FormEvent } from "react";
import {
  PRICE_SENTIMENT_LABELS,
  PRICE_SENTIMENTS,
  VOUCH_TAG_LABELS,
  VOUCH_TAGS,
  vouchTagLabel,
  type PriceSentiment,
  type VouchTag,
  type VouchTagRollup,
} from "../shared/vouch";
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

export function VouchTagPicker({
  value,
  onChange,
}: {
  value: VouchTag[];
  onChange: (value: VouchTag[]) => void;
}) {
  function toggle(tag: VouchTag) {
    onChange(value.includes(tag) ? value.filter((item) => item !== tag) : [...value, tag]);
  }

  return (
    <div className="sentiment-pick" role="group" aria-label="What stood out" data-testid="vouch-tags">
      {VOUCH_TAGS.map((tag) => {
        const on = value.includes(tag);
        return (
          <button
            key={tag}
            type="button"
            aria-pressed={on}
            className={on ? "btn btn-primary" : "btn btn-ghost"}
            data-testid={`vouch-tag-${tag}`}
            onClick={() => toggle(tag)}
          >
            {VOUCH_TAG_LABELS[tag]}
          </button>
        );
      })}
    </div>
  );
}

export function VouchTagLine({ tags }: { tags?: string[] | null }) {
  const items = (tags ?? []).map((tag) => vouchTagLabel(tag)).filter(Boolean);
  if (!items.length) return null;
  return <span className="vouch-tag-line">{items.join(" · ")}</span>;
}

export function ProVouchBadges({ tags }: { tags?: VouchTagRollup[] | null }) {
  if (!tags?.length) return null;
  return (
    <span className="vouch-tag-badges" data-testid="pro-vouch-badges">
      {tags.map((item) => (
        <span key={item.tag} className="pill pill-trust">
          {item.count > 1 ? `${item.label} · ${item.count}` : item.label}
        </span>
      ))}
    </span>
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
  const [tags, setTags] = useState<VouchTag[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/vouches", {
        body: { clubId, providerId, body, priceSentiment: sentiment || undefined, tags },
      });
      setBody("");
      setSentiment("");
      setTags([]);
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
      <div className="field">
        <span>What stood out? (optional)</span>
        <VouchTagPicker value={tags} onChange={setTags} />
      </div>
      <ErrorNote error={error} />
      <button className="btn btn-ghost" type="submit" disabled={busy}>{busy ? "Saving…" : "Vouch"}</button>
    </form>
  );
}
