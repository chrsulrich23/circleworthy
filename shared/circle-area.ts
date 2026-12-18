import { coverageFor, placeKey, zipCentroids, type Coverage, type ServiceArea } from "./area";

/** Suggested Area / City values for circle setup. Free text still works for any market. */
export const suggestedCircleAreas = [
  "Ocala, FL",
  "Marion County, FL",
  "Belleview, FL",
  "Silver Springs, FL",
  "The Villages, FL",
  "Gainesville, FL",
  "Alachua County, FL",
  "Citrus County, FL",
  "Lake County, FL",
] as const;

export const circleAreaPlaceholder = "Ocala, FL or Marion County";

export type CirclePlace = {
  city?: string | null;
  county?: string | null;
  zip?: string | null;
};

const AREA_MAX = 80;

export function normalizeCircleArea(value: unknown) {
  return String(value ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, AREA_MAX);
}

export function parseCircleArea(value: unknown, fallback?: string | null) {
  const text = normalizeCircleArea(value);
  if (text) {
    if (text.length < 2) throw new Error("Name the Area / City this circle covers.");
    return text;
  }
  const spare = normalizeCircleArea(fallback);
  return spare || null;
}

export function cityFromArea(area: string | null | undefined) {
  const text = normalizeCircleArea(area);
  if (!text) return null;
  return text.split(",")[0]?.trim().slice(0, 60) || text.slice(0, 60);
}

export function circleAreaLabel(area: string | null | undefined, city?: string | null) {
  return normalizeCircleArea(area) || normalizeCircleArea(city) || null;
}

function countyForCity(city: string) {
  const key = placeKey(city);
  return zipCentroids.find((row) => placeKey(row.city) === key)?.county ?? null;
}

/** Turn a circle Area / City string into a place coverageFor can judge. */
export function placeFromCircleArea(area: string | null | undefined): CirclePlace {
  const text = normalizeCircleArea(area);
  if (!text) return {};
  const zipMatch = text.match(/\b\d{5}\b/);
  const zip = zipMatch?.[0] ?? null;
  const countyMatch = text.match(/\b([A-Za-z][A-Za-z .'-]*?)\s+County\b/i);
  if (countyMatch) {
    return { county: countyMatch[1].trim(), zip };
  }
  const city = text.split(",")[0]?.replace(/\bFL\b/i, "").trim() || null;
  return {
    city,
    county: city ? countyForCity(city) : null,
    zip,
  };
}

export function coverageForCircleArea(serviceArea: ServiceArea | null | undefined, circleArea: string | null | undefined): Coverage {
  const place = placeFromCircleArea(circleArea);
  if (!place.city && !place.county && !place.zip) return "unknown";
  return coverageFor(serviceArea, place);
}

export function coverageRank(coverage: Coverage | null | undefined) {
  if (coverage === "in") return 0;
  if (coverage === "unknown" || !coverage) return 1;
  return 2;
}
