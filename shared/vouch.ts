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

export const VOUCH_TAGS = ["always_on_time", "clear_communication", "clean_work", "shows_up"] as const;
export type VouchTag = (typeof VOUCH_TAGS)[number];

export const VOUCH_TAG_LABELS: Record<VouchTag, string> = {
  always_on_time: "Always on time",
  clear_communication: "Clear communication",
  clean_work: "Clean work",
  shows_up: "Shows up when they say",
};

export type VouchTagRollup = { tag: VouchTag; label: string; count: number };

function asTagList(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    const raw = value.trim();
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed) ? parsed : [raw];
    } catch {
      return raw.split(/[,\s]+/).filter(Boolean);
    }
  }
  return [];
}

export function parseVouchTags(value: unknown): VouchTag[] {
  const seen = new Set<VouchTag>();
  const tags: VouchTag[] = [];
  for (const item of asTagList(value)) {
    const tag = String(item ?? "").trim().toLowerCase();
    if (!VOUCH_TAGS.includes(tag as VouchTag) || seen.has(tag as VouchTag)) continue;
    seen.add(tag as VouchTag);
    tags.push(tag as VouchTag);
  }
  return tags;
}

export function vouchTagLabel(tag: string) {
  return VOUCH_TAGS.includes(tag as VouchTag) ? VOUCH_TAG_LABELS[tag as VouchTag] : tag;
}

export function rollupVouchTags(tagLists: readonly (readonly VouchTag[])[]): VouchTagRollup[] {
  const counts = new Map<VouchTag, number>();
  for (const tags of tagLists) {
    for (const tag of tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return VOUCH_TAGS.filter((tag) => (counts.get(tag) ?? 0) > 0)
    .map((tag) => ({ tag, label: VOUCH_TAG_LABELS[tag], count: counts.get(tag) ?? 0 }))
    .sort((a, b) => b.count - a.count || VOUCH_TAGS.indexOf(a.tag) - VOUCH_TAGS.indexOf(b.tag));
}
