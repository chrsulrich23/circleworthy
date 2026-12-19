/** Florida DBPR license types used by trade and home-service pros. */
export const LICENSE_TYPES = [
  { code: "CFC", label: "Certified Plumbing Contractor" },
  { code: "CCC", label: "Certified Roofing Contractor" },
  { code: "CAC", label: "Certified Air Conditioning Contractor" },
  { code: "EC", label: "Electrical Contractor" },
  { code: "CPC", label: "Certified Pool/Spa Contractor" },
  { code: "CGC", label: "Certified General Contractor" },
  { code: "CBC", label: "Certified Building Contractor" },
  { code: "CRC", label: "Certified Residential Contractor" },
  { code: "HI", label: "Home Inspector" },
  { code: "SCC", label: "Certified Specialty Contractor" },
  { code: "RP", label: "Registered Precision Tank Tester" },
  { code: "QB", label: "Registered Business" },
] as const;

export type LicenseTypeCode = (typeof LICENSE_TYPES)[number]["code"];

export const COVERAGE_TYPES = [
  "General Liability",
  "Workers Compensation",
  "Commercial Auto",
  "Umbrella",
  "Professional Liability",
] as const;

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function licenseTypeLabel(code: string | null | undefined) {
  const match = LICENSE_TYPES.find((item) => item.code === String(code || "").toUpperCase());
  return match ? match.label : null;
}

export function normalizeLicenseNumber(value: unknown) {
  return String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]/g, "");
}

export function normalizeLicenseType(value: unknown) {
  const code = String(value ?? "")
    .trim()
    .toUpperCase();
  return LICENSE_TYPES.some((item) => item.code === code) ? code : "";
}

/** `"Insured through March 2027"` from a YYYY-MM-DD date. */
export function insuredThroughLabel(expiresOn: string | null | undefined) {
  const raw = String(expiresOn ?? "").trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!match) return null;
  const month = Number(match[2]);
  const year = Number(match[1]);
  if (month < 1 || month > 12 || year < 2000) return null;
  return `Insured through ${MONTHS[month - 1]} ${year}`;
}

export function daysUntil(expiresOn: string, today = new Date()) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(expiresOn.trim());
  if (!match) return null;
  const end = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const start = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((end - start) / 86400000);
}

export type CoiState = "none" | "active" | "expiring" | "expired";

export function coiState(expiresOn: string | null | undefined, today = new Date()): CoiState {
  if (!expiresOn) return "none";
  const days = daysUntil(expiresOn, today);
  if (days == null) return "none";
  if (days < 0) return "expired";
  if (days <= 30) return "expiring";
  return "active";
}

export function coiIsCurrent(expiresOn: string | null | undefined, today = new Date()) {
  const state = coiState(expiresOn, today);
  return state === "active" || state === "expiring";
}
