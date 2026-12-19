import { normalizePricingMode, priceHeadline, type PriceFields } from "../shared/price";

export function PriceTag({
  person,
  unit,
  hero,
}: {
  person: PriceFields & { estimateNote?: string | null };
  unit?: string | null;
  hero?: boolean;
}) {
  const mode = normalizePricingMode(person.pricingMode);
  const label = priceHeadline(person, unit);
  if (!label) return null;
  if (mode === "estimate") {
    return (
      <span className={hero ? "stack" : undefined} data-testid={hero ? "price-hero" : "price-tag"}>
        <span className="pill pill-estimate">Estimate needed</span>
        {hero && person.estimateNote ? <span className="small muted">{person.estimateNote}</span> : null}
      </span>
    );
  }
  if (hero) {
    return (
      <p className="price-hero" data-testid="price-hero">
        {label}
      </p>
    );
  }
  return <span data-testid="price-tag">{label}</span>;
}

export function PriceGapFlag({ detail = false }: { detail?: boolean }) {
  return (
    <span className="price-gap-flag" data-testid="price-gap">
      <span className="pill pill-warn">Price gap flagged</span>
      <span className="small muted">
        {detail
          ? "A circle noted a gap between this pro's listed range and what members paid. Amounts stay private."
          : "Circle flag · amounts stay private"}
      </span>
    </span>
  );
}
