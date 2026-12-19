export type SharedProInput = {
  id: string;
  name: string;
  companyName?: string | null;
  service?: string | null;
  topPro?: boolean;
  vouchCount?: number;
};

export type SharedProCircleInput = {
  id: string;
  name: string;
  color?: string | null;
  pros?: SharedProInput[];
};

export type SharedProCircle = {
  id: string;
  name: string;
  color?: string | null;
};

export type SharedPro = {
  id: string;
  name: string;
  companyName: string | null;
  service: string;
  topPro: boolean;
  vouchCount: number;
  circles: SharedProCircle[];
};

/** Pros who appear in two or more of the viewer's circles, strongest overlap first. */
export function sharedProsAcrossCircles(circles: SharedProCircleInput[]): SharedPro[] {
  const byPro = new Map<string, SharedPro>();
  for (const circle of circles) {
    for (const pro of circle.pros ?? []) {
      const entry = byPro.get(pro.id) ?? {
        id: pro.id,
        name: pro.name,
        companyName: pro.companyName ?? null,
        service: pro.service ?? "",
        topPro: pro.topPro === true,
        vouchCount: pro.vouchCount ?? 0,
        circles: [],
      };
      if (!entry.circles.some((item) => item.id === circle.id)) {
        entry.circles.push({ id: circle.id, name: circle.name, color: circle.color });
      }
      entry.vouchCount = Math.max(entry.vouchCount, pro.vouchCount ?? 0);
      if (pro.topPro) entry.topPro = true;
      if (!entry.service && pro.service) entry.service = pro.service;
      if (!entry.companyName && pro.companyName) entry.companyName = pro.companyName;
      byPro.set(pro.id, entry);
    }
  }
  return [...byPro.values()]
    .filter((pro) => pro.circles.length >= 2)
    .sort(
      (a, b) =>
        b.circles.length - a.circles.length ||
        b.vouchCount - a.vouchCount ||
        a.name.localeCompare(b.name),
    );
}

export function sharedProsCountLabel(count: number) {
  return count === 1 ? "1 shared pro" : `${count} shared pros`;
}

export function sharedCirclesLabel(count: number) {
  return `In ${count} of your circles`;
}
