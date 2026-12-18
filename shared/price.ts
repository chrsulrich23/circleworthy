export type PricingMode = "hourly" | "per_job" | "estimate";

export type PriceFields = {
  pricingMode?: string | null;
  hourlyRateCents?: number | null;
  priceMinCents?: number | null;
  priceMaxCents?: number | null;
};

export function normalizePricingMode(value: unknown): PricingMode {
  return value === "per_job" || value === "estimate" || value === "hourly" ? value : "hourly";
}

function positive(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value) || value <= 0) return null;
  return Math.round(value);
}

/** Whole dollars stay compact (`$24`). Anything else keeps cents. Never `$0` or `NaN`. */
export function formatPriceAmount(cents: number | null | undefined): string | null {
  const amount = positive(cents);
  if (!amount) return null;
  const dollars = amount / 100;
  if (Number.isInteger(dollars)) return `$${dollars.toLocaleString("en-US")}`;
  return `$${dollars.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function priceUnit(mode: PricingMode, catalogUnit?: string | null): string {
  if (mode === "estimate") return "";
  if (mode === "per_job") return "/job";
  if (catalogUnit === "day") return "/day";
  return "/hr";
}

/** The customer-facing price. Empty when an hourly or per-job pro has no positive amount. */
export function priceHeadline(input: PriceFields, catalogUnit?: string | null): string {
  const mode = normalizePricingMode(input.pricingMode);
  if (mode === "estimate") return "Estimate needed";
  const min = positive(input.priceMinCents);
  const max = positive(input.priceMaxCents);
  const unit = priceUnit(mode, catalogUnit);
  if (min && max && min !== max) {
    const low = Math.min(min, max);
    const high = Math.max(min, max);
    const left = formatPriceAmount(low);
    const right = formatPriceAmount(high);
    if (left && right) return `${left}–${right}${unit}`;
  }
  const single = positive(input.hourlyRateCents) || min || max;
  const text = formatPriceAmount(single);
  return text ? `${text}${unit}` : "";
}

/** Amount to hold: the low end of a range, otherwise the single price. */
export function anchorCents(input: PriceFields): number | null {
  const min = positive(input.priceMinCents);
  const max = positive(input.priceMaxCents);
  if (min && max && min !== max) return Math.min(min, max);
  return positive(input.hourlyRateCents) || min || max;
}

export function chargeLabel(input: {
  pricingMode?: string | null;
  totalCents?: number | null;
  hourlyRateCents?: number | null;
}): string {
  const mode = normalizePricingMode(input.pricingMode);
  if (mode === "estimate") return "Estimate needed";
  if (mode === "per_job") {
    return priceHeadline({ pricingMode: "per_job", hourlyRateCents: input.totalCents || input.hourlyRateCents }) || "Estimate needed";
  }
  const total = input.totalCents;
  if (total == null || !Number.isFinite(total) || total <= 0) return "Estimate needed";
  return (total / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
}

/** Extra ballpark text that is not a second dollar price. */
export function ballparkNote(label?: string | null): string | null {
  if (!label || label.includes("$")) return null;
  return label;
}
