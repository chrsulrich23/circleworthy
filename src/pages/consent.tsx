import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { brand } from "../../shared/brand";
import { api } from "../api";
import { BrandLockup, ErrorNote, messageOf, useTitle } from "../ui";

type Consent = { name: string; age: number | null; trades: string[]; status: "pending" | "approved" };

export function Consent() {
  useTitle("Approve a teen pro");
  const { token = "" } = useParams();
  const [consent, setConsent] = useState<Consent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Consent>(`/api/consent/${token}`)
      .then(setConsent)
      .catch((err) => setError(messageOf(err)));
  }, [token]);

  async function approve(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/api/consent/${token}`, { body: { confirmed: true } });
      setConsent((current) => (current ? { ...current, status: "approved" } : current));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card stack">
        <BrandLockup size={36} />
        <h1>Approve teen pro account</h1>
        <ErrorNote error={error} />
        {!consent && !error && <p className="muted">Loading…</p>}
        {consent && (
          <>
            <p>
              <strong>{consent.name}</strong>
              {consent.age != null ? `, ${consent.age}` : ""} wants to offer {consent.trades.join(", ") || "a service"} on {brand.name}.
            </p>
            <ul className="plain">
              <li>Their profile stays inside the private circles that invite them.</li>
              <li>You are copied on booking requests.</li>
              <li>Any payout account has to be held by an adult.</li>
            </ul>
            {consent.status === "approved" ? (
              <p className="ok">This account is approved.</p>
            ) : (
              <form className="stack" onSubmit={approve}>
                <label className="check">
                  <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} required />
                  I am this teen's parent or legal guardian, and I approve this account.
                </label>
                <button className="btn btn-primary btn-block" disabled={busy}>Approve teen pro account</button>
              </form>
            )}
          </>
        )}
        <p><Link to="/">Back to {brand.name}</Link></p>
      </div>
    </div>
  );
}
