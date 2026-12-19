export const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const dayShort = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function money(cents: number | null | undefined) {
  if (cents === null || cents === undefined) return "—";
  return (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
}

/** Day rates read as a day. Every other catalog rate still shows as hourly. */
export function rateText(cents: number | null | undefined, label?: string | null) {
  if (!cents) return "Rate not set";
  return `${money(cents)}${label === "day" ? "/day" : "/hr"}`;
}

export function dollarsToCents(value: string) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

export function formatTime(value: string | null | undefined) {
  if (!value) return "";
  const [hourRaw, minuteRaw] = value.split(":");
  const hour = Number(hourRaw);
  const minute = Number(minuteRaw);
  const suffix = hour >= 12 ? "PM" : "AM";
  const h = hour % 12 || 12;
  return `${h}:${String(minute).padStart(2, "0")} ${suffix}`;
}

export function formatDate(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

/** "Member since Nov 2026" from an ISO timestamp. */
export function memberSinceLabel(iso?: string | null) {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const month = date.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  return `Member since ${month} ${date.getUTCFullYear()}`;
}

export function childLabel(child: { name: string; age?: number | null; gender?: string | null }) {
  const bits: string[] = [];
  if (typeof child.age === "number" && Number.isInteger(child.age) && child.age >= 0) bits.push(String(child.age));
  if (child.gender === "boy" || child.gender === "girl") bits.push(child.gender);
  return bits.length ? `${child.name} (${bits.join(", ")})` : child.name;
}

export function isoOffset(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function meaningful(value: string | null | undefined) {
  if (!value) return false;
  return !/^(none|n\/a|na|no|-+|\s*)$/i.test(value.trim());
}

export function statusLabel(status: string) {
  const labels: Record<string, string> = {
    requested: "Requested",
    confirmed: "Confirmed",
    in_progress: "In progress",
    completed: "Completed",
    paid: "Paid",
    reviewed: "Reviewed",
    declined: "Declined",
    cancelled: "Cancelled",
  };
  return labels[status] ?? status;
}

export function verificationCopy(status: string) {
  if (status === "verified") return "✓ Verified";
  if (status === "pending") return "Check pending";
  return "No ID check yet";
}
