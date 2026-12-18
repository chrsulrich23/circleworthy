/** Who a circle is. Stored in clubs.category so existing routes stay put. */
export const circleGroups = [
  { slug: "neighborhood", name: "Neighborhood", hint: "People on your street or in your neighborhood." },
  { slug: "school", name: "School & Sports", hint: "Parents from school, sports, or activities." },
  { slug: "friends", name: "Friends & Family", hint: "Friends and family you already know." },
  { slug: "church", name: "Church / Community", hint: "A church or community group you belong to." },
  { slug: "business", name: "Business Network", hint: "Customers or partners of a business, sharing the pros that business trusts." },
] as const;

export type CircleGroupSlug = (typeof circleGroups)[number]["slug"];

export function circleGroup(slug: string | null | undefined) {
  return circleGroups.find((group) => group.slug === slug) ?? null;
}

/** A social circle shares pros across every service, not one trade. */
export function circleIsSocial(slug: string | null | undefined) {
  return circleGroup(slug) !== null;
}
