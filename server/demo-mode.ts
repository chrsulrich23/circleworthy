/**
 * Demo quick-login is for local work and explicit demo deploys.
 * Production stays off unless DEMO_MODE=true. DEMO_MODE=false hides it everywhere.
 */
export function demoModeEnabled(env: NodeJS.ProcessEnv = process.env) {
  const flag = env.DEMO_MODE?.trim();
  if (flag === "true") return true;
  if (flag === "false") return false;
  return env.NODE_ENV !== "production";
}

/** 403 outside demo mode, 401 when a reset token is configured and missing or wrong, otherwise allowed. */
export function demoResetStatus(env: NodeJS.ProcessEnv, tokenHeader: string | undefined): 403 | 401 | null {
  if (!demoModeEnabled(env)) return 403;
  const expected = env.DEMO_RESET_TOKEN?.trim();
  if (expected && tokenHeader !== expected) return 401;
  return null;
}

export function demoResetOpen(env: NodeJS.ProcessEnv = process.env) {
  return demoModeEnabled(env) && !env.DEMO_RESET_TOKEN?.trim();
}
