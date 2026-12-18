/** Central Florida ZIP centroids for service-area matching. Approximate, bundled, no network. */

export type PlaceKind = "city" | "county";

export type ServicePlace = { kind: PlaceKind; name: string };

export type ServiceArea = {
  places: ServicePlace[];
  zips: string[];
  radiusMiles: number | null;
  baseZip: string | null;
  note: string | null;
};

export type Coverage = "in" | "out" | "unknown";

export type ZipCentroid = { zip: string; city: string; county: string; lat: number; lng: number };

export const suggestedCounties = ["Marion", "Alachua", "Lake", "Sumter", "Citrus", "Levy"];

export const suggestedCities = [
  "Ocala",
  "Belleview",
  "The Villages",
  "Dunnellon",
  "Gainesville",
  "Summerfield",
  "Silver Springs",
  "Reddick",
  "Leesburg",
];

export const zipCentroids: ZipCentroid[] = [
  { zip: "34470", city: "Ocala", county: "Marion", lat: 29.1872, lng: -82.1401 },
  { zip: "34471", city: "Ocala", county: "Marion", lat: 29.155, lng: -82.109 },
  { zip: "34472", city: "Ocala", county: "Marion", lat: 29.21, lng: -82.19 },
  { zip: "34473", city: "Ocala", county: "Marion", lat: 29.14, lng: -82.08 },
  { zip: "34474", city: "Ocala", county: "Marion", lat: 29.2, lng: -82.05 },
  { zip: "34475", city: "Ocala", county: "Marion", lat: 29.187, lng: -82.19 },
  { zip: "34476", city: "Ocala", county: "Marion", lat: 29.23, lng: -82.22 },
  { zip: "34479", city: "Ocala", county: "Marion", lat: 29.16, lng: -82.22 },
  { zip: "34480", city: "Ocala", county: "Marion", lat: 29.12, lng: -82.1 },
  { zip: "34481", city: "Ocala", county: "Marion", lat: 29.22, lng: -82.08 },
  { zip: "34482", city: "Ocala", county: "Marion", lat: 29.1, lng: -82.16 },
  { zip: "34420", city: "Belleview", county: "Marion", lat: 29.0553, lng: -82.0623 },
  { zip: "34421", city: "Belleview", county: "Marion", lat: 29.03, lng: -82.04 },
  { zip: "34431", city: "Dunnellon", county: "Marion", lat: 29.0491, lng: -82.4609 },
  { zip: "34432", city: "Dunnellon", county: "Marion", lat: 29.07, lng: -82.43 },
  { zip: "34433", city: "Dunnellon", county: "Marion", lat: 29.02, lng: -82.5 },
  { zip: "34488", city: "Silver Springs", county: "Marion", lat: 29.2163, lng: -82.0578 },
  { zip: "34491", city: "Summerfield", county: "Marion", lat: 29.0086, lng: -82.0262 },
  { zip: "34492", city: "Summerfield", county: "Marion", lat: 28.99, lng: -81.99 },
  { zip: "32686", city: "Reddick", county: "Marion", lat: 29.3666, lng: -82.1979 },
  { zip: "32113", city: "Citra", county: "Marion", lat: 29.4119, lng: -82.1098 },
  { zip: "32617", city: "Anthony", county: "Marion", lat: 29.3097, lng: -82.1098 },
  { zip: "32664", city: "McIntosh", county: "Marion", lat: 29.4497, lng: -82.2204 },
  { zip: "32134", city: "Fort McCoy", county: "Marion", lat: 29.365, lng: -81.9667 },
  { zip: "32179", city: "Ocklawaha", county: "Marion", lat: 29.0425, lng: -81.9295 },
  { zip: "32195", city: "Weirsdale", county: "Marion", lat: 29.0166, lng: -81.9281 },
  { zip: "32601", city: "Gainesville", county: "Alachua", lat: 29.6516, lng: -82.3248 },
  { zip: "32603", city: "Gainesville", county: "Alachua", lat: 29.64, lng: -82.35 },
  { zip: "32605", city: "Gainesville", county: "Alachua", lat: 29.68, lng: -82.39 },
  { zip: "32606", city: "Gainesville", county: "Alachua", lat: 29.69, lng: -82.43 },
  { zip: "32607", city: "Gainesville", county: "Alachua", lat: 29.62, lng: -82.39 },
  { zip: "32608", city: "Gainesville", county: "Alachua", lat: 29.62, lng: -82.42 },
  { zip: "32609", city: "Gainesville", county: "Alachua", lat: 29.69, lng: -82.32 },
  { zip: "32615", city: "Alachua", county: "Alachua", lat: 29.755, lng: -82.428 },
  { zip: "32618", city: "Archer", county: "Alachua", lat: 29.53, lng: -82.52 },
  { zip: "32640", city: "Hawthorne", county: "Alachua", lat: 29.5919, lng: -82.0868 },
  { zip: "32641", city: "Gainesville", county: "Alachua", lat: 29.7, lng: -82.28 },
  { zip: "32643", city: "High Springs", county: "Alachua", lat: 29.8283, lng: -82.5968 },
  { zip: "32667", city: "Micanopy", county: "Alachua", lat: 29.5047, lng: -82.2793 },
  { zip: "32669", city: "Newberry", county: "Alachua", lat: 29.6461, lng: -82.6065 },
  { zip: "34748", city: "Leesburg", county: "Lake", lat: 28.8108, lng: -81.8779 },
  { zip: "34788", city: "Leesburg", county: "Lake", lat: 28.83, lng: -81.85 },
  { zip: "34711", city: "Clermont", county: "Lake", lat: 28.5494, lng: -81.7729 },
  { zip: "32726", city: "Eustis", county: "Lake", lat: 28.8528, lng: -81.6854 },
  { zip: "32757", city: "Mount Dora", county: "Lake", lat: 28.8025, lng: -81.6445 },
  { zip: "32778", city: "Tavares", county: "Lake", lat: 28.8042, lng: -81.7256 },
  { zip: "32158", city: "Lady Lake", county: "Lake", lat: 28.9175, lng: -81.9229 },
  { zip: "32162", city: "The Villages", county: "Sumter", lat: 28.934, lng: -81.96 },
  { zip: "32163", city: "The Villages", county: "Sumter", lat: 28.91, lng: -81.98 },
  { zip: "32159", city: "The Villages", county: "Sumter", lat: 28.96, lng: -81.93 },
  { zip: "33513", city: "Bushnell", county: "Sumter", lat: 28.665, lng: -82.1126 },
  { zip: "34785", city: "Wildwood", county: "Sumter", lat: 28.8653, lng: -82.0387 },
  { zip: "34484", city: "Oxford", county: "Sumter", lat: 28.9286, lng: -82.0373 },
  { zip: "34450", city: "Inverness", county: "Citrus", lat: 28.8358, lng: -82.3304 },
  { zip: "34452", city: "Inverness", county: "Citrus", lat: 28.86, lng: -82.37 },
  { zip: "34428", city: "Crystal River", county: "Citrus", lat: 28.9025, lng: -82.5926 },
  { zip: "34429", city: "Crystal River", county: "Citrus", lat: 28.88, lng: -82.62 },
  { zip: "34465", city: "Beverly Hills", county: "Citrus", lat: 28.917, lng: -82.454 },
  { zip: "34446", city: "Homosassa", county: "Citrus", lat: 28.7817, lng: -82.6151 },
  { zip: "34461", city: "Lecanto", county: "Citrus", lat: 28.8514, lng: -82.488 },
  { zip: "32626", city: "Chiefland", county: "Levy", lat: 29.4749, lng: -82.8598 },
  { zip: "32696", city: "Williston", county: "Levy", lat: 29.3872, lng: -82.4468 },
  { zip: "32621", city: "Bronson", county: "Levy", lat: 29.4477, lng: -82.6373 },
  { zip: "32625", city: "Cedar Key", county: "Levy", lat: 29.1386, lng: -83.0351 },
  { zip: "34449", city: "Inglis", county: "Levy", lat: 29.0325, lng: -82.6684 },
];

const byZip = new Map(zipCentroids.map((row) => [row.zip, row]));

export function zipByCode(zip: string | null | undefined) {
  const code = normalizeZip(zip);
  return code ? byZip.get(code) : undefined;
}

export function normalizeZip(value: string | null | undefined) {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits.length >= 5 ? digits.slice(0, 5) : "";
}

export function placeKey(name: string) {
  return name.trim().toLowerCase().replace(/\s+/g, " ").replace(/ county$/, "").replace(/ city$/, "");
}

export function milesBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const radius = 3958.7613;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * radius * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function areaIsSet(area: ServiceArea | null | undefined) {
  if (!area) return false;
  return area.places.length > 0 || area.zips.length > 0 || (area.radiusMiles != null && !!area.baseZip);
}

export function areaLine(area: ServiceArea | null | undefined) {
  if (!areaIsSet(area) || !area) return null;
  const cities = area.places.filter((place) => place.kind === "city").map((place) => place.name);
  if (cities.length) {
    const shown = cities.slice(0, 3).join(", ");
    return cities.length > 3 ? `Serves ${shown} +${cities.length - 3}` : `Serves ${shown}`;
  }
  if (area.radiusMiles && area.baseZip) return `Within ${area.radiusMiles} mi of ${area.baseZip}`;
  const counties = area.places.filter((place) => place.kind === "county").map((place) => place.name.replace(/ county$/i, ""));
  if (counties.length) {
    const shown = counties.slice(0, 3).map((name) => `${name} County`).join(", ");
    return counties.length > 3 ? `Serves ${shown} +${counties.length - 3}` : `Serves ${shown}`;
  }
  const shown = area.zips.slice(0, 3).join(", ");
  return area.zips.length > 3 ? `Serves ${shown} +${area.zips.length - 3}` : `Serves ${shown}`;
}

export function coverageFor(
  area: ServiceArea | null | undefined,
  customer: { city?: string | null; zip?: string | null; county?: string | null },
): Coverage {
  if (!areaIsSet(area) || !area) return "unknown";
  const zip = normalizeZip(customer.zip);
  const located = zip ? byZip.get(zip) : undefined;
  const cities = [customer.city, located?.city].filter((name): name is string => !!name?.trim()).map(placeKey);
  const counties = [customer.county, located?.county].filter((name): name is string => !!name?.trim()).map(placeKey);
  if (zip && area.zips.includes(zip)) return "in";
  if (cities.length && area.places.some((place) => place.kind === "city" && cities.includes(placeKey(place.name)))) return "in";
  if (counties.length && area.places.some((place) => place.kind === "county" && counties.includes(placeKey(place.name)))) return "in";
  const origin = area.radiusMiles && area.baseZip ? byZip.get(area.baseZip) : undefined;
  if (origin && located && area.radiusMiles && milesBetween(origin, located) <= area.radiusMiles) return "in";
  const canJudge =
    (!!zip && area.zips.length > 0) ||
    (cities.length > 0 && area.places.some((place) => place.kind === "city")) ||
    (counties.length > 0 && area.places.some((place) => place.kind === "county")) ||
    (!!origin && !!located);
  return canJudge ? "out" : "unknown";
}

export function parseServiceArea(input: unknown): ServiceArea {
  if (!input || typeof input !== "object") throw new Error("Describe the service area.");
  const body = input as Record<string, unknown>;
  const places: ServicePlace[] = [];
  const seen = new Set<string>();
  const rawPlaces = Array.isArray(body.places) ? body.places : [];
  for (const item of rawPlaces.slice(0, 40)) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const kind = row.kind === "county" ? "county" : row.kind === "city" ? "city" : null;
    const name = String(row.name ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
    if (!kind || !name) continue;
    const key = `${kind}:${placeKey(name)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    places.push({ kind, name: name.replace(/ county$/i, "").replace(/ city$/i, "") });
  }
  const zips: string[] = [];
  const rawZips = Array.isArray(body.zips) ? body.zips : String(body.zips ?? "").split(/[\s,]+/);
  for (const item of rawZips) {
    const zip = normalizeZip(String(item));
    if (!zip || zips.includes(zip)) continue;
    zips.push(zip);
    if (zips.length >= 40) break;
  }
  let radiusMiles: number | null = null;
  if (body.radiusMiles !== null && body.radiusMiles !== undefined && body.radiusMiles !== "") {
    const radius = Number(body.radiusMiles);
    if (!Number.isInteger(radius) || radius < 1 || radius > 150) {
      throw new Error("Radius should be a whole number of miles from 1 to 150.");
    }
    radiusMiles = radius;
  }
  const baseZip = normalizeZip(body.baseZip == null ? "" : String(body.baseZip)) || null;
  if (radiusMiles && !baseZip) throw new Error("Add the ZIP your driving radius starts from.");
  const noteRaw = body.note == null ? "" : String(body.note).trim();
  if (noteRaw.length > 160) throw new Error("Keep the travel note under 160 characters.");
  return { places, zips, radiusMiles, baseZip, note: noteRaw || null };
}

export function storedArea(json: string | null | undefined): ServiceArea | null {
  if (!json) return null;
  try {
    return parseServiceArea(JSON.parse(json));
  } catch {
    return null;
  }
}
