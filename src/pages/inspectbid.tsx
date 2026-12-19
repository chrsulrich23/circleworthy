import { useEffect, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { api } from "../api";
import { BrandLockup, ErrorNote, messageOf, useTitle } from "../ui";

type Quote = {
  status: string;
  amountCents: number | null;
  message: string | null;
  category: string;
  defectSummary: string;
  city: string | null;
  zip: string | null;
  providerName: string;
  vouchedByCircle: boolean;
  licensedAndInsured: boolean;
  licenseVerified: boolean;
};

export function InspectBidRespondPage() {
  useTitle("Repair quote");
  const { token } = useParams();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [amount, setAmount] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!token) return;
    api<{ quote: Quote }>(`/api/inspectbid/respond/${token}`)
      .then((data) => {
        setQuote(data.quote);
        if (data.quote.amountCents) setAmount(String(data.quote.amountCents / 100));
        if (data.quote.message) setMessage(data.quote.message);
        if (data.quote.status === "quoted") setSaved(true);
      })
      .catch((err) => setError(messageOf(err)));
  }, [token]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    setError(null);
    try {
      const data = await api<{ quote: Quote }>(`/api/inspectbid/respond/${token}`, {
        body: { amountCents: Math.round(Number(amount) * 100), message },
      });
      setQuote(data.quote);
      setSaved(true);
    } catch (err) {
      setError(messageOf(err));
    }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card stack" data-testid="inspectbid-respond">
        <BrandLockup size={36} />
        <h1>InspectBid repair quote</h1>
        {quote && (
          <>
            <p className="muted">{quote.providerName}</p>
            <p>{quote.defectSummary}</p>
            <p className="small muted">{quote.category}{quote.city ? ` · ${quote.city}` : ""}{quote.zip ? ` ${quote.zip}` : ""}</p>
            <span className="checks">
              {quote.vouchedByCircle && <span className="pill pill-trust">Vouched by your circle</span>}
              {quote.licensedAndInsured && <span className="pill pill-trust">Licensed & Insured</span>}
              {quote.licenseVerified && !quote.licensedAndInsured && <span className="pill pill-trust">License Verified</span>}
            </span>
            {quote.status === "quoted" || saved ? (
              <p className="success" data-testid="quote-sent">
                Quote sent{quote.amountCents ? ` · $${(quote.amountCents / 100).toFixed(0)}` : ""}.
              </p>
            ) : (
              <form className="stack" onSubmit={submit}>
                <label className="field"><span>Quote amount</span><input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
                <label className="field"><span>Note</span><textarea value={message} onChange={(event) => setMessage(event.target.value)} /></label>
                <button className="btn btn-primary btn-block">Send quote</button>
              </form>
            )}
          </>
        )}
        <ErrorNote error={error} />
      </div>
    </div>
  );
}
