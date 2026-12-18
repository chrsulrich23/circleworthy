export const AGE_RULE =
  "You must be at least 18 to join as a member, or 14–17 with parent or guardian consent to join as a service pro.";

/** Whole years as of a calendar date. Invalid or future dates return null. */
export function ageInYears(dob: string, asOf = new Date()): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(year, month - 1, day);
  if (probe.getFullYear() !== year || probe.getMonth() !== month - 1 || probe.getDate() !== day) return null;
  let age = asOf.getFullYear() - year;
  const beforeBirthday = asOf.getMonth() < month - 1 || (asOf.getMonth() === month - 1 && asOf.getDate() < day);
  if (beforeBirthday) age -= 1;
  if (age < 0 || age > 120) return null;
  return age;
}
