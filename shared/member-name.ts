/** Public circle name: first name + last initial, e.g. "Chris Ulrich" -> "Chris U." */
export function formatPublicMemberName(fullName: string, shortNameOnly?: boolean | number | null): string {
  const parts = String(fullName ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const cleaned = parts.join(" ");
  const shorten = shortNameOnly === true || shortNameOnly === 1;
  if (!shorten || parts.length < 2) return cleaned;
  const first = parts[0];
  const last = parts[parts.length - 1];
  const initial = last.charAt(0).toUpperCase();
  if (!initial) return cleaned;
  return `${first} ${initial}.`;
}
