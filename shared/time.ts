/** Local hour: morning before noon, afternoon until 5, evening after that. */
export function timeGreeting(date = new Date()) {
  const hour = date.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function hoursBetween(start: string, end: string): number {
  const toMin = (value: string) => {
    const [h, m] = value.split(":").map(Number);
    return h * 60 + m;
  };
  let mins = toMin(end) - toMin(start);
  if (mins <= 0) mins += 24 * 60;
  return Math.round((mins / 60) * 100) / 100;
}

export function totalCents(hourlyCents: number, hours: number): number {
  return Math.round(hourlyCents * hours);
}

const CLOCK_TIME = /^(\d{1,2}):(\d{2})(?::\d{2})?$/;

/** Accept `18:00` or `18:00:00` and store `HH:MM`. */
export function normalizeClockTime(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = CLOCK_TIME.exec(value.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** 12-hour clock, e.g. `18:00` → `6:00 PM`. */
export function formatClockTime(value: string | null | undefined): string {
  const normalized = normalizeClockTime(value ?? "");
  if (!normalized) return "";
  const [hourRaw, minuteRaw] = normalized.split(":");
  const hour = Number(hourRaw);
  const minute = Number(minuteRaw);
  const suffix = hour >= 12 ? "PM" : "AM";
  const h = hour % 12 || 12;
  return `${h}:${String(minute).padStart(2, "0")} ${suffix}`;
}

export function exactEtaMessage(time: string): string {
  return `On my way — ETA ${formatClockTime(time)}`;
}

export function routeStatusLabel(booking: {
  enRouteEtaMinutes?: number | null;
  enRouteEtaTime?: string | null;
}): string | null {
  if (booking.enRouteEtaTime && formatClockTime(booking.enRouteEtaTime)) {
    return exactEtaMessage(booking.enRouteEtaTime);
  }
  if (typeof booking.enRouteEtaMinutes === "number" && booking.enRouteEtaMinutes > 0) {
    return `On the way · ~${booking.enRouteEtaMinutes} min ETA`;
  }
  return null;
}
