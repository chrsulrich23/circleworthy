export type OverlapBadgeInput = {
  pros: readonly unknown[];
  members?: readonly unknown[];
};

/** Badge copy: shared pros first; members only when the overlap has no shared pros. */
export function overlapBadgeCopy(overlap: OverlapBadgeInput) {
  const pros = overlap.pros.length;
  if (pros > 0) {
    const label = pros === 1 ? "shared pro" : "shared pros";
    return { count: pros, label, aria: `${pros} ${label}`, kind: "pros" as const };
  }
  const members = overlap.members?.length ?? 0;
  const label = members === 1 ? "shared member" : "shared members";
  return { count: members, label, aria: `${members} ${label}`, kind: "members" as const };
}

export function overlapHasShare(overlap: OverlapBadgeInput) {
  return overlap.pros.length > 0 || (overlap.members?.length ?? 0) > 0;
}
