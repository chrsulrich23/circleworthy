import { useEffect } from "react";
import { brand } from "../shared/brand";
import { freshnessLabel, ratingLegend, ratingTier, scoreSummary, type ProScore } from "../shared/score";
import { safeWebsite } from "../shared/website";
import { statusLabel, verificationCopy } from "./format";

export function useTitle(page?: string) {
  useEffect(() => {
    document.title = page ? `${page} · ${brand.name}` : brand.display;
  }, [page]);
}

export function Mark({ size = 36 }: { size?: number }) {
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 512 512" aria-hidden="true">
      <rect x="0" y="0" width="512" height="512" rx="114" fill="#15343D" />
      <path d="M 397.9 164.9 A 172 172 0 1 0 391.2 357.1" fill="none" stroke="#34D399" strokeWidth="10" strokeLinecap="round" opacity="0.70" />
      <path d="M 354.6 163.7 A 138 138 0 1 0 347.9 355.3" fill="none" stroke="#FFFFFF" strokeWidth="26" strokeLinecap="round" />
      <path d="M 184 218 L 222 318 L 250 256" fill="none" stroke="#FFFFFF" strokeWidth="28" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M 288 272 L 318 318 L 398 176" fill="none" stroke="#34D399" strokeWidth="30" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Avatar({ name, src, size = 44, ring }: { name: string; src?: string | null; size?: number; ring?: string | null }) {
  const face = src ? (
    <img className="avatar" src={src} alt="" width={size} height={size} />
  ) : (
    <span
      className={`avatar tone-${[...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 6}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {name
        .split(" ")
        .slice(0, 2)
        .map((part) => part[0] ?? "")
        .join("")
        .toUpperCase()}
    </span>
  );
  if (!ring) return face;
  return (
    <span className="avatar-ring" style={{ borderColor: ring }} data-testid="avatar-ring">
      {face}
    </span>
  );
}

export function ScoreLine({ score }: { score: Partial<ProScore> }) {
  const tier = ratingTier(score);
  const line = scoreSummary(score);
  const stamp = freshnessLabel({
    lastRatedAt: score.lastRatedAt ?? null,
    lastRatedStars: score.lastRatedStars ?? null,
  });
  const filled = tier.rating == null ? 0 : Math.round(tier.rating);
  const legend = ratingLegend();
  return (
    <span className="score-line" data-testid="pro-score">
      <span
        className="rating-pill"
        style={{ background: tier.soft, color: tier.color }}
        title={legend}
        aria-label={tier.rating == null ? `${tier.label}. ${legend}` : `${tier.rating.toFixed(1)} out of 5. ${tier.label}. ${legend}`}
        data-testid="rating-pill"
        data-tier={tier.id}
      >
        <span className="rating-stars" aria-hidden="true">
          <span>{"★★★★★".slice(0, filled)}</span>
          <span className="rating-stars-dim">{"★★★★★".slice(filled)}</span>
        </span>
        {tier.rating != null && <span className="rating-num">{tier.rating.toFixed(1)}</span>}
        <span className="rating-dot" style={{ background: tier.color }} aria-hidden="true" />
        <span>{tier.label}</span>
      </span>
      <span className="rating-legend" data-testid="rating-legend">{legend}</span>
      {line && <strong>{line}</strong>}
      {stamp && <span className="small muted">{stamp}</span>}
      {score.wouldHireAgainPct != null && <span className="small">{score.wouldHireAgainPct}% would hire again</span>}
      {score.trend === "dip" && <span className="pill pill-warn" data-testid="recent-dip">Recent dip</span>}
      {score.trend === "rising" && <span className="pill pill-good">Rising</span>}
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
  if (status === "verified") return <span className="pill pill-trust">{verificationCopy(status)}</span>;
  const tone = status === "pending" ? "warn" : "neutral";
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

export function BrandLockup({
  size = 28,
  tagline = false,
  className = "",
}: {
  size?: number;
  tagline?: boolean;
  className?: string;
}) {
  return (
    <span className={`brand-lockup${className ? ` ${className}` : ""}`} data-testid="brand-lockup">
      <Mark size={size} />
      <span className="brand-lockup-copy">
        <strong>{brand.name}</strong>
        {tagline && <span className="tag">{brand.tagline}</span>}
      </span>
    </span>
  );
}

export function TopProBadge() {
  return (
    <span className="top-pro" data-testid="top-pro-badge">
      <span className="top-pro-mark" aria-hidden="true" />
      CircleWorthy Top Pro
    </span>
  );
}

export function WebsiteLink({ website }: { website?: string | null }) {
  const href = safeWebsite(website);
  if (!href) return null;
  const label = href.replace(/^https?:\/\//, "").replace(/\/$/, "");
  return (
    <a className="pro-website" href={href} target="_blank" rel="noopener noreferrer" data-testid="pro-website">
      {label}
    </a>
  );
}

export function Splash() {
  return (
    <div className="splash">
      <BrandLockup size={56} tagline className="hero" />
    </div>
  );
}

export function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong.";
}
