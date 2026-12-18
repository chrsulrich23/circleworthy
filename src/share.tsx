import { useState } from "react";
import { api } from "./api";
import { messageOf } from "./ui";

export function reachLine(circles: { name: string }[], otherCircleCount = 0) {
  const parts: string[] = [];
  if (circles.length) {
    parts.push(`In ${circles.length} of your ${circles.length === 1 ? "circle" : "circles"}: ${circles.map((club) => club.name).join(", ")}`);
  }
  if (otherCircleCount > 0) {
    parts.push(`Trusted in ${otherCircleCount} more ${otherCircleCount === 1 ? "circle" : "circles"}`);
  }
  return parts.join(" · ");
}

export function ShareToCircles({
  providerId,
  targets,
  fromClubId,
  onDone,
}: {
  providerId: string;
  targets: { id: string; name: string }[];
  fromClubId?: string | null;
  onDone?: () => void;
}) {
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  if (!targets.length) return null;
  return (
    <div className="stack" data-testid="share-pro">
      <label className="field">
        <span>Tell them why</span>
        <textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Why your people will love them" />
      </label>
      {targets.map((club) => (
        <button
          key={club.id}
          className="btn btn-ghost"
          type="button"
          onClick={async () => {
            setError(null);
            try {
              await api(`/api/clubs/${club.id}/providers`, {
                body: { providerId, fromClubId: fromClubId || null, note },
              });
              setDone(club.name);
              onDone?.();
            } catch (err) {
              setError(messageOf(err));
            }
          }}
        >
          Share to {club.name}
        </button>
      ))}
      {done && <p className="success">Shared to {done}. That circle can pass them along too.</p>}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
