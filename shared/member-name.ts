/** Split a stored full name into first and last on whitespace. */
export function splitPersonName(fullName: string): { firstName: string; lastName: string } {
  const parts = String(fullName ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return {
    firstName: parts[0] ?? "",
    lastName: parts.slice(1).join(" "),
  };
}

/** Keep the stored `name` column in sync as "First Last". */
export function joinPersonName(firstName: string, lastName: string): string {
  return [String(firstName ?? "").trim(), String(lastName ?? "").trim()].filter(Boolean).join(" ");
}

/** Public circle name: first name + last initial, e.g. "Chris Ulrich" -> "Chris U." */
export function formatPublicMemberName(
  fullName: string,
  shortNameOnly?: boolean | number | null,
  names?: { firstName?: string | null; lastName?: string | null },
): string {
  const first = String(names?.firstName ?? "").trim();
  const last = String(names?.lastName ?? "").trim();
  const shorten = shortNameOnly === true || shortNameOnly === 1;
  if (first && last) {
    const cleaned = joinPersonName(first, last);
    if (!shorten) return cleaned;
    const initial = last.charAt(0).toUpperCase();
    if (!initial) return cleaned;
    return `${first} ${initial}.`;
  }
  const parts = String(fullName ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const cleaned = parts.join(" ");
  if (!shorten || parts.length < 2) return cleaned;
  const given = parts[0];
  const family = parts[parts.length - 1];
  const initial = family.charAt(0).toUpperCase();
  if (!initial) return cleaned;
  return `${given} ${initial}.`;
}
