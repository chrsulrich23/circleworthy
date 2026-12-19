import { useState, type FormEvent } from "react";
import { COVERAGE_TYPES, LICENSE_TYPES } from "../shared/credentials";
import { api, getToken } from "./api";
import { useAuth } from "./auth";
import { ErrorNote, messageOf } from "./ui";

function fileToDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("That file could not be read."));
    reader.readAsDataURL(file);
  });
}

async function openPrivateDoc(path: string) {
  const token = getToken();
  const res = await fetch(path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new Error("That file stays private.");
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener,noreferrer");
}

export function CredentialEditor({ onboarding = false }: { onboarding?: boolean }) {
  const { user, refresh } = useAuth();
  const [licenseNumber, setLicenseNumber] = useState(user?.licenseNumber ?? "");
  const [licenseType, setLicenseType] = useState(user?.licenseType ?? "CFC");
  const [carrier, setCarrier] = useState(user?.insuranceCarrier ?? "");
  const [coverageType, setCoverageType] = useState(user?.coiCoverageType ?? "General Liability");
  const [expiresOn, setExpiresOn] = useState(user?.coiExpiresOn ?? "");
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!user || user.role !== "sitter" || user.careOnly) return null;

  async function verify(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const data = await api<{ lookup: { verified: boolean; status: string; source: string } }>("/api/me/license/verify", {
        body: { licenseNumber, licenseType },
      });
      await refresh();
      setNote(data.lookup.verified ? "License Verified with Florida DBPR." : `DBPR status: ${data.lookup.status}.`);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function uploadLicense(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      await api("/api/me/license/document", { body: { dataUrl: await fileToDataUrl(file) } });
      await refresh();
      setNote("License certificate saved privately.");
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function saveInsurance(event: FormEvent) {
    event.preventDefault();
    const input = (event.currentTarget as HTMLFormElement).elements.namedItem("coi-file") as HTMLInputElement | null;
    const file = input?.files?.[0];
    setBusy(true);
    setError(null);
    try {
      await api("/api/me/coi", {
        body: {
          carrier,
          coverageType,
          expiresOn,
          ...(file ? { dataUrl: await fileToDataUrl(file) } : {}),
        },
      });
      await refresh();
      setNote("COI uploaded — pending review.");
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="stack" data-testid="credential-editor">
      <h2>{onboarding ? "License and insurance" : "Florida license and insurance"}</h2>
      <p className="muted">Trade and home-service pros can verify a Florida DBPR license and keep a certificate of insurance on file. Members never see the raw documents.</p>
      {user.licenseVerified && <span className="pill pill-trust" data-testid="license-verified-badge">License Verified</span>}
      {user.coiStatus === "pending" && <span className="pill" data-testid="coi-pending-badge">COI uploaded — pending review</span>}
      {user.insuredThrough && <span className="pill pill-trust" data-testid="insured-through-badge">{user.insuredThrough}</span>}
      {user.coiExpired && <p className="notice" data-testid="coi-expired">Your certificate of insurance has expired. Upload a renewed COI.</p>}
      {user.coiExpiring && !user.coiExpired && <p className="notice" data-testid="coi-expiring">Your certificate of insurance expires within 30 days.</p>}
      <form className="card stack" style={{ padding: 14 }} onSubmit={verify}>
        <strong>Florida DBPR license</strong>
        <label className="field"><span>License number</span><input data-testid="license-number" value={licenseNumber} onChange={(event) => setLicenseNumber(event.target.value)} placeholder="CFC1429384" /></label>
        <label className="field">
          <span>License type</span>
          <select data-testid="license-type" value={licenseType} onChange={(event) => setLicenseType(event.target.value)}>
            {LICENSE_TYPES.map((item) => (
              <option key={item.code} value={item.code}>{item.code} · {item.label}</option>
            ))}
          </select>
        </label>
        <button className="btn btn-primary" disabled={busy} data-testid="verify-license">Verify license</button>
        <label className="field">
          <span>License certificate, optional</span>
          <input data-testid="license-file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(event) => uploadLicense(event.target.files?.[0])} />
        </label>
        {user.hasLicenseDocument && (
          <button type="button" className="btn btn-ghost" onClick={() => openPrivateDoc("/api/me/license/document").catch((err) => setError(messageOf(err)))}>
            View my license certificate
          </button>
        )}
      </form>
      <form className="card stack" style={{ padding: 14 }} onSubmit={saveInsurance}>
        <strong>Certificate of insurance</strong>
        <label className="field"><span>Policy carrier</span><input data-testid="coi-carrier" value={carrier} onChange={(event) => setCarrier(event.target.value)} placeholder="State Farm" /></label>
        <label className="field">
          <span>Coverage type</span>
          <select data-testid="coi-coverage" value={coverageType} onChange={(event) => setCoverageType(event.target.value)}>
            {COVERAGE_TYPES.map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
        <label className="field"><span>Expiration date</span><input data-testid="coi-expires" type="date" value={expiresOn} onChange={(event) => setExpiresOn(event.target.value)} /></label>
        <label className="field">
          <span>COI PDF or photo</span>
          <input data-testid="coi-file" name="coi-file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" />
        </label>
        {user.hasCoiDocument && (
          <button type="button" className="btn btn-ghost" onClick={() => openPrivateDoc("/api/me/coi/document").catch((err) => setError(messageOf(err)))}>
            View my COI
          </button>
        )}
        <button className="btn btn-primary" disabled={busy} data-testid="save-coi">Save insurance</button>
      </form>
      <div className="card discover-row" data-testid="inspectbid-toggle">
        <label htmlFor="inspectbid-opt-in">
          <strong>Receive InspectBid repair requests</strong>
          <span className="muted small" style={{ display: "block" }}>Off unless you opt in. Repair quote requests from InspectBid show on your dashboard.</span>
        </label>
        <span className="switch">
          <input
            id="inspectbid-opt-in"
            data-testid="inspectbid-opt-in"
            type="checkbox"
            aria-label="Receive InspectBid repair requests"
            checked={Boolean(user.inspectbidOptIn)}
            onChange={async (event) => {
              setError(null);
              try {
                await api("/api/me/inspectbid", { method: "PATCH", body: { optIn: event.target.checked } });
                await refresh();
              } catch (err) {
                setError(messageOf(err));
              }
            }}
          />
          <span />
        </span>
      </div>
      {note && <p className="success">{note}</p>}
      <ErrorNote error={error} />
    </section>
  );
}
