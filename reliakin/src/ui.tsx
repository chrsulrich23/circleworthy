import { useEffect } from "react";
import { brand } from "../shared/brand";
import { statusLabel, verificationCopy } from "./format";

export function useTitle(page?: string) {
  useEffect(() => {
    document.title = page ? `${page} · ${brand.name}` : brand.display;
  }, [page]);
}

export function Mark({ size = 36 }: { size?: number }) {
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="18" fill="#16324F" />
      <g transform="translate(0 -1)">
        <circle cx="24.5" cy="26.5" r="14" fill="none" stroke="#FFFFFF" strokeWidth="3" />
        <circle cx="39.5" cy="26.5" r="14" fill="none" stroke="#F2B84B" strokeWidth="3" />
        <circle cx="32" cy="39.5" r="14" fill="none" stroke="#6FB3D2" strokeWidth="3" />
        <g transform="translate(32 31.1) scale(0.5) translate(-32 -29.75)">
          <path d="M32 24.5 L38 29.5 L36.6 29.5 L36.6 35 L27.4 35 L27.4 29.5 L26 29.5 Z" fill="#F2B84B" />
          <rect x="30.6" y="31" width="2.8" height="4" fill="#16324F" />
        </g>
      </g>
    </svg>
  );
}

export function Avatar({ name, src, size = 44 }: { name: string; src?: string | null; size?: number }) {
  if (src) return <img className="avatar" src={src} alt="" width={size} height={size} />;
  const initials = name
    .split(" ")
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();
  const tone = [...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 6;
  return (
    <span className={`avatar tone-${tone}`} style={{ width: size, height: size }} aria-hidden="true">
      {initials}
    </span>
  );
}

export function Stars({ value, count }: { value: number | null; count?: number }) {
  const full = Math.round(value ?? 0);
  const label = value ? `${value.toFixed(1)} out of 5 from ${count ?? 0} reviews` : "No reviews yet";
  return (
    <span className="stars" aria-label={label}>
      <span aria-hidden="true">{"★★★★★".slice(0, full)}</span>
      <span className="stars-dim" aria-hidden="true">
        {"★★★★★".slice(full)}
      </span>
      <span className="muted">{value ? ` ${value.toFixed(1)}` : " New"}{count ? ` · ${count}` : ""}</span>
    </span>
  );
}

export function StarPicker({ value, onChange }: { value: number; onChange: (stars: number) => void }) {
  return (
    <div className="star-picker" role="radiogroup" aria-label="Stars">
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          role="radio"
          aria-checked={value === star}
          className={star <= value ? "on" : ""}
          onClick={() => onChange(star)}
        >
          ★
        </button>
      ))}
    </div>
  );
}

export function StatusPill({ status }: { status: string }) {
  const tone =
    status === "reviewed" || status === "paid" || status === "confirmed"
      ? "good"
      : status === "declined" || status === "cancelled"
        ? "warn"
        : "neutral";
  return <span className={`pill pill-${tone}`}>{statusLabel(status)}</span>;
}

export function VerifyPill({ status }: { status: string }) {
  const tone = status === "verified" ? "good" : status === "pending" ? "warn" : "neutral";
  return <span className={`pill pill-${tone}`}>{verificationCopy(status)}</span>;
}

export function ErrorNote({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p className="error" role="alert">
      {error}
    </p>
  );
}

export function Splash() {
  return (
    <div className="splash">
      <Mark size={64} />
      <h1>{brand.name}</h1>
      <p>{brand.tagline}</p>
    </div>
  );
}

export function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong.";
}
