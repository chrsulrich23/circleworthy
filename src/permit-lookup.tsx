import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  OCALA_DEMO_HINT,
  PERMIT_PRIVACY_LINE,
  composeAddress,
  type PermitRecord,
} from "../shared/permits";
import { api } from "./api";
import { useAuth } from "./auth";
import { InvitePro } from "./invite-pro";
import type { ClubSummary } from "./types";
import { ErrorNote, messageOf } from "./ui";
import { VouchForm } from "./vouch-form";

type ContractorMatch = { id: string; name: string; companyName: string | null };

type LookedUpPermit = PermitRecord & {
  saved: boolean;
  contractorMatch: ContractorMatch | null;
};

type LookupPayload = {
  source: "live" | "demo";
  sourceLabel: string;
  address: string;
  permits: LookedUpPermit[];
  countyLookup: { label: string; href: string; department: string };
};

function permitDateLine(permit: LookedUpPermit) {
  if (permit.status === "Finaled" && permit.finaledOn) return `Finaled ${permit.finaledOn}`;
  if (permit.issuedOn) return `${permit.status === "Open" ? "Opened" : "Issued"} ${permit.issuedOn}`;
  return "Date not listed";
}

function preferredClub(clubs: ClubSummary[]) {
  return clubs.find((club) => club.category === "neighborhood")
    ?? clubs.find((club) => club.isAdmin)
    ?? clubs[0];
}

export function PermitLookup({ compact = false, onSaved }: { compact?: boolean; onSaved?: () => void }) {
  const { user } = useAuth();
  const [street, setStreet] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [zip, setZip] = useState("");
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<LookupPayload | null>(null);
  const [clubs, setClubs] = useState<ClubSummary[]>([]);
  const [vouchFor, setVouchFor] = useState<LookedUpPermit | null>(null);
  const [vouchClubs, setVouchClubs] = useState<{ id: string; name: string }[]>([]);
  const [inviteFor, setInviteFor] = useState<LookedUpPermit | null>(null);
  const [clubId, setClubId] = useState("");
  const [vouchNote, setVouchNote] = useState<{ permitNumber: string; text: string } | null>(null);

  useEffect(() => {
    if (!user || user.role !== "parent") return;
    setStreet(user.address ?? "");
    setCity(user.city ?? "");
    setState(user.state ?? "");
    setZip(user.zip ?? "");
  }, [user]);

  useEffect(() => {
    if (!user || user.role !== "parent") return;
    api<{ clubs: ClubSummary[] }>("/api/clubs")
      .then((data) => {
        const inviteable = data.clubs.filter((club) => (club.kind !== "business" && club.kind !== "agents") || club.isAdmin);
        setClubs(inviteable);
        setClubId((current) => current || preferredClub(inviteable)?.id || "");
      })
      .catch(() => setClubs([]));
  }, [user]);

  const homeHint = useMemo(() => {
    if (!user) return "";
    return composeAddress({
      address: user.address ?? "",
      city: user.city ?? "",
      state: user.state ?? "",
      zip: user.zip ?? "",
    });
  }, [user]);

  if (!user || user.role !== "parent") return null;

  async function lookup(event?: FormEvent) {
    event?.preventDefault();
    setBusy(true);
    setError(null);
    setVouchFor(null);
    setVouchNote(null);
    try {
      const data = await api<LookupPayload>("/api/home-history/permit-lookup", {
        body: { address: street, city, state, zip },
      });
      setResult(data);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  function markSaved(numbers: string[]) {
    setResult((current) => {
      if (!current) return current;
      const saved = new Set(numbers);
      return {
        ...current,
        permits: current.permits.map((permit) => (saved.has(permit.permitNumber) ? { ...permit, saved: true } : permit)),
      };
    });
  }

  async function saveOne(permit: LookedUpPermit) {
    setSaving(permit.permitNumber);
    setError(null);
    try {
      await api("/api/home-history/permits", { body: permit });
      markSaved([permit.permitNumber]);
      onSaved?.();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setSaving(null);
    }
  }

  async function saveAll() {
    if (!result) return;
    setSaving("all");
    setError(null);
    try {
      await api("/api/home-history/permits", { body: { permits: result.permits } });
      markSaved(result.permits.map((permit) => permit.permitNumber));
      onSaved?.();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setSaving(null);
    }
  }

  async function startVouch(permit: LookedUpPermit) {
    setInviteFor(null);
    setVouchNote(null);
    setError(null);
    if (!permit.contractorMatch) {
      setInviteFor(permit);
      return;
    }
    try {
      const profile = await api<{ sharedClubs: { id: string; name: string }[] }>(`/api/sitters/${permit.contractorMatch.id}`);
      const shared = profile.sharedClubs ?? [];
      setVouchClubs(shared);
      if (shared[0]) setClubId(shared[0].id);
      setVouchFor(permit);
    } catch (err) {
      setError(messageOf(err));
    }
  }

  const selectedClub = clubs.find((club) => club.id === clubId) ?? preferredClub(clubs);

  return (
    <section className="card stack permit-lookup" data-testid="permit-lookup">
      <div className="spread permit-lookup-head">
        <div>
          <h2>Look up permits for your home</h2>
          <p className="muted small" data-testid="permit-privacy">{PERMIT_PRIVACY_LINE}</p>
        </div>
        {compact && <Link className="btn btn-ghost" to="/history">Home History Log</Link>}
      </div>
      <form className="stack" onSubmit={lookup}>
        <label className="field">
          <span>Street address</span>
          <input
            data-testid="permit-address"
            value={street}
            onChange={(event) => setStreet(event.target.value)}
            placeholder="731 SE 46th Court"
            autoComplete="street-address"
            required
          />
        </label>
        <div className="row permit-locality">
          <label className="field">
            <span>City</span>
            <input data-testid="permit-city" value={city} onChange={(event) => setCity(event.target.value)} placeholder="Ocala" autoComplete="address-level2" />
          </label>
          <label className="field">
            <span>State</span>
            <input data-testid="permit-state" value={state} onChange={(event) => setState(event.target.value)} placeholder="FL" autoComplete="address-level1" />
          </label>
          <label className="field">
            <span>ZIP</span>
            <input data-testid="permit-zip" value={zip} onChange={(event) => setZip(event.target.value)} placeholder="34471" inputMode="numeric" autoComplete="postal-code" />
          </label>
        </div>
        {homeHint && (
          <button
            type="button"
            className="btn btn-ghost"
            data-testid="permit-use-home"
            onClick={() => {
              setStreet(user.address ?? "");
              setCity(user.city ?? "");
              setState(user.state ?? "");
              setZip(user.zip ?? "");
            }}
          >
            Use my home address
          </button>
        )}
        <p className="small muted" data-testid="permit-demo-hint">{OCALA_DEMO_HINT}</p>
        <button className="btn btn-primary" data-testid="permit-lookup-submit" disabled={busy}>
          {busy ? "Looking up permits…" : "Look up permits"}
        </button>
      </form>
      <ErrorNote error={error} />
      {result && (
        <div className="stack" data-testid="permit-results">
          <div className="spread permit-results-head">
            <p className="small muted">{result.address}</p>
            <span className={`pill ${result.source === "live" ? "pill-trust" : "pill-neutral"}`} data-testid="permit-source">
              {result.sourceLabel}
            </span>
          </div>
          {result.permits.length > 0 && (
            <button
              type="button"
              className="btn btn-ghost"
              data-testid="permit-save-all"
              disabled={saving === "all" || result.permits.every((permit) => permit.saved)}
              onClick={saveAll}
            >
              {result.permits.every((permit) => permit.saved) ? "Saved" : saving === "all" ? "Saving…" : "Save all to Home History"}
            </button>
          )}
          {result.permits.length === 0 && (
            <p className="muted">No permits came back for that address. You can still check the county building department.</p>
          )}
          {result.permits.map((permit) => (
            <article key={permit.permitNumber} className="permit-card stack" data-testid="permit-card">
              <div className="spread">
                <span className="pill pill-neutral" data-testid="permit-type">{permit.permitType}</span>
                <span className="small muted">{permit.status}</span>
              </div>
              <strong>{permit.permitNumber}</strong>
              <p className="small muted">{permitDateLine(permit)}</p>
              {permit.contractorName && <p data-testid="permit-contractor">{permit.contractorName}</p>}
              <p>{permit.description}</p>
              <div className="permit-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  data-testid="permit-save"
                  disabled={permit.saved || saving === permit.permitNumber}
                  onClick={() => saveOne(permit)}
                >
                  {permit.saved ? "Saved" : saving === permit.permitNumber ? "Saving…" : "Save to Home History"}
                </button>
                {permit.contractorName && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    data-testid="permit-vouch"
                    onClick={() => startVouch(permit)}
                  >
                    Vouch for {permit.contractorMatch?.name || permit.contractorName}
                  </button>
                )}
              </div>
              {vouchNote?.permitNumber === permit.permitNumber && (
                <p className="success" data-testid="permit-vouch-done">{vouchNote.text}</p>
              )}
              {vouchFor?.permitNumber === permit.permitNumber && permit.contractorMatch && (
                <div className="stack permit-vouch" data-testid="permit-vouch-panel">
                  {vouchClubs.length > 1 && (
                    <label className="field">
                      <span>Circle</span>
                      <select value={clubId} onChange={(event) => setClubId(event.target.value)}>
                        {vouchClubs.map((club) => (
                          <option key={club.id} value={club.id}>{club.name}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  {vouchClubs[0] ? (
                    <VouchForm
                      clubId={vouchClubs.some((club) => club.id === clubId) ? clubId : vouchClubs[0].id}
                      providerId={permit.contractorMatch.id}
                      providerName={permit.contractorMatch.name}
                      onDone={() => {
                        setVouchNote({
                          permitNumber: permit.permitNumber,
                          text: `Vouched for ${permit.contractorMatch?.name}.`,
                        });
                        setVouchFor(null);
                      }}
                    />
                  ) : (
                    <p className="muted">
                      {permit.contractorMatch.name} is on CircleWorthy. Share them into one of your circles, then you can vouch.
                    </p>
                  )}
                  <Link to={`/sitters/${permit.contractorMatch.id}`}>Open {permit.contractorMatch.name}'s profile</Link>
                </div>
              )}
            </article>
          ))}
          <p className="small">
            <a href={result.countyLookup.href} target="_blank" rel="noreferrer" data-testid="permit-county-link">
              {result.countyLookup.label}
            </a>
            <span className="muted"> · {result.countyLookup.department}</span>
          </p>
          <p><Link to="/history" data-testid="permit-history-link">See saved permits in Home History Log</Link></p>
        </div>
      )}
      {inviteFor && selectedClub && (
        <InvitePro
          clubId={selectedClub.id}
          clubName={selectedClub.name}
          importable={[]}
          initialName={inviteFor.contractorName ?? ""}
          initialService={inviteFor.tradeSlug}
          initialNote={`${inviteFor.contractorName} pulled the ${inviteFor.permitType.toLowerCase()} permit ${inviteFor.permitNumber} at our house.`}
          onClose={() => setInviteFor(null)}
          onAdded={() => setInviteFor(null)}
        />
      )}
    </section>
  );
}
