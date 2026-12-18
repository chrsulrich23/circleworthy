export function areaPhrase(place: { neighborhood?: string | null; city?: string | null; zip?: string | null }) {
  const neighborhood = (place.neighborhood ?? "").trim();
  const cityZip = [(place.city ?? "").trim(), (place.zip ?? "").trim()].filter(Boolean).join(", ");
  return [neighborhood, cityZip].filter(Boolean).join(" · ");
}
