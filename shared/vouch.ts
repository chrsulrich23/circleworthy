export const PRICE_SENTIMENTS = ["fair", "great", "high"] as const;
export type PriceSentiment = (typeof PRICE_SENTIMENTS)[number];

export const PRICE_SENTIMENT_LABELS: Record<PriceSentiment, string> = {
  fair: "Fair",
  great: "Great",
  high: "High",
};

export function parsePriceSentiment(value: unknown): PriceSentiment | null {
  const raw = String(value ?? "").trim().toLowerCase();
  return PRICE_SENTIMENTS.includes(raw as PriceSentiment) ? (raw as PriceSentiment) : null;
}

export function priceSentimentLabel(value: string | null | undefined) {
  const parsed = parsePriceSentiment(value);
  return parsed ? PRICE_SENTIMENT_LABELS[parsed] : null;
}
