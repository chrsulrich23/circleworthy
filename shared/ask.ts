import { byName, catalog } from "./catalog";

export const OTHER_CATEGORY = "other";

export type AskCategory = { slug: string; name: string };

export function askCategories(): AskCategory[] {
  return [...byName(catalog).map((item) => ({ slug: item.slug, name: item.name })), { slug: OTHER_CATEGORY, name: "Other" }];
}

export function askCategoryName(slug: string | null | undefined) {
  if (!slug) return null;
  if (slug === OTHER_CATEGORY) return "Other";
  return catalog.find((item) => item.slug === slug)?.name ?? null;
}

export function isAskCategory(slug: string | null | undefined) {
  if (!slug) return true;
  return slug === OTHER_CATEGORY || catalog.some((item) => item.slug === slug);
}
