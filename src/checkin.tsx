import { useState, type FormEvent } from "react";
import { api } from "./api";
import { ErrorNote, StarPicker, messageOf } from "./ui";

export function CheckInButton({
  providerId,
  providerName,
  clubs,
  onDone,
}: {
  providerId: string;
  providerName: string;
  clubs: { id: string; name: string }[];
  onDone?: () => void;
}) {
  const [open, setOpen] = useState(false);
  if (!clubs.length) return null;
  return (
    <>
      <button className="btn btn-ghost btn-block" type="button" data-testid="check-in" onClick={() => setOpen(true)}>
        Used them recently
      </button>
      {open && (
        <CheckInSheet
          providerId={providerId}
          providerName={providerName}
          clubs={clubs}
          onClose={() => setOpen(false)}
          onDone={() => {
            setOpen(false);
            onDone?.();
          }}
        />
      )}
    </>
  );
}

function CheckInSheet({
  providerId,
  providerName,
  clubs,
  onClose,
  onDone,
}: {
  providerId: string;
  providerName: string;
  clubs: { id: string; name: string }[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [stars, setStars] = useState(5);
  const [hire, setHire] = useState<boolean | null>(null);
  const [comment, setComment] = useState("");
  const [clubId, setClubId] = useState(clubs[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (hire === null) {
      setError("Would you hire them again?");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api(`/api/clubs/${clubId}/providers/${providerId}/check-ins`, {
        body: { stars, hireAgain: hire, body: comment.trim() },
      });
      onDone();
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <div className="invite-back" role="presentation" onClick={onClose}>
      <form
        className="invite-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="check-in-title"
        data-testid="check-in-sheet"
        onClick={(event) => event.stopPropagation()}
        onSubmit={submit}
      >
        <div className="spread">
          <h2 id="check-in-title">Check in</h2>
          <button className="btn btn-ghost" type="button" onClick={onClose}>Close</button>
        </div>
        <p>Used {providerName.split(" ")[0]} recently? A fresh rating keeps their score honest.</p>
        <div className="field">
          <span>Stars</span>
          <StarPicker value={stars} onChange={setStars} />
        </div>
        <div className="field">
          <span>Would hire again?</span>
          <div className="hire-toggle">
            <button className={hire === true ? "btn btn-primary" : "btn btn-ghost"} type="button" data-testid="hire-yes" aria-pressed={hire === true} onClick={() => setHire(true)}>Yes</button>
            <button className={hire === false ? "btn btn-primary" : "btn btn-ghost"} type="button" data-testid="hire-no" aria-pressed={hire === false} onClick={() => setHire(false)}>No</button>
          </div>
        </div>
        {clubs.length > 1 && (
          <label className="field">
            <span>Which circle</span>
            <select value={clubId} onChange={(event) => setClubId(event.target.value)}>
              {clubs.map((club) => (
                <option key={club.id} value={club.id}>{club.name}</option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          <span>Comment, if you want</span>
          <textarea value={comment} onChange={(event) => setComment(event.target.value)} maxLength={280} placeholder="Optional. A sentence is enough." />
        </label>
        <button className="btn btn-clay btn-block" type="submit" disabled={busy || hire === null}>
          {busy ? "Saving…" : "Save check-in"}
        </button>
        <ErrorNote error={error} />
      </form>
    </div>
  );
}
