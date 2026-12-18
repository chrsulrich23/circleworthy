export const CIRCLE_COLORS = {
  teal: { label: "Teal", stroke: "#0F6E68", fill: "rgba(15, 110, 104, 0.16)" },
  emerald: { label: "Emerald", stroke: "#1B7A4E", fill: "rgba(27, 122, 78, 0.16)" },
  amber: { label: "Amber", stroke: "#B86A12", fill: "rgba(184, 106, 18, 0.16)" },
  coral: { label: "Coral", stroke: "#C45C48", fill: "rgba(196, 92, 72, 0.16)" },
  indigo: { label: "Indigo", stroke: "#3C4E9A", fill: "rgba(60, 78, 154, 0.16)" },
  plum: { label: "Plum", stroke: "#7A4B72", fill: "rgba(122, 75, 114, 0.16)" },
  sky: { label: "Sky", stroke: "#2B6E96", fill: "rgba(43, 110, 150, 0.16)" },
  rose: { label: "Rose", stroke: "#B14B68", fill: "rgba(177, 75, 104, 0.16)" },
} as const;

export type CircleColorKey = keyof typeof CIRCLE_COLORS;
export const CIRCLE_COLOR_KEYS = Object.keys(CIRCLE_COLORS) as CircleColorKey[];

export function isCircleColor(value: unknown): value is CircleColorKey {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(CIRCLE_COLORS, value);
}

/** Stored palette key, or a stable color from the circle id when none is saved. */
export function circleColorKey(id: string, stored?: string | null): CircleColorKey {
  if (isCircleColor(stored)) return stored;
  let hash = 2166136261;
  for (let index = 0; index < id.length; index += 1) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return CIRCLE_COLOR_KEYS[(hash >>> 0) % CIRCLE_COLOR_KEYS.length];
}

export function circleTone(id: string, stored?: string | null) {
  return CIRCLE_COLORS[circleColorKey(id, stored)];
}
