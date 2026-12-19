/** InspectBid repair quotes are for trade and home-service pros, never babysitters. */
export function canUseRepairQuotes(user: { role?: string | null; careOnly?: boolean | null } | null | undefined) {
  return Boolean(user && user.role === "sitter" && user.careOnly !== true);
}
