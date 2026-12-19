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

export function AccessDenied({
  title,
  body,
  to,
  action,
  testId = "access-denied",
}: {
  title: string;
  body: string;
  to: string;
  action: string;
  testId?: string;
}) {
  return (
    <div className="card stack access-denied" data-testid={testId} style={{ padding: 16 }}>
      <h1>{title}</h1>
      <p>{body}</p>
      <a className="btn btn-primary" href={to}>{action}</a>
    </div>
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


export type NavIconName = "home" | "search" | "jobs" | "inbox" | "profile" | "hours" | "admin";

export function NavIcon({ name }: { name: NavIconName }) {
  const props = {
    className: "nav-icon",
    width: 20,
    height: 20,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.9,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  switch (name) {
    case "home":
      return (
        <svg {...props}>
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5.5 9.5V20a1 1 0 0 0 1 1h4v-6h3v6h4a1 1 0 0 0 1-1V9.5" />
        </svg>
      );
    case "search":
      return (
        <svg {...props}>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
      );
    case "jobs":
      return (
        <svg {...props}>
          <rect x="3" y="5" width="18" height="16" rx="2.5" />
          <path d="M8 3v4M16 3v4M3 10h18" />
        </svg>
      );
    case "inbox":
      return (
        <svg {...props}>
          <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 12.5 3 8.5 8.5 0 0 1 21 11.5Z" />
        </svg>
      );
    case "hours":
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3.5 2" />
        </svg>
      );
    case "admin":
      return (
        <svg {...props}>
          <rect x="3" y="3" width="7.5" height="7.5" rx="1.5" />
          <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5" />
          <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5" />
          <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5" />
        </svg>
      );
    case "profile":
      return (
        <svg {...props}>
          <circle cx="12" cy="8" r="4" />
          <path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" />
        </svg>
      );
  }
}

export function AreaBadge({ area, testId = "area-badge" }: { area?: string | null; testId?: string }) {
  const label = area?.trim();
  if (!label) return null;
  return (
    <span className="pill pill-neutral area-badge" data-testid={testId}>
      {label}
    </span>
  );
}

export function PrivacyPromise({ variant = "banner" }: { variant?: "banner" | "compact" }) {
  return (
    <aside
      className={variant === "banner" ? "privacy-promise privacy-promise-banner" : "privacy-promise privacy-promise-compact"}
      data-testid="privacy-promise"
      aria-label="Privacy promise"
    >
      <span className="privacy-shield" aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 2.5 4.5 5.5v6c0 5.1 3.2 9.2 7.5 10.5 4.3-1.3 7.5-5.4 7.5-10.5v-6L12 2.5Z" />
          <path d="m8.8 12.2 2.2 2.2 4.4-4.6" />
        </svg>
      </span>
      <span className="privacy-copy">
        <strong>Your privacy comes first.</strong>{" "}
        <span>CircleWorthy never sells or shares your personal information with third parties.</span>
      </span>
    </aside>
  );
}
