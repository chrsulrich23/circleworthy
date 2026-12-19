import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { canUseRepairQuotes } from "../shared/repair-quotes";
import { api } from "./api";
import { useAuth } from "./auth";
import { AccessDenied, ErrorNote, messageOf } from "./ui";

export type RepairQuote = {
  id: string;
  requestId: string;
  token: string;
  status: string;
  amountCents: number | null;
  message: string | null;
  category: string;
  defectSummary: string;
  city: string | null;
  zip: string | null;
  vouchedByCircle: boolean;
  licensedAndInsured: boolean;
  licenseVerified: boolean;
  magicUrl: string;
};

export function RepairQuotesPanel() {
  const { user } = useAuth();
  const [items, setItems] = useState<RepairQuote[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [message, setMessage] = useState("");
  const allowed = canUseRepairQuotes(user);

  function load() {
    if (!allowed || !user?.inspectbidOptIn) {
      setItems([]);
      return;
    }
    api<{ items: RepairQuote[] }>("/api/me/repair-quotes")
      .then((data) => setItems(data.items))
      .catch((err) => setError(messageOf(err)));
  }

  useEffect(load, [allowed, user?.id, user?.inspectbidOptIn]);

  if (!allowed || !user) return null;

  async function submit(event: FormEvent, id: string) {
    event.preventDefault();
    setError(null);
    const cents = Math.round(Number(amount) * 100);
    try {
      await api(`/api/me/repair-quotes/${id}`, { body: { amountCents: cents, message } });
      setAmount("");
      setMessage("");
      setOpenId(null);
      load();
    } catch (err) {
      setError(messageOf(err));
    }
  }

  return (
    <section className="stack" data-testid="repair-quotes-tab">
      <div className="spread">
        <h2>Repair Quotes</h2>
        <Link className="small-link" to="/repair-quotes">Open Repair Quotes</Link>
      </div>
      {!user.inspectbidOptIn && (
        <p className="muted">Turn on <Link to="/profile">Receive InspectBid repair requests</Link> to see matched jobs.</p>
      )}
      <ErrorNote error={error} />
      {user.inspectbidOptIn && items.length === 0 && <p className="muted">No InspectBid repair requests right now.</p>}
      {items.map((item) => (
        <article key={item.id} className="card stack" style={{ padding: 14 }} data-testid="repair-quote-card">
          <strong>{item.defectSummary}</strong>
          <span className="muted small">{item.category}{item.city ? ` · ${item.city}` : ""}{item.zip ? ` ${item.zip}` : ""}</span>
          <span className="checks">
            {item.vouchedByCircle && <span className="pill pill-trust">Vouched by your circle</span>}
            {item.licensedAndInsured && <span className="pill pill-trust">Licensed & Insured</span>}
            {item.licenseVerified && !item.licensedAndInsured && <span className="pill pill-trust">License Verified</span>}
          </span>
          {item.status === "quoted" ? (
            <p className="small">Quote sent{item.amountCents ? ` · $${(item.amountCents / 100).toFixed(0)}` : ""}.</p>
          ) : (
            <>
              <button type="button" className="btn btn-primary" onClick={() => setOpenId(item.id)}>Send a quote</button>
              <a className="small-link" href={item.magicUrl}>Open magic-link response</a>
            </>
          )}
          {openId === item.id && (
            <form className="stack" onSubmit={(event) => submit(event, item.id)}>
              <label className="field"><span>Quote amount</span><input data-testid="repair-quote-amount" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="285" /></label>
              <label className="field"><span>Note</span><textarea data-testid="repair-quote-note" value={message} onChange={(event) => setMessage(event.target.value)} placeholder="I can replace the valve and check the shutoff." /></label>
              <button className="btn btn-primary">Submit quote</button>
            </form>
          )}
        </article>
      ))}
    </section>
  );
}

export function RepairQuotesPage() {
  const { user } = useAuth();
  if (!canUseRepairQuotes(user)) {
    return (
      <AccessDenied
        title="Repair Quotes aren't available"
        body="InspectBid repair quotes are for trade and home-service pros. Babysitting jobs stay on your Jobs list."
        to="/bookings"
        action="Back to Jobs"
        testId="repair-quotes-unavailable"
      />
    );
  }
  return (
    <div className="stack-lg">
      <header className="page-head">
        <h1>Repair Quotes</h1>
        <p className="muted">InspectBid repair requests matched to your trade.</p>
      </header>
      <RepairQuotesPanel />
    </div>
  );
}
