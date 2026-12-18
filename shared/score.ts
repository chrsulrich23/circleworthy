export type Trend = "steady" | "rising" | "dip";

export type RatedEvent = {
  stars: number;
  at: string;
  /** Null on a booking review, which has no hire-again answer. */
  hireAgain?: boolean | null;
};

export type ProScore = {
  recentRating: number | null;
  recentCount: number;
  overallRating: number | null;
  overallCount: number;
  wouldHireAgainPct: number | null;
  lastRatedAt: string | null;
  lastRatedStars: number | null;
  trend: Trend;
};

const DAY = 24 * 60 * 60 * 1000;
const WINDOW = 90 * DAY;

function tenths(value: number) {
  return Math.round(value * 10) / 10;
}

function average(rows: RatedEvent[]) {
  if (!rows.length) return null;
  const mean = rows.reduce((sum, row) => sum + row.stars, 0) / rows.length;
  return tenths(mean);
}

/** Reviews and check-ins together. A dip is a recent average at least 0.6 below overall, or under 3.8 once there are two recent ratings. */
export function rateScore(rows: RatedEvent[], nowMs = Date.now()): ProScore {
  const cutoff = nowMs - WINDOW;
  const recent = rows.filter((row) => {
    const at = Date.parse(row.at);
    return Number.isFinite(at) && at >= cutoff;
  });
  const overallRating = average(rows);
  const recentRating = average(recent);
  const hires = rows.filter((row) => row.hireAgain === true || row.hireAgain === false);
  const yes = hires.filter((row) => row.hireAgain === true).length;
  const latest = rows.reduce<RatedEvent | null>((best, row) => {
    if (!best) return row;
    return Date.parse(row.at) > Date.parse(best.at) ? row : best;
  }, null);
  let trend: Trend = "steady";
  if (recent.length >= 2 && overallRating != null && recentRating != null) {
    const drop = tenths(overallRating - recentRating);
    const lift = tenths(recentRating - overallRating);
    if (drop >= 0.6 || recentRating < 3.8) trend = "dip";
    else if (lift >= 0.6) trend = "rising";
  }
  return {
    recentRating,
    recentCount: recent.length,
    overallRating,
    overallCount: rows.length,
    wouldHireAgainPct: hires.length ? Math.round((yes / hires.length) * 100) : null,
    lastRatedAt: latest?.at ?? null,
    lastRatedStars: latest?.stars ?? null,
    trend,
  };
}

export function freshnessLabel(
  score: Pick<ProScore, "lastRatedAt" | "lastRatedStars">,
  nowMs = Date.now(),
) {
  if (!score.lastRatedAt || score.lastRatedStars == null) return null;
  const days = Math.floor((nowMs - Date.parse(score.lastRatedAt)) / DAY);
  const when = !Number.isFinite(days) || days <= 0 ? "today" : days === 1 ? "1 day ago" : `${days} days ago`;
  return `Last rated ${score.lastRatedStars}★ ${when}`;
}

export function scoreSummary(score: Partial<ProScore>) {
  if (!score.overallCount || score.overallRating == null) return null;
  if (score.recentCount && score.recentRating != null) {
    return `${score.recentRating.toFixed(1)} recent (90d) · ${score.overallRating.toFixed(1)} overall`;
  }
  return `${score.overallRating.toFixed(1)} overall`;
}

export type RatingTierId = "emerald" | "sky" | "amber" | "red" | "neutral";

export type RatingTier = {
  id: RatingTierId;
  label: "Rock-solid" | "Reliable" | "Mixed" | "Heads up" | "New to circle";
  color: string;
  soft: string;
  rating: number | null;
  source: "recent" | "overall" | "none";
};

const RATING_LEGEND = "Color reflects recent 90-day ratings";

export function ratingLegend() {
  return RATING_LEGEND;
}

/** The color tracks the last 90 days, and falls back to the all-time average when that window is empty. */
export function ratingTier(score: Partial<ProScore>): RatingTier {
  const recentCount = score.recentCount ?? 0;
  const overallCount = score.overallCount ?? 0;
  let rating: number | null = null;
  let source: RatingTier["source"] = "none";
  if (recentCount > 0 && score.recentRating != null) {
    rating = score.recentRating;
    source = "recent";
  } else if (overallCount > 0 && score.overallRating != null) {
    rating = score.overallRating;
    source = "overall";
  }
  const shown = rating == null ? null : tenths(rating);
  if (shown == null) {
    return { id: "neutral", label: "New to circle", color: "#64748B", soft: "#F1F5F9", rating: null, source };
  }
  if (shown >= 4.8) return { id: "emerald", label: "Rock-solid", color: "#0F9D58", soft: "#E8F8F0", rating: shown, source };
  if (shown >= 4.3) return { id: "sky", label: "Reliable", color: "#0284C7", soft: "#E8F4FD", rating: shown, source };
  if (shown >= 3.5) return { id: "amber", label: "Mixed", color: "#D97706", soft: "#FEF3C7", rating: shown, source };
  return { id: "red", label: "Heads up", color: "#DC2626", soft: "#FEE2E2", rating: shown, source };
}
