import { useEffect, useState } from "react";
import { routeStatusLabel, timeGreeting } from "../shared/time";
import { api, setToken } from "./api";
import type { Booking, MorningSummary, StillVouch } from "./types";
import { ErrorNote, messageOf } from "./ui";

const ETA_CHOICES = [10, 15, 20, 30] as const;

export type EtaChoice = { etaMinutes: number } | { etaTime: string };

export function ResetDemoButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function reset() {
    if (!window.confirm("Reset demo data to the starting sample?")) return;
    setBusy(true);
    setError(null);
    try {
      const data = await api<{ ok: boolean }>("/api/demo/reset", { method: "POST" });
      if (!data.ok) throw new Error("Reset did not complete.");
      setToken(null);
      window.location.assign("/");
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <span className="demo-reset">
      <button className="btn btn-ghost" type="button" data-testid="reset-demo" disabled={busy} onClick={reset}>
        {busy ? "Resetting…" : "Reset demo data"}
      </button>
      <ErrorNote error={error} />
    </span>
  );
}

export function MorningCard({ morning }: { morning: MorningSummary }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="morning-card" data-testid="morning-card">
      <div>
        <p className="kicker">Today</p>
        <h2 data-testid="morning-greeting">{timeGreeting()}</h2>
        <p className="muted small">What came in overnight, what's waiting, and what's on today.</p>
      </div>
      <div className="morning-stats">
        <button
          type="button"
          className="morning-stat"
          data-testid="overnight-vouches"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          <strong>{morning.overnightVouches}</strong>
          <span>Overnight vouches</span>
        </button>
        <div className="morning-stat" data-testid="pending-requests">
          <strong>{morning.pendingRequests}</strong>
          <span>Pending requests</span>
        </div>
        <div className="morning-stat" data-testid="today-jobs">
          <strong>{morning.todayJobs}</strong>
          <span>Today's jobs</span>
        </div>
      </div>
      {open && (
        <ul className="morning-list" data-testid="overnight-list">
          {morning.overnight.length === 0 && <li className="muted">No new vouches overnight.</li>}
          {morning.overnight.map((vouch) => (
            <li key={vouch.id}>
              <strong>{vouch.name}</strong>
              <span className="muted">{vouch.body}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function RouteStatus({
  booking,
  canSend,
  busy,
  onEta,
}: {
  booking: Booking;
  canSend: boolean;
  busy?: boolean;
  onEta: (choice: EtaChoice) => void;
}) {
  const [open, setOpen] = useState(false);
  const [exactOpen, setExactOpen] = useState(false);
  const [etaTime, setEtaTime] = useState("");
  const status = routeStatusLabel(booking);
  const live = booking.status === "confirmed" && Boolean(status);
  useEffect(() => {
    if (live) {
      setOpen(false);
      setExactOpen(false);
    }
  }, [live, status]);
  if (!live && !(canSend && booking.status === "confirmed")) return null;
  return (
    <div className="stack route-status" data-testid="route-status">
      {live && status && (
        <p className="eta-pill" data-testid="en-route-pill">
          {status}
        </p>
      )}
      {canSend && booking.status === "confirmed" && (
        <>
          <button className="btn btn-primary" type="button" data-testid="on-my-way" disabled={busy} onClick={() => setOpen((value) => !value)}>
            On my way
          </button>
          {open && (
            <div className="eta-choices" role="group" aria-label="How long until you arrive">
              {ETA_CHOICES.map((choice) => (
                <button
                  key={choice}
                  className="btn btn-ghost"
                  type="button"
                  data-testid={`eta-${choice}`}
                  disabled={busy}
                  onClick={() => onEta({ etaMinutes: choice })}
                >
                  {choice} min
                </button>
              ))}
              <button
                className="btn btn-ghost"
                type="button"
                data-testid="eta-exact"
                disabled={busy}
                aria-expanded={exactOpen}
                onClick={() => setExactOpen((value) => !value)}
              >
                Exact time
              </button>
            </div>
          )}
          {open && exactOpen && (
            <div className="eta-exact" data-testid="eta-exact-picker">
              <label className="field">
                <span>ETA time</span>
                <input
                  type="time"
                  data-testid="eta-time"
                  value={etaTime}
                  disabled={busy}
                  onChange={(event) => setEtaTime(event.target.value)}
                />
              </label>
              <button
                className="btn btn-primary"
                type="button"
                data-testid="eta-time-send"
                disabled={busy || !etaTime}
                onClick={() => onEta({ etaTime })}
              >
                Send ETA
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function StillVouchCard({
  providerId,
  providerName,
  state,
  bookingId,
  onDone,
}: {
  providerId: string;
  providerName: string;
  state?: StillVouch | null;
  bookingId?: string;
  onDone?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!state?.eligible || state.decision === "later") return null;
  const first = providerName.split(" ")[0];

  async function choose(decision: "yes" | "later") {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/pros/${providerId}/still-vouch`, { body: { decision, bookingId: bookingId ?? null } });
      onDone?.();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  if (state.decision === "yes") {
    const count = state.recentVouches;
    return (
      <section className="still-vouch still-vouch-done" data-testid="still-vouch-done">
        <strong>You still vouch for {first}.</strong>
        <p className="muted small">
          {count} recent {count === 1 ? "vouch" : "vouches"}.
        </p>
      </section>
    );
  }

  return (
    <section className="still-vouch" data-testid="still-vouch">
      <strong>Still vouch for them?</strong>
      <p className="muted small">A yes refreshes {first}'s recent vouches. Passing stays private.</p>
      <div className="still-vouch-actions">
        <button className="btn btn-primary" type="button" data-testid="still-vouch-yes" disabled={busy} onClick={() => choose("yes")}>
          Yes, still vouch
        </button>
        <button className="btn btn-ghost" type="button" data-testid="still-vouch-later" disabled={busy} onClick={() => choose("later")}>
          Not right now
        </button>
      </div>
      <ErrorNote error={error} />
    </section>
  );
}
