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
