export type QuotePro = {
  id: string;
  name: string;
  categories?: string[];
};

/** Keep quote picks on the chosen trade unless the member asks to see every trusted pro. */
export function prosMatchingTrade<T extends QuotePro>(pros: T[], category: string, broaden = false) {
  if (broaden || !category) return pros;
  return pros.filter((pro) => (pro.categories ?? []).includes(category));
}
