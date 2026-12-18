/** Care work is watching people, pets, or a house. Trades keep photos, quotes, and a company. */
const CARE = new Set(["babysitting", "dog-sitting", "house-farm-sitter"]);

export function isCareCategory(slug: string | null | undefined) {
  return CARE.has(String(slug || ""));
}

/** No listed service still counts as care. A babysitter with an empty list is not a trade. */
export function isCareOnly(categories: string[]) {
  const list = categories.filter(Boolean);
  return list.length === 0 || list.every((slug) => CARE.has(slug));
}
