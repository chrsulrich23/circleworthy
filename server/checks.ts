/**
 * Background-check integration point.
 *
 * CircleWorthy does not run a paid check. The badge on a profile is set by an admin.
 * When a provider is ready for a real check, set BACKGROUND_CHECK_PROVIDER to a
 * vendor key (for example "checkr") and implement startCheck() for that vendor.
 * Until then this records a pending request and leaves the decision to the admin.
 */
export type CheckRequest = {
  userId: string;
  email: string;
  name: string;
};

export type CheckResult = {
  provider: string;
  status: "not_configured" | "pending";
  reference: string | null;
  note: string;
};

export function backgroundCheckMode() {
  return (process.env.BACKGROUND_CHECK_PROVIDER || "none").trim().toLowerCase() || "none";
}

export async function startBackgroundCheck(person: CheckRequest): Promise<CheckResult> {
  const provider = backgroundCheckMode();
  if (provider === "none") {
    return {
      provider: "none",
      status: "not_configured",
      reference: null,
      note: "No background-check vendor is configured. An admin can still set the verification badge.",
    };
  }
  // Future vendor call lives here. Do not invent a passing result.
  console.log(`[checks] ${provider} is named but not wired. Request queued for ${person.userId}.`);
  return {
    provider,
    status: "pending",
    reference: null,
    note: `${provider} is selected, but the vendor adapter is not implemented yet. The badge stays admin-set.`,
  };
}
